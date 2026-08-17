import { Application, Container, Text } from "pixi.js";
import { HWATU_DECK } from "../data/hwatuDeck";
import { CardView, CARD_WIDTH, CARD_HEIGHT } from "../render/CardView";
import type { CardData } from "../types/card";

// Phase 2 판독성 검증 전용 씬. 게임 로직과 무관하게 전통 화투 48장의
// 비주얼 디자인을 한눈에 점검하기 위한 갤러리다. URL #deck 으로 접근한다.
const PREVIEW_SCALE = 0.72;

export class DeckPreview {
  private app!: Application;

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

    const root = new Container();
    this.app.stage.addChild(root);

    // CardView 생성자가 요구하는 팝업 레이어. 미리보기에서는 실제로 쓰이지 않는다.
    const popupLayer = new Container();
    root.addChild(popupLayer);

    const title = new Text({
      text: "전통 화투 48장 미리보기 — Phase 2 판독성 검증용",
      style: { fill: 0xdddddd, fontSize: 18, fontWeight: "700" },
    });
    title.x = 24;
    title.y = 14;
    root.addChild(title);

    const cardsByMonth = new Map<number, CardData[]>();
    for (const identity of HWATU_DECK) {
      const list = cardsByMonth.get(identity.month) ?? [];
      list.push({ ...identity, scoreValue: 0 });
      cardsByMonth.set(identity.month, list);
    }

    await CardView.preload(Array.from(cardsByMonth.values()).flat());

    const colWidth = CARD_WIDTH * PREVIEW_SCALE + 10;
    const rowHeight = CARD_HEIGHT * PREVIEW_SCALE + 10;
    const startX = 24 + (CARD_WIDTH * PREVIEW_SCALE) / 2;
    const startY = 64 + (CARD_HEIGHT * PREVIEW_SCALE) / 2;

    for (let month = 1; month <= 12; month++) {
      const cards = cardsByMonth.get(month) ?? [];

      const monthLabel = new Text({
        text: `${month}월`,
        style: { fill: 0x8a8a99, fontSize: 12 },
      });
      monthLabel.anchor.set(0.5, 0);
      monthLabel.x = startX + (month - 1) * colWidth;
      monthLabel.y = 42;
      root.addChild(monthLabel);

      cards.forEach((card, row) => {
        const view = new CardView(card, startX + (month - 1) * colWidth, startY + row * rowHeight, popupLayer);
        view.container.scale.set(PREVIEW_SCALE);
        root.addChild(view.container);
      });
    }
  }
}
