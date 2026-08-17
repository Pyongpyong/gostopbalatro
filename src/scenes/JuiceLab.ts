import { Application, Container, Text } from "pixi.js";
import type { CardData } from "../types/card";
import type { HandEvaluation, HandMatch } from "../game/handEvaluator";
import { CardView } from "../render/CardView";
import { ScoreDisplay } from "../render/ScoreDisplay";
import { ShakeController } from "../render/ShakeController";
import { SoundManager } from "../audio/SoundManager";
import { ScoreResolver } from "../sequence/ScoreResolver";
import { TweakPanel } from "../debug/TweakPanel";

// Phase 1 juice 데모용 임의 고정값. 실제 base × mult 계산 규칙은 Phase 3에서 정한다.
const TARGET_SCORE = 265;

// 범주를 섞은 임의 예시 손패. 족보 판정(handEvaluator)을 거치지 않고 카드 1장 =
// 정산 스텝 1개로 그대로 재생하는, 순수 연출 튜닝용 데모다.
const DEMO_HAND: CardData[] = [
  { id: "c1", month: 1, category: "gwang", scoreValue: 20 },
  { id: "c2", month: 3, category: "tti", scoreValue: 10 },
  { id: "c3", month: 5, category: "yeol", scoreValue: 10 },
  { id: "c4", month: 8, category: "gwang", scoreValue: 20 },
  { id: "c5", month: 9, category: "pi", scoreValue: 5 },
  { id: "c6", month: 10, category: "tti", scoreValue: 10 },
  { id: "c7", month: 11, category: "yeol", scoreValue: 10 },
  { id: "c8", month: 12, category: "pi", scoreValue: 5 },
];

/** ScoreResolver는 이제 HandEvaluation을 재생한다 — 데모 손패를 카드 1장 = 매치 1개로 감싼다. */
function demoHandToEvaluation(cards: CardData[]): HandEvaluation {
  const matches: HandMatch[] = cards.map((c) => ({
    ruleId: c.id,
    label: "",
    cardIds: [c.id],
    baseScore: c.scoreValue ?? 0,
    multBonus: c.category === "gwang" ? 1 : 0,
  }));
  const totalBase = matches.reduce((sum, m) => sum + m.baseScore, 0);
  const totalMult = 1 + matches.reduce((sum, m) => sum + m.multBonus, 0);
  return { matches, totalBase, totalMult, totalScore: totalBase * totalMult };
}

export class JuiceLab {
  private app!: Application;
  private resolver!: ScoreResolver;

  async init(): Promise<void> {
    this.app = new Application();
    await this.app.init({
      resizeTo: window,
      background: 0x0f0f14,
      antialias: true,
    });

    const mount = document.getElementById("app");
    if (!mount) throw new Error("#app 마운트 지점을 찾을 수 없습니다");
    mount.appendChild(this.app.canvas);

    // ShakeController가 흔들 대상 루트. 화면 흔들림은 이 컨테이너 전체에 적용된다.
    const shakeRoot = new Container();
    this.app.stage.addChild(shakeRoot);

    const cardLayer = new Container();
    const popupLayer = new Container();
    const particleLayer = new Container();
    shakeRoot.addChild(cardLayer, popupLayer, particleLayer);

    const scoreDisplay = new ScoreDisplay(TARGET_SCORE);
    shakeRoot.addChild(scoreDisplay.container);

    const hint = new Text({
      text: "스페이스바: 재생   ·   R: 리셋",
      style: { fill: 0x8a8a99, fontSize: 16 },
    });
    hint.anchor.set(0.5, 1);
    shakeRoot.addChild(hint);

    await CardView.preload(DEMO_HAND);

    // ScoreResolver가 정산이 끝난 카드를 스스로 destroy하므로, 재생할 때마다
    // 카드를 새로 만든다 — cards/resolver를 재대입 가능하게 let으로 둔다.
    let cards: CardView[] = [];

    const layout = (): void => {
      const w = this.app.renderer.width;
      const h = this.app.renderer.height;

      // Tweakpane 패널이 우측 상단을 고정 폭으로 덮으므로, 그 영역을 피해 왼쪽에서 중앙 정렬한다.
      const panelReserve = 300;
      const playAreaWidth = Math.max(w - panelReserve, 480);

      scoreDisplay.container.x = playAreaWidth / 2;
      scoreDisplay.container.y = 60;

      hint.x = playAreaWidth / 2;
      hint.y = h - 20;

      const spacing = Math.min(110, (playAreaWidth - 100) / (cards.length - 1 || 1));
      const totalWidth = spacing * (cards.length - 1);
      const startX = playAreaWidth / 2 - totalWidth / 2;
      const cardY = h - 160;
      cards.forEach((card, i) => card.reposition(startX + i * spacing, cardY));
    };

    const shake = new ShakeController(shakeRoot);
    const sound = new SoundManager();

    const rebuildCards = (): void => {
      cards.forEach((c) => {
        if (!c.container.destroyed) {
          cardLayer.removeChild(c.container);
          c.container.destroy({ children: true });
        }
      });
      cards = DEMO_HAND.map((data) => new CardView(data, 0, 0, popupLayer));
      cards.forEach((card) => cardLayer.addChild(card.container));
      layout();

      this.resolver = new ScoreResolver(
        cards,
        scoreDisplay,
        shake,
        sound,
        particleLayer,
        TARGET_SCORE,
        () => ({ x: scoreDisplay.container.x, y: scoreDisplay.container.y + 40 }),
        () => ({ x: scoreDisplay.container.x, y: this.app.renderer.height / 2 }),
      );
    };

    rebuildCards();
    window.addEventListener("resize", () => {
      if (!this.resolver.isPlaying()) layout();
    });

    new TweakPanel();

    window.addEventListener("keydown", (e) => {
      if (e.code === "Space") {
        e.preventDefault();
        if (this.resolver.isPlaying()) return;
        rebuildCards();
        this.resolver.play(demoHandToEvaluation(DEMO_HAND), 0, [], []);
      } else if (e.code === "KeyR") {
        this.resolver.reset();
      }
    });
  }
}
