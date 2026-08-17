import type { JokerDefinition } from "../types/joker";
import type { ElementCardDefinition } from "../types/elementCard";
import { RARITY_WEIGHT, JOKER_PRICE_BY_RARITY, ELEMENT_CARD_PRICE, SELL_PRICE_RATE } from "../data/shopConfig";
import { allJokerDefinitions } from "./jokerEngine";
import { allElementCardDefinitions } from "./elementCardEngine";

function weightedPick(pool: JokerDefinition[]): JokerDefinition {
  const totalWeight = pool.reduce((sum, j) => sum + RARITY_WEIGHT[j.rarity], 0);
  let roll = Math.random() * totalWeight;
  for (const joker of pool) {
    roll -= RARITY_WEIGHT[joker.rarity];
    if (roll <= 0) return joker;
  }
  return pool[pool.length - 1];
}

/** 조커 정의 하나의 구매가(냥) — 희귀도로 결정된다. */
export function jokerPrice(joker: JokerDefinition): number {
  return JOKER_PRICE_BY_RARITY[joker.rarity];
}

/** 보유 중인 조커·원소 카드를 팔 때 실제로 받는 냥 — 구매가의 SELL_PRICE_RATE(내림). */
export function sellPriceFor(purchasePrice: number): number {
  return Math.floor(purchasePrice * SELL_PRICE_RATE);
}

/**
 * 상점 진열대에 올릴 조커 count장을 희귀도 가중치로 무작위 선택한다. 같은
 * 상점 방문 안에서는 같은 조커가 중복으로 뽑히지 않는다(재고에서 제외하며 뽑음).
 */
export function rollShopOffers(count: number): JokerDefinition[] {
  const pool = [...allJokerDefinitions()];
  const offers: JokerDefinition[] = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const picked = weightedPick(pool);
    offers.push(picked);
    pool.splice(pool.indexOf(picked), 1);
  }
  return offers;
}

/** 원소 카드 하나의 구매가(냥) — 16종 전부 동일가라 희귀도 구분이 없다. */
export function elementCardPrice(): number {
  return ELEMENT_CARD_PRICE;
}

/** 상점 진열대에 올릴 원소 카드 count장을 균등 확률로 무작위 선택한다(중복 없이). */
export function rollElementOffers(count: number): ElementCardDefinition[] {
  const pool = [...allElementCardDefinitions()];
  const offers: ElementCardDefinition[] = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const index = Math.floor(Math.random() * pool.length);
    offers.push(pool[index]);
    pool.splice(index, 1);
  }
  return offers;
}
