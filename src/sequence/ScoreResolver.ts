import gsap from "gsap";
import { Sprite, Texture, Graphics } from "pixi.js";
import type { Container } from "pixi.js";
import type { CardView } from "../render/CardView";
import { CARD_WIDTH, CARD_HEIGHT } from "../render/CardView";
import type { ScoreDisplay } from "../render/ScoreDisplay";
import type { ShakeController } from "../render/ShakeController";
import type { SoundManager } from "../audio/SoundManager";
import type { HandEvaluation } from "../game/handEvaluator";
import { juiceConfig } from "../config/juice";
import { BASE_SCORE_PER_CARD } from "../data/handRules";
import type { JokerInstance } from "../types/joker";
import type { JokerContribution } from "../game/jokerEngine";
import { planReveal } from "../game/jokerEngine";
import type { JokerCardView } from "../render/JokerCardView";

// 데모 손패(JuiceLab의 하드코딩 8장) 기준 최대 획득분 근사치. 흔들림 강도를 0~1로 정규화하는 기준값.
const SHAKE_NORMALIZATION_DELTA = 120;

// 전체 시퀀스를 "약 8초"로 맞추기 위한 내부 페이싱 상수. Tweakpane 노출 대상이 아니다.
const POST_CARDS_PAUSE = 0.9; // 마지막 카드 해결 후 최종 집계 전 여백
// 카드가 퇴장/파괴된 뒤에도 점수 펄스가 자연스럽게 마무리되도록 남기는 짧은
// 꼬리 — onComplete(다음 손 딜 시작)는 이 시간을 기다리지 않는다.
const END_HOLD = 0.5;

export class ScoreResolver {
  private timeline: gsap.core.Timeline | null = null;
  // 파티클/플래시 트윈은 메인 타임라인에 속하지 않는 독립 트윈이라 별도로 추적해야
  // 재생 도중 reset()이 호출됐을 때 함께 정리할 수 있다.
  private particleTweens: gsap.core.Tween[] = [];

  constructor(
    private readonly cards: CardView[],
    private readonly scoreDisplay: ScoreDisplay,
    private readonly shake: ShakeController,
    private readonly sound: SoundManager,
    private readonly particleLayer: Container,
    private readonly targetScore: number,
    private readonly getParticleOrigin: () => { x: number; y: number },
    private readonly getCardGatherOrigin: () => { x: number; y: number },
  ) {}

  isPlaying(): boolean {
    return this.timeline !== null && this.timeline.isActive();
  }

  /**
   * evaluation.matches를 족보 단위로 순차 재생한다. matches가 비어 있으면 짧은
   * 공백 후 그대로 끝난다. remainingScore는 이번 판을 시작하기 전 스테이지에
   * 남아있던 점수(발라트로처럼 목표에서 차감되는 방식, RunState.remainingScore
   * 참고) — 이번 판의 base×mult만큼 그 값에서 깎아나간다. mult 표시 자체는
   * 이번 판마다 ×1부터 새로 시작한다.
   */
  play(
    evaluation: HandEvaluation,
    remainingScore: number,
    jokers: JokerInstance[],
    jokerViews: JokerCardView[],
    onComplete?: () => void,
  ): void {
    if (this.isPlaying()) return;

    const cfg = juiceConfig;
    const tl = gsap.timeline({
      timeScale: cfg.sequenceSpeedMultiplier,
      onComplete: () => {
        this.timeline = null;
      },
    });
    this.timeline = tl;

    // 집결: 제출된 카드 전부가 화면 중앙의 같은 한 줄로 모인다. 판정된 카드와
    // 비판정 카드가 갈라지는 건 이다음 리빌 단계에서 카드별로 일어난다. 카드
    // 사이는 겹치지 않게 gatherCardGap(px)만큼 여백을 둔다.
    const gatherOrigin = this.getCardGatherOrigin();
    const n = this.cards.length;
    const slotSpacing = n > 1 ? CARD_WIDTH + cfg.gatherCardGap : 0;
    this.cards.forEach((view, i) => {
      const slotX = gatherOrigin.x + (i - (n - 1) / 2) * slotSpacing;
      tl.add(view.flyTo(slotX, gatherOrigin.y, cfg.gatherDuration), 0);
    });

    const revealStart = cfg.gatherDuration;

    // evaluateHand가 이미 "최종 점수가 가장 높은 족보 하나만" 골라서 넘겨주므로
    // (handEvaluator.ts 참고), matches는 항상 0개 또는 1개다. planReveal이 조커
    // 효과(즉시반영·카드별 트리클·재발동)까지 전부 반영한 계획을 계산해준다 —
    // 프리뷰(PlayScene)·실제 점수 차감·이 리빌 연출이 전부 같은 함수를 쓴다.
    const plan = planReveal(evaluation, jokers, this.cards.map((c) => c.data));
    const { match, handContributions, firstCardId, cardPlanById } = plan;
    const matchCardIds = new Set(match?.cardIds ?? []);
    // 이번 판이 최종적으로 도달할 기여분(base×mult, 조커 효과 포함) — 리빌 도중의
    // 음정 상승 진행률 계산에만 쓰는 값이라, 실제 화면 점수(scoreDisplay)와는 분리돼 있다.
    const finalContribution = plan.finalScore;

    let baseScore = 0;
    let mult = 1;

    this.sound.startRisingTone(cfg.pitchStart);

    // base × mult 줄, 차임음, 흔들림, 리빌 사운드의 음정만 갱신하는 스텝 — 화면
    // 상단의 "남은 점수" 큰 숫자는 건드리지 않는다(발라트로처럼 모든 판정이 끝나고
    // 카드가 퇴장할 때 한 번에 롤다운시킨다. 아래 breakthroughTime 근처의 최종 롤업 참고).
    const applyBaseMultStep = (time: number, apply: () => void, chime: boolean) => {
      const prevContribution = baseScore * mult;
      apply();
      const newContribution = baseScore * mult;
      const delta = Math.abs(newContribution - prevContribution);
      const capturedBase = baseScore;
      const capturedMult = mult;

      tl.call(() => {
        this.scoreDisplay.setBaseMult(capturedBase, capturedMult);
        if (chime) this.sound.playMultChime();
      }, [], time);
      tl.add(this.scoreDisplay.pulseMult(), time);

      // 화면 점수와 분리된 별도 프록시로 리빌 사운드의 음정 상승 진행률만 반영한다.
      const pitchProxy = { value: prevContribution };
      tl.add(
        gsap.to(pitchProxy, {
          value: newContribution,
          duration: cfg.scoreRollupDuration,
          ease: "power1.out",
          onUpdate: () => {
            const progress = finalContribution > 0 ? Math.min(1, pitchProxy.value / finalContribution) : 1;
            const shaped = Math.pow(progress, cfg.pitchCurve);
            const rate = cfg.pitchStart + (cfg.pitchEnd - cfg.pitchStart) * shaped;
            this.sound.setRisingTonePitch(rate);
          },
        }),
        time,
      );

      tl.call(() => {
        this.shake.addTrauma(Math.min(1, delta / SHAKE_NORMALIZATION_DELTA));
      }, [], time);
    };

    // 조커 하나의 기여분을 그 조커 카드 자체의 pulse()와 함께 "한 스텝"으로 발동한다.
    // add_trigger(재발동 부여)와 add_money(냥 획득)는 base/mult에 직접 손대지 않으므로
    // 조커 카드만 반짝인다 — 실제 머니 반영은 onHandResolved에서 planReveal.finalMoney로 처리한다.
    const fireContribution = (time: number, contribution: JokerContribution) => {
      const jokerView = jokerViews.find((v) => v.instance.instanceId === contribution.instanceId);
      if (contribution.action === "add_trigger" || contribution.action === "add_money") {
        if (jokerView) tl.add(jokerView.pulse(), time);
        return;
      }
      applyBaseMultStep(
        time,
        () => {
          if (contribution.action === "add_base") baseScore += contribution.value;
          else if (contribution.action === "add_mult") mult += contribution.value;
          else if (contribution.action === "mult_mult") mult *= contribution.value;
        },
        contribution.action === "add_mult" || contribution.action === "mult_mult",
      );
      if (jokerView) tl.add(jokerView.pulse(), time);
    };

    // 개별 카드(a) 루틴이 전부 끝나는 가장 늦은 시점 — 손 전체 조커(b) 루틴은 이
    // 시점 이후에만 시작한다(요청 2/3: 카드별 조커 먼저, 손 전체 조커는 그 다음).
    // 비매치 카드의 가라앉기 애니메이션(createUnmatchedTimeline)도 반드시 여기
    // 반영해야 한다 — 매치된 카드 기준으로만 계산하면, 손패 뒤쪽에 비매치 카드가
    // 많을 때 그 카드들의 애니메이션이 채 끝나기도 전에 퇴장·destroy가 실행되어
    // "destroy된 컨테이너를 여전히 트윈 중" 크래시가 난다.
    let latestPerCardStepEnd = revealStart;

    this.cards.forEach((view, i) => {
      const cardStart = revealStart + i * cfg.staggerDelay;
      const isMatched = matchCardIds.has(view.data.id);

      if (isMatched) {
        // 판정된 카드 — 튀어 오른 뒤 원래 자리보다 살짝 위에 자리잡는다.
        tl.add(view.createPopTimeline(-cfg.judgeOffset), cardStart);
      } else {
        // 비판정 카드 — 튀지 않고 살짝 아래로 가라앉으며 어두워진다.
        tl.add(view.createUnmatchedTimeline(cfg.judgeOffset), cardStart);
      }
      tl.call(() => this.sound.playCardTick(i), [], cardStart);
      latestPerCardStepEnd = Math.max(latestPerCardStepEnd, cardStart + cfg.cardPopupDuration);

      if (!isMatched || !match) return;

      // 족보가 시작되는 첫 카드에서 "족보 자체"의 base·배수만 즉시 반영한다.
      // 조커 효과는 여기 섞지 않는다 — 아래 카드별 조커(a) 루틴에서 따로 발동한다.
      if (view.data.id === firstCardId) {
        applyBaseMultStep(
          cardStart,
          () => {
            baseScore += match.baseScore;
            mult += match.multBonus;
          },
          match.multBonus > 0,
        );
      }

      // 카드 한 장이 리빌될 때마다 카드당 고정 기본점(카드 자체의 점수, 발라트로의
      // 카드 칩과 동일)이 먼저 쌓이고, 그 다음 이 카드에 해당하는 조커들이 배치
      // 순서(왼쪽부터) 그대로 하나씩 발동한다(요청 2/3). 재발동 조커(예: 메아리
      // 산)가 있으면 카드 자체 점수 + 조커 시퀀스 전체를 triggerCount번 반복하되,
      // 재발동을 "부여"하는 조커 자신은 그 부여가 이미 확정된 것이므로 첫 회에만 보여준다.
      const cardPlan = cardPlanById.get(view.data.id);
      const triggerCount = cardPlan?.triggerCount ?? 1;
      const contributions = cardPlan?.contributions ?? [];

      for (let t = 0; t < triggerCount; t++) {
        let cursor = cardStart + t * cfg.retriggerStagger + cfg.cardPopupDuration * 0.2;

        tl.call(() => view.spawnScorePopup(`+${BASE_SCORE_PER_CARD}`), [], cursor);
        applyBaseMultStep(cursor, () => { baseScore += BASE_SCORE_PER_CARD; }, false);

        const jokersToFire = contributions.filter((c) => t === 0 || c.action !== "add_trigger");
        for (const contribution of jokersToFire) {
          cursor += cfg.jokerFireStagger;
          fireContribution(cursor, contribution);
        }

        latestPerCardStepEnd = Math.max(latestPerCardStepEnd, cursor + cfg.scoreRollupDuration);
      }
    });

    // 개별 카드 조커(a) 루틴이 전부 끝난 뒤에야 손 전체 조커(b, on_hand_scored,
    // 예: 매화)를 배치 순서(왼쪽부터) 그대로 하나씩 발동한다(요청 2/3).
    let handJokerCursor = latestPerCardStepEnd + cfg.jokerFireStagger;
    let lastHandJokerFireTime = latestPerCardStepEnd;
    handContributions.forEach((contribution) => {
      fireContribution(handJokerCursor, contribution);
      lastHandJokerFireTime = handJokerCursor;
      handJokerCursor += cfg.jokerFireStagger;
    });

    const finalScore = Math.max(0, remainingScore - baseScore * mult);
    const lastStepEnd = handContributions.length > 0 ? lastHandJokerFireTime + cfg.scoreRollupDuration : latestPerCardStepEnd;
    const breakthroughTime = lastStepEnd + POST_CARDS_PAUSE;

    tl.call(() => {
      this.sound.stopRisingTone();
      if (finalScore <= 0) {
        this.triggerBreakthrough();
      }
    }, [], breakthroughTime);

    tl.add(this.scoreDisplay.pulseScore(), breakthroughTime);

    // 남은 점수(큰 숫자) 롤다운 — 모든 판정이 끝나고 카드가 퇴장하는 시점에
    // 한 번에 굴린다. 카드가 한 장씩 판정될 때는(위 applyBaseMultStep) 건드리지
    // 않는다.
    tl.add(this.scoreDisplay.createRollupTween(finalScore, cfg.scoreRollupDuration), breakthroughTime);

    // 퇴장: 정산이 끝난 제출 카드는 전부 화면 위로 사라진 뒤 파괴된다.
    // ScoreResolver가 이 카드들의 생애주기를 끝까지 책임진다.
    this.cards.forEach((view) => {
      tl.add(view.exitTo(-CARD_HEIGHT, cfg.cardExitDuration), breakthroughTime);
    });
    // 카드가 사라지자마자 다음 손 딜을 시작할 수 있도록, 파괴 직후 바로
    // onComplete를 호출한다 — 그 뒤의 END_HOLD 스페이서는 점수 펄스가 자연스럽게
    // 마무리되는 것뿐, 다음 동작을 막지 않는다.
    tl.call(
      () => {
        this.cards.forEach((view) => {
          view.container.parent?.removeChild(view.container);
          view.container.destroy({ children: true });
        });
        // 이번 손의 정산이 끝났으니 base × mult 줄을 다음 손을 위해 0 × 0으로 되돌린다.
        this.scoreDisplay.setBaseMult(0, 0);
        onComplete?.();
      },
      [],
      breakthroughTime + cfg.cardExitDuration,
    );

    // 결과를 읽을 시간을 확보하는 스페이서. 프로퍼티 없이 duration만 소비해 타임라인 길이를 늘린다.
    tl.to({}, { duration: END_HOLD }, breakthroughTime + 0.1);
  }

  // @pixi/particle-emitter는 PixiJS v8을 지원하지 않아(peer dep <8.0.0) GSAP 기반으로 직접 구현한다.
  private triggerBreakthrough(): void {
    const cfg = juiceConfig;
    this.sound.playBreakthrough();
    this.shake.addTrauma(1);

    const origin = this.getParticleOrigin();
    const colors = [0xffd166, 0xff9f5b, 0xffffff];
    const gravity = 260;

    // 이번 파열에서 만드는 트윈들을 새로 추적하기 시작한다.
    this.particleTweens = [];

    // 파열 순간을 즉시 각인시키는 짧은 플래시 링. 개별 스파크보다 먼저 눈에 띈다.
    // blendMode "add"는 환경에 따라 렌더링이 탁해질 수 있어 일반 블렌드 + 밝은 색으로 대체.
    const flash = new Graphics().circle(0, 0, 36).fill({ color: 0xfff2c0 });
    flash.x = origin.x;
    flash.y = origin.y;
    this.particleLayer.addChild(flash);
    this.particleTweens.push(gsap.to(flash.scale, { x: 2.6, y: 2.6, duration: 0.4, ease: "power2.out" }));
    this.particleTweens.push(
      gsap.to(flash, {
        alpha: 0,
        duration: 0.4,
        ease: "power2.out",
        onComplete: () => {
          this.particleLayer.removeChild(flash);
          flash.destroy();
        },
      }),
    );

    for (let i = 0; i < cfg.particleCount; i++) {
      const sprite = new Sprite(Texture.WHITE);
      sprite.anchor.set(0.5);
      sprite.tint = colors[i % colors.length];

      // sprite.width/height 대입은 scale을 간접 계산하므로, 이후 onUpdate의 scale.set과
      // 충돌하지 않도록 baseScale을 직접 구해 t=0 시점부터 일관되게 사용한다.
      const baseSize = 8 + Math.random() * 10;
      const baseScale = baseSize / sprite.texture.width;
      sprite.scale.set(baseScale);
      sprite.x = origin.x;
      sprite.y = origin.y;
      this.particleLayer.addChild(sprite);

      const angle = Math.random() * Math.PI * 2;
      const speed = cfg.particleSpeed * (0.4 + Math.random() * 0.6);
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed;
      const lifetime = Math.max(0.05, cfg.particleLifetime * (0.7 + Math.random() * 0.3));

      // 위치/스케일은 감속하는 궤적을 위해 eased 진행값을 쓰고,
      // 알파는 별도 트윈으로 분리한다. 같은 eased 값을 알파에도 쓰면
      // power1.out 특성상 초반에 값이 급히 올라가 수명의 극히 일부만에 다 사라져버린다.
      const proxy = { t: 0 };
      this.particleTweens.push(
        gsap.to(proxy, {
          t: 1,
          duration: lifetime,
          ease: "power1.out",
          onUpdate: () => {
            sprite.x = origin.x + vx * proxy.t;
            sprite.y = origin.y + vy * proxy.t + gravity * proxy.t * proxy.t;
            sprite.scale.set(baseScale * (1 - proxy.t * 0.7));
          },
        }),
      );
      this.particleTweens.push(
        gsap.to(sprite, {
          alpha: 0,
          duration: lifetime,
          ease: "power1.in",
          onComplete: () => {
            this.particleLayer.removeChild(sprite);
            sprite.destroy();
          },
        }),
      );
    }
  }

  reset(): void {
    this.timeline?.kill();
    this.timeline = null;
    this.sound.stopRisingTone();
    this.cards.forEach((c) => c.resetVisual());
    this.scoreDisplay.reset(this.targetScore);

    // 파티클/플래시 트윈은 메인 타임라인에 속하지 않으므로 timeline.kill()로 정리되지 않는다.
    // 돌파 연출이 재생되던 도중 리셋되는 경우를 대비해, 대상(proxy 포함)이 아니라
    // 추적해둔 트윈 자체를 kill한 뒤에 화면에 남은 파티클/플래시를 제거한다.
    this.particleTweens.forEach((tween) => tween.kill());
    this.particleTweens = [];
    this.particleLayer.removeChildren().forEach((child) => child.destroy());
  }
}
