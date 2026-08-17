import { Howl } from "howler";

interface ToneOptions {
  frequency: number;
  duration: number;
  sampleRate?: number;
  attack?: number;
  release?: number;
  volume?: number;
  waveform?: "sine" | "triangle" | "square";
}

// 사운드 에셋이 없으므로 Web Audio 없이도 재생 가능한 WAV를 직접 합성한다.
// PCM16 mono WAV를 메모리에서 만들어 base64 data URI로 변환, Howler에 그대로 태운다.
function synthesizeToneDataUri(opts: ToneOptions): string {
  const sampleRate = opts.sampleRate ?? 44100;
  const attack = opts.attack ?? 0.01;
  const release = opts.release ?? opts.duration * 0.6;
  const volume = opts.volume ?? 0.5;
  const waveform = opts.waveform ?? "sine";
  const sampleCount = Math.floor(sampleRate * opts.duration);
  const samples = new Float32Array(sampleCount);

  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleRate;
    const phase = 2 * Math.PI * opts.frequency * t;

    let raw: number;
    if (waveform === "sine") {
      raw = Math.sin(phase);
    } else if (waveform === "triangle") {
      raw = (2 / Math.PI) * Math.asin(Math.sin(phase));
    } else {
      raw = Math.sign(Math.sin(phase));
    }

    // attack-release 엔벨로프로 클릭 노이즈 방지
    let envelope = 1;
    if (t < attack) {
      envelope = t / attack;
    } else if (t > opts.duration - release) {
      envelope = Math.max(0, (opts.duration - t) / release);
    }

    samples[i] = raw * envelope * volume;
  }

  return encodeWavDataUri(samples, sampleRate);
}

function encodeWavDataUri(samples: Float32Array, sampleRate: number): string {
  const bytesPerSample = 2;
  const blockAlign = bytesPerSample;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

export class SoundManager {
  private tick: Howl;
  private chime: Howl;
  private sustain: Howl;
  private burst: Howl;
  private sustainId: number | null = null;

  constructor() {
    this.tick = new Howl({
      src: [synthesizeToneDataUri({ frequency: 520, duration: 0.12, volume: 0.35, waveform: "triangle" })],
      format: ["wav"],
    });
    this.chime = new Howl({
      src: [synthesizeToneDataUri({ frequency: 880, duration: 0.35, volume: 0.4, waveform: "sine", release: 0.28 })],
      format: ["wav"],
    });
    this.sustain = new Howl({
      src: [synthesizeToneDataUri({ frequency: 220, duration: 2.5, volume: 0.25, waveform: "sine", attack: 0.05, release: 1.5 })],
      format: ["wav"],
      loop: true,
    });
    this.burst = new Howl({
      src: [synthesizeToneDataUri({ frequency: 660, duration: 0.9, volume: 0.55, waveform: "triangle", attack: 0.01, release: 0.8 })],
      format: ["wav"],
    });
  }

  /** 카드 발동 시 재생하는 짧은 틱 사운드. index로 미세한 음정 변화를 준다. */
  playCardTick(index: number): void {
    const id = this.tick.play();
    this.tick.rate(1 + index * 0.03, id);
  }

  /** 배수 갱신 시 재생하는 챠임 사운드 */
  playMultChime(): void {
    this.chime.play();
  }

  /** 점수 롤업과 함께 재생되는 지속음 시작. rate()로 음정을 실시간 제어한다. */
  startRisingTone(initialRate: number): void {
    this.sustainId = this.sustain.play();
    this.sustain.rate(initialRate, this.sustainId);
  }

  /** 진행률(0~1)에 매핑된 음정으로 지속음 rate 갱신 */
  setRisingTonePitch(rate: number): void {
    if (this.sustainId !== null) {
      this.sustain.rate(rate, this.sustainId);
    }
  }

  stopRisingTone(): void {
    if (this.sustainId !== null) {
      this.sustain.fade(this.sustain.volume(), 0, 300, this.sustainId);
      const id = this.sustainId;
      window.setTimeout(() => this.sustain.stop(id), 320);
      this.sustainId = null;
    }
  }

  /** 목표 점수 돌파 순간의 마무리 사운드 */
  playBreakthrough(): void {
    this.burst.play();
  }
}
