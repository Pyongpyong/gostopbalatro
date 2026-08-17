import { Container, Graphics, Text } from "pixi.js";
import type { FederatedPointerEvent } from "pixi.js";
import gsap from "gsap";
import type { JokerInstance } from "../types/joker";
import { getJokerDefinition } from "../game/jokerEngine";

export const JOKER_CARD_WIDTH = 96;
export const JOKER_CARD_HEIGHT = 126;

export interface CardActionButton {
  label: string;
  onClick: () => void;
}

/**
 * 조커 카드의 임시 시각화 — 실제 카드 아트 없이 이름/효과 텍스트만 담은
 * 플레이스홀더(요청 3). CardView와 마찬가지로 pivot을 중앙에 둬서 container.x/y가
 * 카드의 중심 좌표가 되도록 한다.
 */
export class JokerCardView {
  readonly container: Container;
  readonly instance: JokerInstance;
  private readonly activeGlow: Graphics;
  private readonly priceTag: Text;
  private readonly soldOverlay: Container;
  private readonly actionOverlay: Container;
  private actionButtons: Container[] = [];

  constructor(instance: JokerInstance, x: number, y: number) {
    this.instance = instance;
    const def = getJokerDefinition(instance.jokerId);

    this.container = new Container();
    this.container.x = x;
    this.container.y = y;
    this.container.pivot.set(JOKER_CARD_WIDTH / 2, JOKER_CARD_HEIGHT / 2);

    this.container
      .addChild(new Graphics())
      .roundRect(0, 0, JOKER_CARD_WIDTH, JOKER_CARD_HEIGHT, 10)
      .fill(0x201a3a)
      .stroke({ width: 3, color: 0xffd166 });

    // 이 조커가 지금 발동했다는 걸 알리는 발광 테두리 — 평소엔 숨겨두고 pulse()에서만 잠깐 보인다.
    this.activeGlow = new Graphics()
      .roundRect(-5, -5, JOKER_CARD_WIDTH + 10, JOKER_CARD_HEIGHT + 10, 12)
      .stroke({ width: 4, color: 0xfff2c0 });
    this.activeGlow.alpha = 0;
    this.container.addChild(this.activeGlow);

    const nameText = new Text({
      text: def?.name ?? instance.jokerId,
      style: { fill: 0xffd166, fontSize: 14, fontWeight: "800", align: "center", wordWrap: true, wordWrapWidth: JOKER_CARD_WIDTH - 14 },
    });
    nameText.anchor.set(0.5, 0);
    nameText.x = JOKER_CARD_WIDTH / 2;
    nameText.y = 10;
    this.container.addChild(nameText);

    const descText = new Text({
      text: def?.description ?? "",
      style: { fill: 0xd8d8e2, fontSize: 10.5, align: "center", wordWrap: true, wordWrapWidth: JOKER_CARD_WIDTH - 14, lineHeight: 13 },
    });
    descText.anchor.set(0.5, 0);
    descText.x = JOKER_CARD_WIDTH / 2;
    descText.y = 40;
    this.container.addChild(descText);

    // 상점 진열 전용 — 가격표(하단)와 "구매됨" 오버레이. 보유 조커 패널에서는 둘 다 안 쓴다.
    this.priceTag = new Text({
      text: "",
      style: { fill: 0xffd166, fontSize: 12, fontWeight: "800", align: "center" },
    });
    this.priceTag.anchor.set(0.5, 1);
    this.priceTag.x = JOKER_CARD_WIDTH / 2;
    this.priceTag.y = JOKER_CARD_HEIGHT - 6;
    this.priceTag.visible = false;
    this.container.addChild(this.priceTag);

    this.soldOverlay = new Container();
    this.soldOverlay.addChild(new Graphics().roundRect(0, 0, JOKER_CARD_WIDTH, JOKER_CARD_HEIGHT, 10).fill({ color: 0x000000, alpha: 0.65 }));
    const soldText = new Text({ text: "구매됨", style: { fill: 0xffd166, fontSize: 14, fontWeight: "800" } });
    soldText.anchor.set(0.5);
    soldText.x = JOKER_CARD_WIDTH / 2;
    soldText.y = JOKER_CARD_HEIGHT / 2;
    this.soldOverlay.addChild(soldText);
    this.soldOverlay.visible = false;
    this.container.addChild(this.soldOverlay);

    // 구매/판매 확인 버튼 오버레이 — 카드를 탭하면 이 위에 버튼(들)이 뜬다
    // (showActionOverlay). 배경은 non-interactive라 버튼이 아닌 곳을 다시
    // 탭하면 이벤트가 그대로 카드 자신의 탭 핸들러까지 버블링되어 닫힌다.
    this.actionOverlay = new Container();
    this.actionOverlay.addChild(new Graphics().roundRect(0, 0, JOKER_CARD_WIDTH, JOKER_CARD_HEIGHT, 10).fill({ color: 0x000000, alpha: 0.82 }));
    this.actionOverlay.visible = false;
    this.container.addChild(this.actionOverlay);
  }

  reposition(x: number, y: number): void {
    this.container.x = x;
    this.container.y = y;
  }

  /** 상점 진열대용 가격표 — null이면 숨긴다. 배경색은 구매 가능 여부에 따라 호출부가 정한다. */
  setPriceTag(label: string | null, affordable = true): void {
    if (label === null) {
      this.priceTag.visible = false;
      return;
    }
    this.priceTag.visible = true;
    this.priceTag.text = label;
    this.priceTag.style.fill = affordable ? 0xffd166 : 0x8a6a4a;
  }

  /** 이미 구매된 진열 칸을 어둡게 덮는다. */
  setSold(sold: boolean): void {
    this.soldOverlay.visible = sold;
    this.container.eventMode = sold ? "none" : this.container.eventMode;
  }

  /** 드래그 재정렬이 아니라 단순 클릭(상점 구매)만 필요할 때 쓴다. */
  enableClick(onClick: () => void): void {
    this.container.eventMode = "static";
    this.container.cursor = "pointer";
    this.container.on("pointerdown", onClick);
  }

  /** 카드 전체를 덮는 확인 버튼(들)을 띄운다 — 기존 버튼은 전부 지우고 다시 그린다. */
  showActionOverlay(buttons: CardActionButton[]): void {
    this.actionButtons.forEach((b) => b.destroy({ children: true }));
    this.actionButtons = [];

    const btnWidth = 78;
    const btnHeight = 26;
    const gap = 6;
    const totalHeight = buttons.length * btnHeight + (buttons.length - 1) * gap;
    const startY = (JOKER_CARD_HEIGHT - totalHeight) / 2;

    buttons.forEach((b, i) => {
      const btn = new Container();
      btn.eventMode = "static";
      btn.cursor = "pointer";
      btn.addChild(new Graphics().roundRect(0, 0, btnWidth, btnHeight, 6).fill(0xffd166));
      const label = new Text({ text: b.label, style: { fill: 0x2a1e08, fontSize: 11, fontWeight: "800", align: "center" } });
      label.anchor.set(0.5);
      label.x = btnWidth / 2;
      label.y = btnHeight / 2;
      btn.addChild(label);
      btn.x = (JOKER_CARD_WIDTH - btnWidth) / 2;
      btn.y = startY + i * (btnHeight + gap);
      // 버튼 클릭이 카드 자신의 탭 핸들러(오버레이 토글)로 버블링되지 않도록 막는다 —
      // 안 막으면 버튼을 눌러도 곧장 오버레이가 열렸다 닫혔다 한다.
      btn.on("pointerdown", (e: FederatedPointerEvent) => {
        e.stopPropagation();
        b.onClick();
      });
      this.actionOverlay.addChild(btn);
      this.actionButtons.push(btn);
    });

    this.actionOverlay.visible = true;
  }

  hideActionOverlay(): void {
    this.actionOverlay.visible = false;
  }

  isActionOverlayOpen(): boolean {
    return this.actionOverlay.visible;
  }

  /** "이 조커가 지금 발동했다"는 신호 — 살짝 커졌다 돌아오면서 테두리가 잠깐 밝게 빛난다. */
  pulse(): gsap.core.Timeline {
    return gsap
      .timeline()
      .to(this.container.scale, { x: 1.15, y: 1.15, duration: 0.14, ease: "back.out(3)" }, 0)
      .to(this.container.scale, { x: 1, y: 1, duration: 0.22, ease: "power2.out" })
      .to(this.activeGlow, { alpha: 1, duration: 0.1 }, 0)
      .to(this.activeGlow, { alpha: 0, duration: 0.3 }, 0.1);
  }
}
