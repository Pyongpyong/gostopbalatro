import { Container, Text } from "pixi.js";
import { CARD_WIDTH, CARD_HEIGHT, createCardBackGraphic } from "./CardView";

const STACK_COUNT = 3;
const STACK_OFFSET = 2;

/** 우측 하단에 놓이는 뒷면 카드 더미 — 남은 드로우파일 장수를 같이 보여준다. */
export class DeckView {
  readonly container: Container;
  private readonly countText: Text;

  constructor() {
    this.container = new Container();

    for (let i = STACK_COUNT - 1; i >= 0; i--) {
      const back = createCardBackGraphic();
      back.x = i * STACK_OFFSET;
      back.y = -i * STACK_OFFSET;
      this.container.addChild(back);
    }

    this.countText = new Text({
      text: "",
      style: { fill: 0xffffff, fontSize: 18, fontWeight: "800", stroke: { color: 0x000000, width: 3 } },
    });
    this.countText.anchor.set(0.5);
    this.countText.x = CARD_WIDTH / 2;
    this.countText.y = CARD_HEIGHT / 2;
    this.container.addChild(this.countText);
  }

  setCount(n: number): void {
    this.countText.text = String(n);
  }

  /** CardView와 같은 좌표계(카드 중심 기준)로 딜이 시작되는 지점. */
  get dealOrigin(): { x: number; y: number } {
    return { x: this.container.x + CARD_WIDTH / 2, y: this.container.y + CARD_HEIGHT / 2 };
  }
}
