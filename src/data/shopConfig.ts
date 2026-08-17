import type { JokerRarity } from "../types/joker";

/**
 * 상점 관련 상수. handRules.ts/stageConfig.ts와 마찬가지로 사용자 검수 전까지는
 * 가안이다 — 실제 플레이 결과를 보고 가격/보상 곡선을 조정할 수 있다.
 */

/** 화폐 단위. 표시 문구에서 항상 숫자 뒤에 붙인다(예: "12냥"). */
export const CURRENCY_UNIT = "냥";

/** 한 번에 제공되는 조커 판매 칸 수. */
export const SHOP_OFFER_COUNT = 2;

/** 조커 인벤토리 최대 보유 장수(기본값) — 다 차면 팔거나 판매해서 자리를 비워야 더 살 수 있다. */
export const JOKER_INVENTORY_MAX = 5;

/** 첫 리롤 비용. 리롤할 때마다 REROLL_COST_INCREMENT씩 증가한다(1냥, 2냥, 3냥...). */
export const REROLL_BASE_COST = 1;
export const REROLL_COST_INCREMENT = 1;

/** 조커 희귀도별 구매가(냥). */
export const JOKER_PRICE_BY_RARITY: Record<JokerRarity, number> = {
  common: 4,
  uncommon: 6,
  rare: 8,
};

/** 상점에 조커가 뽑힐 확률 가중치 — 발라트로의 실제 희귀도 분포(common 70%/uncommon 25%/rare 5%)를 따른다. */
export const RARITY_WEIGHT: Record<JokerRarity, number> = {
  common: 70,
  uncommon: 25,
  rare: 5,
};

/** 한 번에 제공되는 원소 카드(족보 레벨업용 소비 아이템) 판매 칸 수. */
export const ELEMENT_OFFER_COUNT = 1;

/** 원소 카드 구매가(냥) — 16종 전부 동일가(희귀도 개념 없음). */
export const ELEMENT_CARD_PRICE = 5;

/** 원소 카드 인벤토리 최대 보유 장수 — 다 차면 사용하기 전까지 더 살 수 없다. */
export const ELEMENT_INVENTORY_MAX = 2;

/** 보유 조커·원소 카드를 팔 때 받는 비율 — 구매가의 80%(내림). 가안. */
export const SELL_PRICE_RATE = 0.8;
