/**
 * 발라트로의 "행성 카드"에 대응하는 소비 아이템 — 상점에서 구매하면 인벤토리에
 * 쌓이고, 손패 화면에서 수동으로 "사용"해야 대상 족보(ruleId)가 영구적으로
 * 레벨업된다(handRules.ts의 ruleStatsAt 참고). 사용하면 사라진다.
 */
export interface ElementCardDefinition {
  id: string;
  name: string;
  description: string;
  /** 이 카드를 사용하면 레벨업되는 족보 ruleId 목록 — 지금은 전부 1개씩이지만,
   * 나중에 한 카드가 여러 족보를 동시에 올리는 구성도 가능하도록 배열로 둔다. */
  ruleIds: string[];
  /** ruleIds 각각에 더해지는 레벨 수. 보통 1. */
  levelAmount: number;
}

/** 런 중 실제로 보유한 원소 카드 1장(인벤토리). */
export interface ElementCardInstance {
  instanceId: string;
  cardId: string;
}
