import { Container, Text } from "pixi.js";
import { createButton } from "./Button";

const BUTTON_WIDTH = 200;
const BUTTON_HEIGHT = 52;

/** 게임 첫 진입 화면 — 화면 중앙에 Play/Setting 버튼이 수직으로 나열된다. */
export class IdleView {
  readonly container: Container;

  constructor(onPlay: () => void, onSetting: () => void) {
    this.container = new Container();

    const title = new Text({
      text: "화투 로그라이크",
      style: { fill: 0xffd166, fontSize: 30, fontWeight: "800" },
    });
    title.anchor.set(0.5);
    title.y = -90;
    this.container.addChild(title);

    const playButton = createButton("Play", 0xffd166, 0x2a1e08, onPlay, BUTTON_WIDTH, BUTTON_HEIGHT, 20);
    playButton.pivot.set(BUTTON_WIDTH / 2, BUTTON_HEIGHT / 2);
    playButton.y = -10;
    this.container.addChild(playButton);

    const settingButton = createButton("Setting", 0x3a3560, 0xffffff, onSetting, BUTTON_WIDTH, BUTTON_HEIGHT, 20);
    settingButton.pivot.set(BUTTON_WIDTH / 2, BUTTON_HEIGHT / 2);
    settingButton.y = 60;
    this.container.addChild(settingButton);
  }

  reposition(x: number, y: number): void {
    this.container.x = x;
    this.container.y = y;
  }
}
