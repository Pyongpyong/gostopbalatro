import { Assets, Container, Graphics, Sprite, Text } from "pixi.js";
import gsap from "gsap";
import type { CardData } from "../types/card";
import { juiceConfig } from "../config/juice";
import { cardImageUrlByCategory } from "../data/hwatuCardArt";

export const CARD_WIDTH = 90;
// assets/cards/ SVG의 실제 crop 비율(py/extract_cards.py의 CARD_W/H + 여백)을 따른
// 세로 길이. 비율을 어긋나게 늘리면 그림이 찌그러져 판독성이 떨어지므로 고정한다.
export const CARD_HEIGHT = 141;

// 카드를 선택했을 때 위로 뜨는 높이(px). createPopTimeline의 팝업과는 별개의 정적 상태.
export const SELECT_LIFT = 16;

function resolveImageUrl(data: CardData): string {
  return data.imagePath ?? cardImageUrlByCategory(data.month, data.category);
}

/**
 * 카드 뒷면 그래픽. CardView의 뒷면과 DeckView의 덱 더미가 같은 모양을
 * 쓰도록 모듈 함수로 뺐다 — 새 SVG 에셋 없이 Graphics로 그린 자주색 바탕 +
 * 금색 테두리 + 다이아몬드 장식.
 */
export function createCardBackGraphic(): Graphics {
  const g = new Graphics();
  g.roundRect(0, 0, CARD_WIDTH, CARD_HEIGHT, 10).fill(0x2a1f4d).stroke({ width: 4, color: 0xffd166 });

  const cx = CARD_WIDTH / 2;
  const cy = CARD_HEIGHT / 2;
  const half = 18;
  g.moveTo(cx, cy - half)
    .lineTo(cx + half * 0.7, cy)
    .lineTo(cx, cy + half)
    .lineTo(cx - half * 0.7, cy)
    .closePath()
    .stroke({ width: 2, color: 0xffd166, alpha: 0.7 });

  return g;
}

export class CardView {
  readonly container: Container;
  readonly data: CardData;
  private baseX: number;
  private baseY: number;
  private readonly popupLayer: Container;
  private readonly frontSprite: Sprite;
  private readonly backGraphic: Graphics;
  private readonly selectHighlight: Graphics;
  private selected = false;

  /** CardView를 생성하기 전에 필요한 카드 이미지를 전부 캐시에 올려둔다. */
  static async preload(cardsToPreload: CardData[]): Promise<void> {
    const urls = Array.from(new Set(cardsToPreload.map(resolveImageUrl)));
    await Assets.load(urls);
  }

  constructor(data: CardData, x: number, y: number, popupLayer: Container) {
    this.data = data;
    this.baseX = x;
    this.baseY = y;
    this.popupLayer = popupLayer;

    this.container = new Container();
    this.container.x = x;
    this.container.y = y;
    this.container.pivot.set(CARD_WIDTH / 2, CARD_HEIGHT / 2);
    this.container.eventMode = "static";
    this.container.cursor = "pointer";

    this.backGraphic = createCardBackGraphic();
    this.backGraphic.visible = false;
    this.container.addChild(this.backGraphic);

    this.frontSprite = Sprite.from(resolveImageUrl(data));
    this.frontSprite.width = CARD_WIDTH;
    this.frontSprite.height = CARD_HEIGHT;
    this.container.addChild(this.frontSprite);

    // 선택 상태를 알리는 테두리 글로우. 카드 아트 바깥쪽에 그려서 어떤 배경색의
    // 카드에서도 잘 보이게 한다. 기본은 숨김.
    this.selectHighlight = new Graphics()
      .roundRect(-4, -4, CARD_WIDTH + 8, CARD_HEIGHT + 8, 10)
      .stroke({ width: 4, color: 0xffd166 });
    this.selectHighlight.visible = false;
    this.container.addChild(this.selectHighlight);
  }

  get isSelected(): boolean {
    return this.selected;
  }

  /** 앞면(카드 그림)을 보일지 뒷면을 보일지 즉시 전환한다. */
  setFaceUp(value: boolean): void {
    this.frontSprite.visible = value;
    this.backGraphic.visible = !value;
  }

  /** 선택 상태를 설정하고 위로 뜨는 애니메이션과 테두리 글로우를 재생한다. */
  setSelected(value: boolean): void {
    if (this.selected === value) return;
    this.selected = value;
    this.selectHighlight.visible = value;
    gsap.to(this.container, {
      y: value ? this.baseY - SELECT_LIFT : this.baseY,
      duration: 0.18,
      ease: "power2.out",
    });
  }

  /**
   * 카드 팝업(위로 튀며 스케일 펄스 후 복귀) 타임라인. settleOffsetY를 주면
   * 원래 자리로 완전히 복귀하지 않고 그만큼 어긋난 위치에 자리잡는다(판정된
   * 카드가 살짝 위로 이동해서 멈추는 연출용, 기본 0=원래 자리로 복귀).
   *
   * y는 전부 GSAP 상대값("+="/"-=")으로 써서, 이 타임라인이 실제로 재생되는
   * 시점의 container.y를 기준으로 움직인다. 앞선 집결(gather) 애니메이션이
   * 아직 재생되지 않은 시점(=이 메서드가 *호출*되는 시점)의 절대 좌표를
   * 미리 구워 넣으면(예: 손패 위치) 집결이 끝난 뒤 재생될 때 그 좌표로
   * 되돌아가버리는 버그가 난다. 재생 시점은 ScoreResolver가 결정한다.
   */
  createPopTimeline(settleOffsetY = 0): gsap.core.Timeline {
    const cfg = juiceConfig;
    const upDuration = cfg.cardPopupDuration * 0.45;
    const downDuration = cfg.cardPopupDuration * 0.55;

    const tl = gsap.timeline();
    tl.to(this.container, { y: `-=${cfg.cardPopupHeight}`, duration: upDuration, ease: "power2.out" }, 0);
    tl.to(this.container.scale, { x: cfg.cardScalePulse, y: cfg.cardScalePulse, duration: upDuration, ease: "power2.out" }, 0);
    tl.to(this.container, { y: `+=${cfg.cardPopupHeight + settleOffsetY}`, duration: downDuration, ease: "bounce.out" });
    tl.to(this.container.scale, { x: 1, y: 1, duration: downDuration, ease: "power2.out" }, "<");
    return tl;
  }

  /**
   * 판정에 기여하지 않은(비판정) 카드가 튀어 오르지 않고 살짝 아래로 가라앉으며
   * 약간 어두워지는 타임라인 — "이 카드는 세지 않았다"는 신호. createPopTimeline과
   * 같은 이유로 y는 상대값("+=")을 쓴다.
   */
  createUnmatchedTimeline(settleOffsetY: number): gsap.core.Timeline {
    const cfg = juiceConfig;
    const tl = gsap.timeline();
    tl.to(this.container, { y: `+=${settleOffsetY}`, duration: cfg.cardPopupDuration, ease: "power2.out" }, 0);
    tl.to(this.container, { alpha: 0.55, duration: cfg.cardPopupDuration, ease: "power2.out" }, 0);
    return tl;
  }

  /** 족보 이름 + 획득 점수 등, 임의 텍스트를 카드 위로 띄워 상승·페이드시킨다 */
  spawnScorePopup(label: string): void {
    const text = new Text({
      text: label,
      style: {
        fill: 0xfff2c0,
        fontSize: 20,
        fontWeight: "800",
        stroke: { color: 0x000000, width: 4 },
      },
    });
    text.anchor.set(0.5);
    text.x = this.container.x;
    text.y = this.container.y - CARD_HEIGHT / 2;
    text.alpha = 0;
    this.popupLayer.addChild(text);

    gsap
      .timeline()
      .to(text, { alpha: 1, y: text.y - 20, duration: 0.15, ease: "power1.out" })
      .to(text, { y: text.y - 60, alpha: 0, duration: 0.55, ease: "power1.in" })
      .call(() => {
        this.popupLayer.removeChild(text);
        text.destroy();
      });
  }

  /** 리사이즈 등으로 카드의 기준 위치를 다시 잡고, 그 자리로 즉시 스냅시킨다. */
  reposition(x: number, y: number): void {
    this.baseX = x;
    this.baseY = y;
    this.container.x = x;
    this.container.y = y;
  }

  /** 컨테이너는 그대로 두고 기준 위치(baseX/baseY)만 갱신한다 — playDealIn의 목적지 지정용. */
  setHomePosition(x: number, y: number): void {
    this.baseX = x;
    this.baseY = y;
  }

  /**
   * (fromX,fromY)에 뒷면으로 나타나 baseX/baseY까지 이동하며, 도착할 즈음
   * 좌우로 접혔다 펴지는 연출과 함께 앞면으로 뒤집힌다. delay만큼 시작을
   * 늦춰 여러 장을 스태거로 딜할 수 있다.
   */
  playDealIn(fromX: number, fromY: number, delay: number): gsap.core.Timeline {
    const cfg = juiceConfig;
    this.container.x = fromX;
    this.container.y = fromY;
    this.container.alpha = 1;
    this.setFaceUp(false);

    const tl = gsap.timeline();
    tl.to(this.container, { x: this.baseX, y: this.baseY, duration: cfg.dealMoveDuration, ease: "power2.out" }, delay);

    const flipStart = delay + cfg.dealMoveDuration * 0.6;
    const halfFlip = cfg.dealFlipDuration / 2;
    tl.to(this.container.scale, { x: 0, duration: halfFlip, ease: "power1.in" }, flipStart);
    tl.call(() => this.setFaceUp(true), [], flipStart + halfFlip);
    tl.to(this.container.scale, { x: 1, duration: halfFlip, ease: "power1.out" }, flipStart + halfFlip);
    return tl;
  }

  /** 임의 좌표로 이동한다(제출 카드가 화면 중앙으로 모이는 연출 등). */
  flyTo(x: number, y: number, duration: number): gsap.core.Tween {
    return gsap.to(this.container, { x, y, duration, ease: "power2.inOut" });
  }

  /** targetY(절대좌표)로 이동하며 페이드아웃한다 — 정산/버리기 후 화면 밖 퇴장용. */
  exitTo(targetY: number, duration: number): gsap.core.Timeline {
    const tl = gsap.timeline();
    tl.to(this.container, { y: targetY, duration, ease: "power1.in" }, 0);
    tl.to(this.container, { alpha: 0, duration: duration * 0.6, ease: "power1.in" }, duration * 0.4);
    return tl;
  }

  resetVisual(): void {
    // ScoreResolver가 정산이 끝난 카드를 스스로 destroy하므로, 이미 파괴된
    // 카드에 대해 reset()이 뒤늦게 호출될 수 있다 — 그런 경우 조용히 무시한다.
    if (this.container.destroyed) return;
    gsap.killTweensOf(this.container);
    gsap.killTweensOf(this.container.scale);
    this.container.x = this.baseX;
    this.container.y = this.baseY;
    this.container.alpha = 1;
    this.container.scale.set(1);
    this.selected = false;
    this.selectHighlight.visible = false;
  }
}
