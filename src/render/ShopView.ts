import { Container, Text } from "pixi.js";
import type { JokerDefinition } from "../types/joker";
import type { ElementCardDefinition } from "../types/elementCard";
import { JokerCardView, JOKER_CARD_HEIGHT, JOKER_CARD_WIDTH } from "./JokerCardView";
import { ElementCardView, ELEMENT_CARD_HEIGHT, ELEMENT_CARD_WIDTH } from "./ElementCardView";
import { CURRENCY_UNIT } from "../data/shopConfig";
import { createButton } from "./Button";

// 조커 진열 행 다음에 원소 카드 진열 행이 오고, 그 아래 리롤/다음 스테이지
// 버튼과 힌트가 온다 — 각 구간의 y 오프셋을 한곳에 모아서 계산한다.
const OFFER_ROW_Y = 50;
const ELEMENT_LABEL_Y = OFFER_ROW_Y + JOKER_CARD_HEIGHT + 22;
const ELEMENT_ROW_Y = ELEMENT_LABEL_Y + 18;
const BUTTON_ROW_Y = ELEMENT_ROW_Y + ELEMENT_CARD_HEIGHT + 30;
const HINT_Y = BUTTON_ROW_Y + 60;

/**
 * 스테이지 클리어 후 다음 스테이지로 넘어가기 전에 뜨는 상점 — 조커 2장과
 * 원소 카드(족보 레벨업용 소비 아이템) 1장을 무작위로 진열하고(shopEngine.ts),
 * 구매/리롤/다음 스테이지 버튼을 보여준다. PlayScene이 이 컨테이너의 표시
 * 여부와 위치만 관리한다.
 */
export class ShopView {
  readonly container: Container;
  private readonly title: Text;
  private readonly offerLayer: Container;
  private readonly elementLabel: Text;
  private readonly elementLayer: Container;
  private readonly rerollButton: Container;
  private readonly rerollLabel: Text;
  private readonly continueButton: Container;
  private readonly hint: Text;
  private offerViews: JokerCardView[] = [];
  private elementViews: ElementCardView[] = [];
  private openOfferOverlay: JokerCardView | null = null;
  private openElementOfferOverlay: ElementCardView | null = null;

  constructor(
    private readonly onBuy: (offerIndex: number) => void,
    private readonly onBuyElement: (offerIndex: number) => void,
    private readonly onUseElement: (offerIndex: number) => void,
    private readonly onReroll: () => void,
    private readonly onContinue: () => void,
  ) {
    this.container = new Container();

    this.title = new Text({ text: "상점", style: { fill: 0xffd166, fontSize: 22, fontWeight: "800" } });
    this.title.anchor.set(0.5, 0);
    this.container.addChild(this.title);

    this.offerLayer = new Container();
    this.offerLayer.y = OFFER_ROW_Y;
    this.container.addChild(this.offerLayer);

    this.elementLabel = new Text({ text: "원소 카드 (족보 레벨업)", style: { fill: 0x5fd6c4, fontSize: 13, fontWeight: "700" } });
    this.elementLabel.anchor.set(0.5, 0);
    this.elementLabel.y = ELEMENT_LABEL_Y;
    this.container.addChild(this.elementLabel);

    this.elementLayer = new Container();
    this.elementLayer.y = ELEMENT_ROW_Y;
    this.container.addChild(this.elementLayer);

    this.rerollButton = createButton("리롤", 0x3a3560, 0xffffff, () => this.onReroll(), 168, 44);
    this.rerollButton.y = BUTTON_ROW_Y;
    this.rerollButton.x = -168 - 10;
    this.container.addChild(this.rerollButton);
    this.rerollLabel = this.rerollButton.children[1] as Text;

    this.continueButton = createButton("다음 스테이지로", 0xffd166, 0x2a1e08, () => this.onContinue(), 168, 44);
    this.continueButton.y = BUTTON_ROW_Y;
    this.continueButton.x = 10;
    this.container.addChild(this.continueButton);

    this.hint = new Text({
      text: "조커/원소 카드를 탭하면 구매 버튼이 뜹니다 (원소 카드는 즉시 사용도 가능)",
      style: { fill: 0x8a8a99, fontSize: 14 },
    });
    this.hint.anchor.set(0.5, 0);
    this.hint.y = HINT_Y;
    this.container.addChild(this.hint);
  }

  /**
   * offers[i]가 null이면 그 칸은 이미 팔린(구매됨) 칸이다. prices[i]는 offers[i]가
   * null이 아닐 때만 의미가 있다. affordable은 지금 머니로 살 수 있는지.
   */
  setOffers(offers: (JokerDefinition | null)[], prices: number[], affordable: boolean[]): void {
    this.offerViews.forEach((v) => v.container.destroy({ children: true }));
    this.offerViews = [];
    this.openOfferOverlay = null;

    const spacing = JOKER_CARD_WIDTH + 24;
    const totalWidth = spacing * (offers.length - 1);
    const startX = -totalWidth / 2;

    offers.forEach((offer, i) => {
      const x = startX + i * spacing;
      const instance = { instanceId: `shop-offer-${i}`, jokerId: offer?.id ?? "" };
      const view = new JokerCardView(instance, x, JOKER_CARD_HEIGHT / 2);
      this.offerLayer.addChild(view.container);
      this.offerViews.push(view);

      if (!offer) {
        view.setSold(true);
        return;
      }
      view.setPriceTag(`${prices[i]}${CURRENCY_UNIT}`, affordable[i]);
      if (affordable[i]) {
        view.enableClick(() => this.toggleOfferOverlay(view, i, prices[i]));
      } else {
        view.container.alpha = 0.6;
      }
    });
  }

  /** 탭하면 "구매" 버튼을 오버레이하고, 그 버튼을 눌러야 실제 구매가 실행된다. */
  private toggleOfferOverlay(view: JokerCardView, index: number, price: number): void {
    if (this.openOfferOverlay === view) {
      view.hideActionOverlay();
      this.openOfferOverlay = null;
      return;
    }
    this.openOfferOverlay?.hideActionOverlay();
    view.showActionOverlay([{ label: `구매 (${price}${CURRENCY_UNIT})`, onClick: () => this.onBuy(index) }]);
    this.openOfferOverlay = view;
  }

  /**
   * 원소 카드 진열 — 구조는 setOffers와 비슷하지만 버튼이 최대 2개(구매/사용)다.
   * canAfford[i]는 순전히 가격만 보고(머니가 충분한지) — 하나라도 못 사면 카드
   * 자체가 탭이 안 된다. canHold는 지금 인벤토리에 자리가 있는지(전 칸 공통값) —
   * 자리가 없으면 "구매"는 빠지고 "사용"만 남는다(사용은 인벤토리를 거치지 않고
   * 바로 레벨업하므로 자리 여부와 무관하다).
   */
  setElementOffers(offers: (ElementCardDefinition | null)[], prices: number[], canAfford: boolean[], canHold: boolean): void {
    this.elementViews.forEach((v) => v.container.destroy({ children: true }));
    this.elementViews = [];
    this.openElementOfferOverlay = null;

    const spacing = ELEMENT_CARD_WIDTH + 24;
    const totalWidth = spacing * (offers.length - 1);
    const startX = -totalWidth / 2;

    offers.forEach((offer, i) => {
      const x = startX + i * spacing;
      const instance = { instanceId: `shop-element-${i}`, cardId: offer?.id ?? "" };
      const view = new ElementCardView(instance, x, ELEMENT_CARD_HEIGHT / 2);
      this.elementLayer.addChild(view.container);
      this.elementViews.push(view);

      if (!offer) {
        view.setSold(true);
        return;
      }
      view.setPriceTag(`${prices[i]}${CURRENCY_UNIT}`, canAfford[i]);
      if (canAfford[i]) {
        view.enableClick(() => this.toggleElementOfferOverlay(view, i, prices[i], canHold));
      } else {
        view.container.alpha = 0.6;
      }
    });
  }

  private toggleElementOfferOverlay(view: ElementCardView, index: number, price: number, canHold: boolean): void {
    if (this.openElementOfferOverlay === view) {
      view.hideActionOverlay();
      this.openElementOfferOverlay = null;
      return;
    }
    this.openElementOfferOverlay?.hideActionOverlay();
    const buttons = [
      ...(canHold ? [{ label: `구매 (${price}${CURRENCY_UNIT})`, onClick: () => this.onBuyElement(index) }] : []),
      { label: `사용 (${price}${CURRENCY_UNIT})`, onClick: () => this.onUseElement(index) },
    ];
    view.showActionOverlay(buttons);
    this.openElementOfferOverlay = view;
  }

  setRerollCost(cost: number, affordable: boolean): void {
    this.rerollLabel.text = `리롤 (${cost}${CURRENCY_UNIT})`;
    this.rerollButton.eventMode = affordable ? "static" : "none";
    this.rerollButton.alpha = affordable ? 1 : 0.4;
  }

  reposition(x: number, y: number): void {
    this.container.x = x;
    this.container.y = y;
  }
}
