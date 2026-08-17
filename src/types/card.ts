// 화투 카드의 최소 타입 정의. 48장 전체 데이터는 Phase 3에서 사용자가 검수한다.

export type CardCategory = "gwang" | "tti" | "yeol" | "pi";

export interface CardData {
  id: string;
  /** 화투의 월(1~12) */
  month: number;
  category: CardCategory;
  /** JuiceLab(Phase 1 연출 튜닝 샌드박스) 전용 임의 값. 실제 족보 판정(handEvaluator)은 쓰지 않는다. */
  scoreValue?: number;
  /** assets/cards/의 정확한 카드 이미지 경로. 없으면 month+category로 기본 이미지를 찾는다. */
  imagePath?: string;
  /** category가 pi일 때 피 무리 판정에서 이 카드가 몇 장으로 계산되는지 (쌍피=2, 기본 1). */
  pieceValue?: number;
}

/**
 * 48장 전체 구성(어느 월에 어떤 범주가 있는지)은 전통 화투의 고정 구조를 그대로 따른다.
 */
export interface HwatuCardIdentity {
  id: string;
  month: number;
  category: CardCategory;
  imagePath: string;
  pieceValue: number;
}
