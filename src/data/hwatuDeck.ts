import type { CardCategory, HwatuCardIdentity } from "../types/card";
import { cardImageUrlBySlot, cardPieceValue } from "./hwatuCardArt";

/**
 * 전통 화투 48장의 월별 범주 구성. 8월(광/열/피/피, 띠 없음)과 11월(광/피/피/피,
 * 띠·열 없음)은 다른 달과 카드 수가 다르게 배정되는 것이 전통 구조다.
 * 쌍피 여부는 이미지 파일명(hwatuCardArt.ts)에서 파생시켜 pieceValue로 담는다.
 */
const MONTH_CATEGORIES: Record<number, CardCategory[]> = {
  1: ["gwang", "tti", "pi", "pi"],
  2: ["yeol", "tti", "pi", "pi"],
  3: ["gwang", "tti", "pi", "pi"],
  4: ["yeol", "tti", "pi", "pi"],
  5: ["yeol", "tti", "pi", "pi"],
  6: ["yeol", "tti", "pi", "pi"],
  7: ["yeol", "tti", "pi", "pi"],
  8: ["gwang", "yeol", "pi", "pi"],
  9: ["yeol", "tti", "pi", "pi"],
  10: ["yeol", "tti", "pi", "pi"],
  11: ["gwang", "pi", "pi", "pi"],
  12: ["gwang", "yeol", "tti", "pi"],
};

function buildDeck(): HwatuCardIdentity[] {
  const deck: HwatuCardIdentity[] = [];
  for (const [monthStr, categories] of Object.entries(MONTH_CATEGORIES)) {
    const month = Number(monthStr);
    categories.forEach((category, i) => {
      deck.push({
        id: `${month}-${category}-${i}`,
        month,
        category,
        imagePath: cardImageUrlBySlot(month, i),
        pieceValue: cardPieceValue(month, i),
      });
    });
  }
  return deck;
}

/** 전통 구조를 그대로 따른 48장 전체 목록. */
export const HWATU_DECK: HwatuCardIdentity[] = buildDeck();

/** HWATU_DECK을 매번 새로 섞어서 반환한다 (원본은 건드리지 않음). */
export function shuffledDeck(): HwatuCardIdentity[] {
  const deck = [...HWATU_DECK];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
