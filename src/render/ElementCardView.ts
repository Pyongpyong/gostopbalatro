import { Container, Graphics, Text } from "pixi.js";
import type { FederatedPointerEvent } from "pixi.js";
import gsap from "gsap";
import type { ElementCardInstance } from "../types/elementCard";
import { getElementCardDefinition } from "../game/elementCardEngine";
import type { CardActionButton } from "./JokerCardView";

export const ELEMENT_CARD_WIDTH = 96;
export const ELEMENT_CARD_HEIGHT = 126;

/**
 * 원소 카드(족보 레벨업용 소비 아이템)의 임시 시각화 — JokerCardView와 같은
 * 뼈대(이름 + 설명 텍스트만, 아트 없음)를 쓰되 조커 전용 로직(가격표/판매완료
 * 오버레이는 상점 진열에서, "사용" 클릭은 인벤토리에서 각각 쓰인다)에 맞춰
 * 새로 만들었다. 색은 조커(보라)와 구분되도록 짙은 청록 계열을 쓴다.
 */
export class ElementCardView {
  readonly container: Container;
  readonly instance: ElementCardInstance;
  private readonly priceTag: Text;
  private readonly soldOverlay: Container;
  private readonly actionOverlay: Container;
  private actionButtons: Container[] = [];

  constructor(instance: ElementCardInstance, x: number, y: number) {
    this.instance = instance;
    const def = getElementCardDefinition(instance.cardId);

    this.container = new Container();
    this.container.x = x;
    this.container.y = y;
    this.container.pivot.set(ELEMENT_CARD_WIDTH / 2, ELEMENT_CARD_HEIGHT / 2);

    this.container
      .addChild(new Graphics())
      .roundRect(0, 0, ELEMENT_CARD_WIDTH, ELEMENT_CARD_HEIGHT, 10)
      .fill(0x0f2a2e)
      .stroke({ width: 3, color: 0x5fd6c4 });

    const nameText = new Text({
      text: def?.name ?? instance.cardId,
      style: { fill: 0x5fd6c4, fontSize: 15, fontWeight: "800", align: "center", wordWrap: true, wordWrapWidth: ELEMENT_CARD_WIDTH - 14 },
    });
    nameText.anchor.set(0.5, 0);
    nameText.x = ELEMENT_CARD_WIDTH / 2;
    nameText.y = 10;
    this.container.addChild(nameText);

    const descText = new Text({
      text: def?.description ?? "",
      style: { fill: 0xd8d8e2, fontSize: 10.5, align: "center", wordWrap: true, wordWrapWidth: ELEMENT_CARD_WIDTH - 14, lineHeight: 13 },
    });
    descText.anchor.set(0.5, 0);
    descText.x = ELEMENT_CARD_WIDTH / 2;
    descText.y = 40;
    this.container.addChild(descText);

    // 상점 진열 전용 — 가격표(하단)와 "구매됨" 오버레이. 인벤토리 슬롯에서는 둘 다 안 쓴다.
    this.priceTag = new Text({
      text: "",
      style: { fill: 0x5fd6c4, fontSize: 12, fontWeight: "800", align: "center" },
    });
    this.priceTag.anchor.set(0.5, 1);
    this.priceTag.x = ELEMENT_CARD_WIDTH / 2;
    this.priceTag.y = ELEMENT_CARD_HEIGHT - 6;
    this.priceTag.visible = false;
    this.container.addChild(this.priceTag);

    this.soldOverlay = new Container();
    this.soldOverlay.addChild(new Graphics().roundRect(0, 0, ELEMENT_CARD_WIDTH, ELEMENT_CARD_HEIGHT, 10).fill({ color: 0x000000, alpha: 0.65 }));
    const soldText = new Text({ text: "구매됨", style: { fill: 0x5fd6c4, fontSize: 14, fontWeight: "800" } });
    soldText.anchor.set(0.5);
    soldText.x = ELEMENT_CARD_WIDTH / 2;
    soldText.y = ELEMENT_CARD_HEIGHT / 2;
    this.soldOverlay.addChild(soldText);
    this.soldOverlay.visible = false;
    this.container.addChild(this.soldOverlay);

    // 구매/사용/판매 확인 버튼 오버레이 — JokerCardView와 동일한 방식.
    this.actionOverlay = new Container();
    this.actionOverlay.addChild(new Graphics().roundRect(0, 0, ELEMENT_CARD_WIDTH, ELEMENT_CARD_HEIGHT, 10).fill({ color: 0x000000, alpha: 0.82 }));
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
    this.priceTag.style.fill = affordable ? 0x5fd6c4 : 0x4a6a68;
  }

  /** 이미 구매된 진열 칸을 어둡게 덮는다. */
  setSold(sold: boolean): void {
    this.soldOverlay.visible = sold;
    this.container.eventMode = sold ? "none" : this.container.eventMode;
  }

  /** 클릭만 필요할 때(상점 구매, 인벤토리 "사용") 쓴다 — 드래그 재정렬은 없다. */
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
    const startY = (ELEMENT_CARD_HEIGHT - totalHeight) / 2;

    buttons.forEach((b, i) => {
      const btn = new Container();
      btn.eventMode = "static";
      btn.cursor = "pointer";
      btn.addChild(new Graphics().roundRect(0, 0, btnWidth, btnHeight, 6).fill(0x5fd6c4));
      const label = new Text({ text: b.label, style: { fill: 0x0f2a2e, fontSize: 11, fontWeight: "800", align: "center" } });
      label.anchor.set(0.5);
      label.x = btnWidth / 2;
      label.y = btnHeight / 2;
      btn.addChild(label);
      btn.x = (ELEMENT_CARD_WIDTH - btnWidth) / 2;
      btn.y = startY + i * (btnHeight + gap);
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

  /** 인벤토리에서 "사용"됐을 때 — 살짝 커졌다 사라지며 퇴장한다. */
  useAndFadeOut(): gsap.core.Timeline {
    return gsap
      .timeline()
      .to(this.container.scale, { x: 1.2, y: 1.2, duration: 0.16, ease: "back.out(3)" }, 0)
      .to(this.container, { alpha: 0, duration: 0.24, ease: "power2.in" }, 0.1);
  }
}
