import { Container, Graphics, Text } from "pixi.js";
import { createButton } from "./Button";

/**
 * 화면 전체를 어둡게 덮는 확인/취소 팝업. "나가기" 확인과 "설정 준비 중"
 * 안내(취소 버튼 숨김) 양쪽에 재사용한다 — 매번 show()에서 메시지와 콜백을
 * 새로 받으므로 인스턴스 하나면 충분하다.
 */
export class ConfirmDialog {
  readonly container: Container;
  private readonly dim: Graphics;
  private readonly panel: Container;
  private readonly messageText: Text;
  private readonly confirmButton: Container;
  private readonly cancelButton: Container;
  private onConfirm: (() => void) | null = null;
  private onCancel: (() => void) | null = null;

  constructor() {
    this.container = new Container();
    this.container.visible = false;

    this.dim = new Graphics();
    this.dim.eventMode = "static"; // 뒤 배경 클릭이 아래 화면으로 새어나가지 않게 막는다.
    this.container.addChild(this.dim);

    this.panel = new Container();
    this.panel.addChild(new Graphics().roundRect(-170, -90, 340, 180, 14).fill(0x1c1830).stroke({ width: 2, color: 0xffd166 }));

    this.messageText = new Text({
      text: "",
      style: { fill: 0xffffff, fontSize: 16, align: "center", wordWrap: true, wordWrapWidth: 300, lineHeight: 22 },
    });
    this.messageText.anchor.set(0.5);
    this.messageText.y = -30;
    this.panel.addChild(this.messageText);

    this.confirmButton = createButton("확인", 0xffd166, 0x2a1e08, () => this.onConfirm?.(), 140, 44);
    this.confirmButton.x = -150;
    this.confirmButton.y = 20;
    this.panel.addChild(this.confirmButton);

    this.cancelButton = createButton("취소", 0x3a3560, 0xffffff, () => this.onCancel?.(), 140, 44);
    this.cancelButton.x = 10;
    this.cancelButton.y = 20;
    this.panel.addChild(this.cancelButton);

    this.container.addChild(this.panel);
  }

  /** hideCancel이 true면 취소 버튼 없이 확인만 있는 단순 안내창이 된다(설정 더미 등). */
  show(message: string, onConfirm: () => void, onCancel: () => void, options?: { hideCancel?: boolean }): void {
    this.messageText.text = message;
    this.onConfirm = onConfirm;
    this.onCancel = onCancel;
    this.cancelButton.visible = !options?.hideCancel;
    // 취소 버튼이 없을 땐 확인 버튼을 가운데로.
    this.confirmButton.x = options?.hideCancel ? -70 : -150;
    this.container.visible = true;
  }

  hide(): void {
    this.container.visible = false;
  }

  /** 배경 딤을 화면 전체 크기로 다시 그린다 — reposition과 별개로 리사이즈마다 호출. */
  resize(width: number, height: number): void {
    this.dim.clear().rect(0, 0, width, height).fill({ color: 0x000000, alpha: 0.65 });
  }

  reposition(centerX: number, centerY: number): void {
    this.panel.x = centerX;
    this.panel.y = centerY;
  }
}
