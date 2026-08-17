import type { Application, Container, FederatedPointerEvent } from "pixi.js";
import gsap from "gsap";

export interface DragReorderItem {
  container: Container;
}

export interface DragReorderRowOptions<T extends DragReorderItem> {
  app: Application;
  /** 현재 순서 배열을 반환한다 — 호출부가 배열을 통째로 재할당(filter 등)할 수
   * 있으므로 고정 참조 대신 getter로 받아 항상 최신 배열을 splice로 재정렬한다. */
  getItems: () => T[];
  /** items.length 기준 슬롯 좌표. 드래그 중 매 프레임 다시 호출된다. */
  getSlotPositions: () => { x: number; y: number }[];
  /** 자리를 양보하는 카드가 새 슬롯으로 미끄러지는 트윈 시간(초). */
  moveDuration: number;
  /** 이 값(px, stage 기준) 이하로 움직이면 드래그가 아니라 클릭으로 본다. */
  clickThreshold?: number;
  /** 드래그 중인 카드를 살짝 들어올리는 높이(px) — "집어든" 느낌. */
  liftY?: number;
  /** item마다 슬롯 y에서 추가로 빼야 하는 오프셋(px) — 예: 선택된 손패 카드는
   * 기본 슬롯보다 SELECT_LIFT만큼 더 위에 있어야 한다. 재정렬 중 자리를
   * 비켜주거나 드롭할 때 이 값을 반영하지 않으면 선택 상태가 풀려 보인다. */
  getItemLift?: (item: T) => number;
  /** 드래그로 순서가 바뀌었을 때(놓는 순간 1회) 호출 — items의 새 스냅샷을 넘긴다. */
  onReorder: (items: T[]) => void;
  /** 드래그 없이 짧게 눌렀다 뗀 경우(클릭) 호출. */
  onClick?: (item: T) => void;
  /** true를 반환하면 드래그 시작을 막는다(연출 진행 중 등). */
  isDisabled?: () => boolean;
}

/**
 * 가로로 나열된 카드 묶음(손패, 조커 등)의 드래그 앤 드롭 순서 교체를 담당하는
 * 범용 컨트롤러. attach(item)으로 각 카드에 붙이면, 드래그 중인 카드의 x가
 * 이웃 슬롯 중심을 지나칠 때마다 items 배열 자체의 순서를 바꾸고 나머지
 * 카드들을 새 자리로 애니메이션시킨다. 포인터 이동/해제는 카드 밖으로 나가도
 * 놓치지 않도록 DOM 레벨(window) 이벤트로 추적한다.
 */
export class DragReorderRow<T extends DragReorderItem> {
  private dragging: T | null = null;
  private pointerStartClientX = 0;
  private dragStartX = 0;
  private dragStartY = 0;
  private moved = false;
  private readonly onMoveBound = (e: PointerEvent) => this.onPointerMove(e);
  private readonly onUpBound = () => this.onPointerUp();

  constructor(private readonly opts: DragReorderRowOptions<T>) {}

  /** item.container에 드래그 시작 핸들러를 연결한다 — 카드를 새로 만들 때마다 호출. */
  attach(item: T): void {
    item.container.eventMode = "static";
    item.container.cursor = "pointer";
    item.container.on("pointerdown", (e: FederatedPointerEvent) => this.onPointerDown(item, e));
  }

  /** 진행 중인 드래그를 즉시 정리한다(씬 전환 등 외부 사정으로 중단할 때). */
  cancel(): void {
    if (!this.dragging) return;
    window.removeEventListener("pointermove", this.onMoveBound);
    window.removeEventListener("pointerup", this.onUpBound);
    this.dragging = null;
  }

  private onPointerDown(item: T, e: FederatedPointerEvent): void {
    if (this.opts.isDisabled?.()) return;
    if (this.dragging) return;

    this.dragging = item;
    this.moved = false;
    this.pointerStartClientX = e.clientX;
    this.dragStartX = item.container.x;
    this.dragStartY = item.container.y;

    gsap.killTweensOf(item.container);
    // 드래그 중인 카드가 다른 카드 위로 보이도록 부모의 마지막 자식으로 옮긴다.
    item.container.parent?.addChild(item.container);

    window.addEventListener("pointermove", this.onMoveBound);
    window.addEventListener("pointerup", this.onUpBound);
  }

  /** DOM(클라이언트) 좌표 이동량을 Pixi stage 좌표 이동량으로 환산한다(캔버스 CSS 스케일 보정). */
  private clientDxToStageDx(clientDx: number): number {
    const rect = this.opts.app.canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? this.opts.app.screen.width / rect.width : 1;
    return clientDx * scaleX;
  }

  private onPointerMove(e: PointerEvent): void {
    const dragging = this.dragging;
    if (!dragging) return;

    const dx = this.clientDxToStageDx(e.clientX - this.pointerStartClientX);
    if (Math.abs(dx) > (this.opts.clickThreshold ?? 6)) this.moved = true;

    dragging.container.x = this.dragStartX + dx;
    if (this.moved && this.opts.liftY) {
      dragging.container.y = this.dragStartY - this.opts.liftY;
    }

    const items = this.opts.getItems();
    const currentIndex = items.indexOf(dragging);
    if (currentIndex === -1) return;

    const slots = this.opts.getSlotPositions();
    const draggedX = dragging.container.x;
    let targetIndex = currentIndex;
    let bestDist = Math.abs(draggedX - slots[currentIndex].x);
    for (let i = 0; i < slots.length; i++) {
      if (i === currentIndex) continue;
      const dist = Math.abs(draggedX - slots[i].x);
      if (dist < bestDist) {
        bestDist = dist;
        targetIndex = i;
      }
    }

    if (targetIndex !== currentIndex) {
      items.splice(currentIndex, 1);
      items.splice(targetIndex, 0, dragging);
      items.forEach((it, i) => {
        if (it === dragging) return;
        const y = slots[i].y - (this.opts.getItemLift?.(it) ?? 0);
        gsap.to(it.container, { x: slots[i].x, y, duration: this.opts.moveDuration, ease: "power2.out" });
      });
    }
  }

  private onPointerUp(): void {
    window.removeEventListener("pointermove", this.onMoveBound);
    window.removeEventListener("pointerup", this.onUpBound);

    const item = this.dragging;
    this.dragging = null;
    if (!item) return;

    if (this.moved) {
      // 실제 드래그였을 때만 슬롯 위치(x·y 전부)로 스냅한다.
      const slots = this.opts.getSlotPositions();
      const currentItems = this.opts.getItems();
      const index = currentItems.indexOf(item);
      if (index !== -1) {
        const y = slots[index].y - (this.opts.getItemLift?.(item) ?? 0);
        gsap.to(item.container, { x: slots[index].x, y, duration: this.opts.moveDuration, ease: "back.out(1.4)" });
      }
      this.opts.onReorder([...currentItems]);
    } else {
      // 클릭 — y는 절대 건드리지 않는다. 눌렀다 뗄 때까지의 미세한 흔들림(x)만
      // 되돌리고, 나머지(선택 시 위로 뜨는 것 등)는 onClick이 전담한다. 여기서
      // y까지 슬롯으로 스냅해버리면 onClick의 선택-lift 트윈과 같은 프레임에
      // 충돌해 "떴다가 바로 내려가는" 버그가 난다.
      item.container.x = this.dragStartX;
      this.opts.onClick?.(item);
    }
  }
}
