import type { CardCategory } from "../types/card";

// assets/cards/*.svg를 빌드 시점에 URL로 변환한다. eager이므로 런타임에
// 별도 fetch 왕복 없이 바로 모듈 그래프에 포함된다.
const svgModules = import.meta.glob("../../assets/cards/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

function urlForFile(filename: string): string {
  const entry = Object.entries(svgModules).find(([path]) => path.endsWith(`/${filename}`));
  if (!entry) throw new Error(`카드 이미지 파일을 찾을 수 없음: ${filename}`);
  return entry[1];
}

// 월(1~12)별 4칸의 실제 카드 이미지 파일명. hwatuDeck.ts의 월별 범주 배열과
// 같은 순서(0~3)이며, assets/card.svg에서 py/prune_cards.py + py/name_cards.py로
// 분리한 결과물이다.
const MONTH_CARD_FILES: Record<number, readonly [string, string, string, string]> = {
  1: ["01_gwang.svg", "01_tti_hongdan.svg", "01_pi_1.svg", "01_pi_2.svg"],
  2: ["02_yeol_sae.svg", "02_tti_hongdan.svg", "02_pi_1.svg", "02_pi_2.svg"],
  3: ["03_gwang.svg", "03_tti_hongdan.svg", "03_pi_1.svg", "03_pi_2.svg"],
  4: ["04_yeol_sae.svg", "04_tti_chodan.svg", "04_pi_1.svg", "04_pi_2.svg"],
  5: ["05_yeol.svg", "05_tti_chodan.svg", "05_pi_1.svg", "05_pi_2.svg"],
  6: ["06_yeol.svg", "06_tti_cheongdan.svg", "06_pi_1.svg", "06_pi_2.svg"],
  7: ["07_yeol.svg", "07_tti_chodan.svg", "07_pi_1.svg", "07_pi_2.svg"],
  8: ["08_gwang.svg", "08_yeol_sae.svg", "08_pi_1.svg", "08_pi_2.svg"],
  9: ["09_yeol.svg", "09_tti_cheongdan.svg", "09_pi_1.svg", "09_pi_2.svg"],
  10: ["10_yeol.svg", "10_tti_cheongdan.svg", "10_pi_1.svg", "10_pi_2.svg"],
  11: ["11_gwang.svg", "11_pi_ssang.svg", "11_pi_1.svg", "11_pi_2.svg"],
  12: ["12_gwang.svg", "12_yeol.svg", "12_tti.svg", "12_pi_ssang.svg"],
};

/** 월 + 칸 인덱스(0~3, hwatuDeck의 월별 범주 배열 순서)로 정확한 카드 이미지를 찾는다. */
export function cardImageUrlBySlot(month: number, slotIndex: number): string {
  const files = MONTH_CARD_FILES[month];
  const filename = files?.[slotIndex];
  if (!filename) throw new Error(`카드 이미지 슬롯을 찾을 수 없음: ${month}월 ${slotIndex}번`);
  return urlForFile(filename);
}

/**
 * 월 + 범주만으로 이미지를 찾는다. 같은 월에 동일 범주가 여러 칸 있으면
 * (예: 피 2장) 첫 번째 칸을 기본값으로 쓴다. 정확한 칸을 아는 경우
 * cardImageUrlBySlot을 우선 사용한다.
 */
export function cardImageUrlByCategory(month: number, category: CardCategory): string {
  const files = MONTH_CARD_FILES[month];
  if (!files) throw new Error(`알 수 없는 월: ${month}`);
  const monthPrefix = `${String(month).padStart(2, "0")}_`;
  const index = files.findIndex((filename) => filename.slice(monthPrefix.length).startsWith(category));
  const filename = files[index === -1 ? 0 : index];
  return urlForFile(filename);
}

/** 피 무리 판정용 — 해당 칸이 쌍피(파일명에 "ssang")면 2, 아니면 1을 반환한다. */
export function cardPieceValue(month: number, slotIndex: number): number {
  const filename = MONTH_CARD_FILES[month]?.[slotIndex];
  return filename?.includes("ssang") ? 2 : 1;
}
