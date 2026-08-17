import type { CardCategory } from "./card";

export type StageDebuffType = "disable_category";

export interface StageDebuff {
  type: StageDebuffType;
  /** disable_category 전용 — 이 카테고리 카드는 이번 스테이지 동안 판정(evaluateHand)에서 제외된다. */
  category?: CardCategory;
}

/**
 * "임시 enemy" — 실제 적 구조(초상화형 vs HP형)는 CLAUDE.md의 미결 결정대로
 * Phase 5에서 정한다. 지금은 이름·설명 텍스트와 디버프 목록만 가진 자리표시자다.
 */
export interface BossStageDefinition {
  name: string;
  description: string;
  debuffs: StageDebuff[];
}

export interface StageDefinition {
  target: number;
  moneyReward: number;
  boss?: BossStageDefinition;
}
