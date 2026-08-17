import { Pane } from "tweakpane";
import { juiceConfig, resetJuiceConfig } from "../config/juice";
import { allJokerDefinitions } from "../game/jokerEngine";

/** 조커 테스트 패널 연결용 — 상점이 아직 없어, 여기서 보유 개수를 직접 조절해 확인한다. */
export interface JokerTestBinding {
  /** jokerId → 현재 보유 개수(0~3)를 담는 mutable 객체. Tweakpane이 이 값을 직접 바인딩한다. */
  counts: Record<string, number>;
  /** 슬라이더 조작으로 개수가 바뀔 때마다 호출 — PlayScene이 RunState.jokers를 동기화한다. */
  onChange: (jokerId: string, count: number) => void;
}

/** 머니 테스트 슬라이더 연결용 — jokerTest와 같은 패턴(단방향: 슬라이더 →
 * RunState.money). 상점 구매 등 다른 경로로 머니가 바뀌어도 슬라이더 표시값
 * 자체가 자동으로 따라오지는 않는다(조커 카운트 슬라이더와 동일한 한계). */
export interface MoneyTestBinding {
  /** 패널 생성 시점의 초기 표시값. */
  initial: number;
  onChange: (value: number) => void;
}

export class TweakPanel {
  private readonly pane: Pane;

  constructor(opts?: { jokerTest?: JokerTestBinding; moneyTest?: MoneyTestBinding }) {
    const jokerTest = opts?.jokerTest;
    const moneyTest = opts?.moneyTest;
    this.pane = new Pane({ title: "Juice Tuning" });

    const cardFolder = this.pane.addFolder({ title: "카드" });
    cardFolder.addBinding(juiceConfig, "staggerDelay", { min: 0, max: 0.6, step: 0.01, label: "순차 발동 간격(s)" });
    cardFolder.addBinding(juiceConfig, "cardPopupHeight", { min: 0, max: 100, step: 1, label: "팝업 높이(px)" });
    cardFolder.addBinding(juiceConfig, "cardScalePulse", { min: 1, max: 2, step: 0.01, label: "스케일 펄스" });
    cardFolder.addBinding(juiceConfig, "cardPopupDuration", { min: 0.05, max: 1, step: 0.01, label: "팝업 지속시간(s)" });

    const dealFolder = this.pane.addFolder({ title: "딜 / 제출 / 버리기" });
    dealFolder.addBinding(juiceConfig, "dealMoveDuration", { min: 0.05, max: 1, step: 0.01, label: "딜 이동시간(s)" });
    dealFolder.addBinding(juiceConfig, "dealFlipDuration", { min: 0.05, max: 1, step: 0.01, label: "뒤집기시간(s)" });
    dealFolder.addBinding(juiceConfig, "dealStagger", { min: 0, max: 0.3, step: 0.01, label: "딜 간격(s)" });
    dealFolder.addBinding(juiceConfig, "gatherDuration", { min: 0.05, max: 1, step: 0.01, label: "중앙 집결시간(s)" });
    dealFolder.addBinding(juiceConfig, "gatherCardGap", { min: 0, max: 40, step: 1, label: "집결 카드 간격(px)" });
    dealFolder.addBinding(juiceConfig, "cardExitDuration", { min: 0.05, max: 1.5, step: 0.01, label: "퇴장시간(s)" });
    dealFolder.addBinding(juiceConfig, "judgeOffset", { min: 0, max: 100, step: 2, label: "판정 위/아래 이동(px)" });
    dealFolder.addBinding(juiceConfig, "handSlideDuration", { min: 0.05, max: 1, step: 0.01, label: "손패 재정렬 시간(s)" });
    dealFolder.addBinding(juiceConfig, "retriggerStagger", { min: 0, max: 0.5, step: 0.01, label: "재발동 시차(s)" });
    dealFolder.addBinding(juiceConfig, "jokerFireStagger", { min: 0, max: 0.6, step: 0.01, label: "조커 순차 발동 간격(s)" });

    const scoreFolder = this.pane.addFolder({ title: "점수 롤업 & 음정" });
    scoreFolder.addBinding(juiceConfig, "scoreRollupDuration", { min: 0.1, max: 2, step: 0.01, label: "롤업 지속시간(s)" });
    scoreFolder.addBinding(juiceConfig, "pitchStart", { min: 0.5, max: 2, step: 0.01, label: "음정 시작값" });
    scoreFolder.addBinding(juiceConfig, "pitchEnd", { min: 0.5, max: 3, step: 0.01, label: "음정 종료값" });
    scoreFolder.addBinding(juiceConfig, "pitchCurve", { min: 0.2, max: 3, step: 0.1, label: "음정 커브" });

    const shakeFolder = this.pane.addFolder({ title: "흔들림" });
    shakeFolder.addBinding(juiceConfig, "shakeIntensityMultiplier", { min: 0, max: 3, step: 0.05, label: "강도 배율" });
    shakeFolder.addBinding(juiceConfig, "shakeDecay", { min: 0.1, max: 5, step: 0.05, label: "감쇠" });

    const particleFolder = this.pane.addFolder({ title: "파티클" });
    particleFolder.addBinding(juiceConfig, "particleCount", { min: 0, max: 300, step: 5, label: "개수" });
    particleFolder.addBinding(juiceConfig, "particleSpeed", { min: 0, max: 800, step: 10, label: "속도" });
    particleFolder.addBinding(juiceConfig, "particleLifetime", { min: 0.1, max: 3, step: 0.05, label: "수명(s)" });

    const globalFolder = this.pane.addFolder({ title: "전체" });
    globalFolder.addBinding(juiceConfig, "sequenceSpeedMultiplier", { min: 0.25, max: 3, step: 0.05, label: "시퀀스 속도 배율" });

    const testFolder = this.pane.addFolder({ title: "게임 설정 (테스트용)" });
    testFolder.addBinding(juiceConfig, "handsPerStage", { min: 1, max: 10, step: 1, label: "스테이지당 제출 횟수" });
    testFolder.addBinding(juiceConfig, "discardsPerStage", { min: 0, max: 10, step: 1, label: "스테이지당 버리기 횟수" });

    if (moneyTest) {
      const moneyProxy = { money: moneyTest.initial };
      testFolder
        .addBinding(moneyProxy, "money", { min: 0, max: 999, step: 1, label: "보유 머니(냥, 테스트용)" })
        .on("change", (ev) => moneyTest.onChange(ev.value));
    }

    if (jokerTest) {
      const jokerFolder = this.pane.addFolder({ title: "조커 (테스트용)" });
      allJokerDefinitions().forEach((def) => {
        jokerFolder
          .addBinding(jokerTest.counts, def.id, { min: 0, max: 3, step: 1, label: `${def.name}` })
          .on("change", (ev) => jokerTest.onChange(def.id, ev.value));
      });
    }

    const ioFolder = this.pane.addFolder({ title: "설정 저장" });
    ioFolder.addButton({ title: "JSON 내보내기" }).on("click", () => this.exportJson());
    ioFolder.addButton({ title: "JSON 가져오기" }).on("click", () => this.importJson());
    ioFolder.addButton({ title: "기본값으로 리셋" }).on("click", () => {
      resetJuiceConfig();
      this.pane.refresh();
    });
  }

  private exportJson(): void {
    const json = JSON.stringify(juiceConfig, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "juice-config.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  private importJson(): void {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result as string);
          Object.assign(juiceConfig, parsed);
          this.pane.refresh();
        } catch (err) {
          console.error("juice-config JSON 파싱 실패:", err);
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }
}
