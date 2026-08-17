import { Container, Graphics, Text } from "pixi.js";

/**
 * 게임 전역에서 쓰는 사각 버튼 하나 만드는 공용 헬퍼. eventMode를 여기서
 * 고정으로 "static"을 줘서, 호출부가 깜빡하고 안 켜서 클릭이 씹히는 실수를
 * 원천적으로 막는다(ShopView의 "다음 스테이지로" 버튼이 이 실수로 안 눌렸던
 * 적이 있다).
 */
export function createButton(
  text: string,
  bg: number,
  fg: number,
  onClick: () => void,
  width = 140,
  height = 44,
  fontSize = 16,
): Container {
  const container = new Container();
  container.eventMode = "static";
  container.cursor = "pointer";

  container.addChild(new Graphics().roundRect(0, 0, width, height, 10).fill(bg));

  const label = new Text({ text, style: { fill: fg, fontSize, fontWeight: "800" } });
  label.anchor.set(0.5);
  label.x = width / 2;
  label.y = height / 2;
  container.addChild(label);

  container.on("pointerdown", onClick);
  return container;
}
