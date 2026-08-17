import { Container, Text } from "pixi.js";
import gsap from "gsap";

export class ScoreDisplay {
  readonly container: Container;
  private readonly scoreText: Text;
  private readonly multText: Text;
  private readonly targetText: Text;
  private displayedScore = 0;

  /** align="right"면 container.x를 오른쪽 기준선으로 두고 모든 텍스트를 그 왼쪽으로 오른쪽 정렬한다. */
  constructor(targetScore: number, align: "center" | "right" = "center") {
    this.container = new Container();
    this.displayedScore = targetScore;
    const anchorX = align === "right" ? 1 : 0.5;

    this.targetText = new Text({
      text: `목표 점수 ${targetScore}`,
      style: { fill: 0xaaaaaa, fontSize: 18 },
    });
    this.targetText.anchor.set(anchorX, 0);
    this.container.addChild(this.targetText);

    this.scoreText = new Text({
      text: targetScore.toString(),
      style: { fill: 0xffffff, fontSize: 64, fontWeight: "900" },
    });
    this.scoreText.anchor.set(anchorX, 0);
    this.scoreText.y = 28;
    this.container.addChild(this.scoreText);

    this.multText = new Text({
      text: "0 × 0",
      style: { fill: 0xffd166, fontSize: 28, fontWeight: "800" },
    });
    this.multText.anchor.set(anchorX, 0);
    this.multText.y = 102;
    this.container.addChild(this.multText);
  }

  /**
   * displayedScore를 to까지 duration 동안 굴린다.
   * onProgress는 0~1 진행률이 아니라 현재 값 자체를 넘긴다 — 호출부가 전체 시퀀스 기준 진행률로 재계산한다.
   */
  createRollupTween(to: number, duration: number, onUpdateValue?: (value: number) => void): gsap.core.Tween {
    const proxy = { value: this.displayedScore };
    return gsap.to(proxy, {
      value: to,
      duration,
      ease: "power1.out",
      onUpdate: () => {
        this.displayedScore = proxy.value;
        this.scoreText.text = Math.round(proxy.value).toString();
        onUpdateValue?.(proxy.value);
      },
    });
  }

  /** "base × mult" 형식으로 표시 — 진행 중인 손의 기본점/배수를 그대로 보여준다. */
  setBaseMult(base: number, mult: number): void {
    this.multText.text = `${base} × ${mult}`;
  }

  pulseMult(): gsap.core.Timeline {
    return gsap
      .timeline()
      .to(this.multText.scale, { x: 1.4, y: 1.4, duration: 0.15, ease: "back.out(3)" })
      .to(this.multText.scale, { x: 1, y: 1, duration: 0.2, ease: "power2.out" });
  }

  pulseScore(): gsap.core.Timeline {
    return gsap
      .timeline()
      .to(this.scoreText.scale, { x: 1.15, y: 1.15, duration: 0.12, ease: "power2.out" })
      .to(this.scoreText.scale, { x: 1, y: 1, duration: 0.25, ease: "power2.out" });
  }

  /** 스테이지 시작 시 호출 — 큰 점수 표시를 목표 점수 그 자체로 되돌린다(발라트로처럼 목표에서 차감되는 방식). */
  reset(targetScore: number): void {
    gsap.killTweensOf(this.scoreText.scale);
    gsap.killTweensOf(this.multText.scale);
    this.displayedScore = targetScore;
    this.scoreText.text = targetScore.toString();
    this.scoreText.scale.set(1);
    this.multText.text = "0 × 0";
    this.multText.scale.set(1);
    this.targetText.text = `목표 점수 ${targetScore}`;
  }
}
