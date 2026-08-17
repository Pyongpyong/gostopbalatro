import { Container, Ticker } from "pixi.js";
import { juiceConfig } from "../config/juice";

const MAX_OFFSET_PX = 18;

// "trauma" 기반 화면 흔들림. trauma^2로 감쇠시켜 초반은 격하게, 후반은 빠르게 잦아든다.
export class ShakeController {
  private trauma = 0;
  private readonly baseX: number;
  private readonly baseY: number;

  constructor(private readonly target: Container) {
    this.baseX = target.x;
    this.baseY = target.y;
    Ticker.shared.add(this.update);
  }

  /** amount(0~1 권장)만큼 트라우마를 누적한다. 획득 점수가 클수록 큰 값을 넘긴다. */
  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount * juiceConfig.shakeIntensityMultiplier);
  }

  private update = (ticker: Ticker): void => {
    if (this.trauma <= 0) {
      if (this.target.x !== this.baseX || this.target.y !== this.baseY) {
        this.target.x = this.baseX;
        this.target.y = this.baseY;
      }
      return;
    }

    const shake = this.trauma * this.trauma;
    this.target.x = this.baseX + (Math.random() * 2 - 1) * MAX_OFFSET_PX * shake;
    this.target.y = this.baseY + (Math.random() * 2 - 1) * MAX_OFFSET_PX * shake;

    this.trauma = Math.max(0, this.trauma - juiceConfig.shakeDecay * (ticker.deltaMS / 1000));
  };

  destroy(): void {
    Ticker.shared.remove(this.update);
  }
}
