import type { CardCategory } from "./card";

export type JokerRarity = "common" | "uncommon" | "rare";

/**
 * on_hand_scored: 손이 제출되어 즉시반영(lump)되는 순간 1회.
 * on_card_scored: 판정된 카드 한 장이 리빌될 때마다(재발동되면 여러 번).
 * on_stage_start: 스테이지가 새로 시작될 때 1회, 조건 없이 항상 발동(RunState.startStage
 * 에서 직접 처리 — planReveal/ScoreResolver의 리빌 연출을 타지 않는다). add_hand_count/
 * add_discard_count/add_money 전용이며 condition은 무시된다.
 */
export type JokerTrigger = "on_hand_scored" | "on_card_scored" | "on_stage_start";

export type JokerAction =
  | "add_base"
  | "add_mult"
  | "mult_mult"
  | "add_trigger"
  /** 냥 획득. on_hand_scored/on_card_scored(발동 시 즉시)와 on_stage_start(스테이지 시작 시) 모두 가능. */
  | "add_money"
  /** on_stage_start 전용 — 이번 스테이지의 제출 가능 횟수를 늘린다. */
  | "add_hand_count"
  /** on_stage_start 전용 — 이번 스테이지의 버리기 가능 횟수를 늘린다(음수면 줄인다). */
  | "add_discard_count";

export interface JokerCondition {
  /** 카드 범주가 이 중 하나여야 한다 (on_card_scored 전용). */
  category?: CardCategory[];
  /** 카드 월이 이 중 하나여야 한다 (on_card_scored 전용). */
  months?: number[];
  /** 채점된 족보의 ruleId가 이 중 하나여야 한다 (handEvaluator.ts 참고). */
  ruleIds?: string[];
  /** 이 손에서 판정되는 카드 중 첫/마지막 카드인지 (on_card_scored 전용). */
  cardPosition?: "first" | "last";
}

export interface JokerScoreEffect {
  trigger: JokerTrigger;
  condition?: JokerCondition;
  action: JokerAction;
  value: number;
  /** on_hand_scored 전용 — 이 조커가 발동할 때마다 이 확률(0~1)로 파괴되어 사라진다
   * (발라트로의 그로 미셸/캐번디시 계열 "자기 파괴형" 강력 조커에 대응). */
  destroyChance?: number;
}

/** 인접한 조커의 효과를 그대로 대신 발동한다. 복제 대상이 또 다른 copy_adjacent면 무시한다
 * (발라트로의 청사진/브레인스토밍도 서로를 복제하지 않는 것과 동일). */
export interface JokerCopyEffect {
  trigger: "copy_adjacent";
  direction: "left" | "right";
}

export type JokerEffect = JokerScoreEffect | JokerCopyEffect;

export interface JokerDefinition {
  id: string;
  name: string;
  description: string;
  rarity: JokerRarity;
  effect: JokerEffect;
}

/** 런 중 실제로 보유한 조커 1장. 같은 jokerId를 여러 인스턴스로 가질 수 있다(클론 가능). */
export interface JokerInstance {
  instanceId: string;
  jokerId: string;
}
