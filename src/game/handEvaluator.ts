import type { CardData, CardCategory } from "../types/card";
import * as rules from "../data/handRules";

export interface HandMatch {
  ruleId: string;
  /** 연출에 표시할 족보 이름 */
  label: string;
  cardIds: string[];
  /** 족보 고유의 즉시반영 base(카드수와 무관, 발라트로의 손패 유형 base와 동일). */
  baseScore: number;
  multBonus: number;
}

export interface HandEvaluation {
  /** 항상 0개(선택 카드 없음) 또는 1개 — 여러 족보 조건이 동시에 걸려도 최종
   * 점수가 가장 높은 족보 하나만 채점된다(evaluateHand 참고). */
  matches: HandMatch[];
  totalBase: number;
  /** 1 + 채점된 족보의 multBonus */
  totalMult: number;
  totalScore: number;
}

function byCategory(cards: CardData[], category: CardData["category"]): CardData[] {
  return cards.filter((c) => c.category === category);
}

function pieceCount(cards: CardData[]): number {
  return cards.reduce((sum, c) => sum + (c.pieceValue ?? 1), 0);
}

/** months에 해당하는 카드가 selected 안에 전부 있으면 그 카드들을, 하나라도 없으면 null을 반환한다. */
function monthSetMatch(selected: CardData[], months: readonly number[]): CardData[] | null {
  const byMonth = new Map(selected.map((c) => [c.month, c]));
  const matched: CardData[] = [];
  for (const month of months) {
    const card = byMonth.get(month);
    if (!card) return null;
    matched.push(card);
  }
  return matched;
}

/** ScoreResolver의 리빌 연출이 실제로 도달하는 base×mult — 족보 후보 비교와
 * computeRevealScore 양쪽에서 공유하는 단일 공식. */
function revealScoreOf(baseScore: number, multBonus: number, cardCount: number): number {
  return (baseScore + cardCount * rules.BASE_SCORE_PER_CARD) * (1 + multBonus);
}

export interface HandEvaluationOptions {
  /** 보스 스테이지 디버프(stageConfig.ts의 getStageBoss 참고)로 무효화된 카테고리 —
   * 그 카테고리 카드는 아예 없는 셈 치고 모든 후보 계산에서 제외한다. 그 결과
   * match.cardIds에도 안 들어가므로, ScoreResolver에서는 이미 "미매치 카드" 처리
   * 경로(createUnmatchedTimeline)를 그대로 타서 가라앉는 연출로 처리된다. */
  disabledCategory?: CardCategory | null;
  /** ruleId별 현재 레벨(원소 카드로 레벨업된 값, RunState.ruleLevels 참고). 없는
   * ruleId는 레벨 1(기본값)로 취급한다. */
  levels?: Record<string, number>;
}

/**
 * 순수 함수 — Pixi/GSAP에 의존하지 않는다. 선택된 카드 조합으로 성립 가능한
 * 모든 족보 후보를 모은 뒤, 최종 리빌 점수(revealScoreOf)가 가장 높은 후보
 * 하나만 채택한다. 카드가 여러 족보 조건에 동시에 걸쳐 있어도(예: 초단이면서
 * 띠 3장이기도 함) 중복 가산하지 않고 더 강한 족보 하나로만 정산된다.
 */
export function evaluateHand(selected: CardData[], options: HandEvaluationOptions = {}): HandEvaluation {
  const { disabledCategory, levels } = options;
  const usable = disabledCategory ? selected.filter((c) => c.category !== disabledCategory) : selected;
  const levelOf = (ruleId: string) => levels?.[ruleId] ?? 1;
  const statAt = (ruleId: string) => rules.ruleStatsAt(ruleId, levelOf(ruleId));
  const candidates: HandMatch[] = [];

  const gwang = byCategory(usable, "gwang");
  if (gwang.length >= 5) {
    const s = statAt("gwang5");
    candidates.push({ ruleId: "gwang5", label: "광 5장", cardIds: gwang.map((c) => c.id), baseScore: s.base, multBonus: s.mult });
  } else if (gwang.length === 4) {
    const s = statAt("gwang4");
    candidates.push({ ruleId: "gwang4", label: "광 4장", cardIds: gwang.map((c) => c.id), baseScore: s.base, multBonus: s.mult });
  } else if (gwang.length === 3) {
    const s = statAt("gwang3");
    candidates.push({ ruleId: "gwang3", label: "광 3장", cardIds: gwang.map((c) => c.id), baseScore: s.base, multBonus: s.mult });
  }

  const yeol = byCategory(usable, "yeol");
  const godori = monthSetMatch(yeol, rules.GODORI_MONTHS);
  if (godori) {
    const s = statAt("godori");
    candidates.push({ ruleId: "godori", label: "고도리", cardIds: godori.map((c) => c.id), baseScore: s.base, multBonus: s.mult });
  }

  const tti = byCategory(usable, "tti");
  const danSets: Array<[string, string, readonly number[]]> = [
    ["hongdan", "홍단", rules.HONGDAN_MONTHS],
    ["cheongdan", "청단", rules.CHEONGDAN_MONTHS],
    ["chodan", "초단", rules.CHODAN_MONTHS],
  ];
  for (const [ruleId, label, months] of danSets) {
    const matched = monthSetMatch(tti, months);
    if (matched) {
      const s = statAt(ruleId);
      candidates.push({ ruleId, label, cardIds: matched.map((c) => c.id), baseScore: s.base, multBonus: s.mult });
    }
  }

  if (yeol.length >= rules.YEOL_GROUP_MIN) {
    // 열끗을 정확히 5장(전체) 냈을 때만 얹는 추가 배수 보너스 — 레벨과 무관한 고정값.
    const fullBonus = yeol.length === 5 ? rules.YEOL_FULL_BONUS_MULT : 0;
    const s = statAt("yeol-group");
    candidates.push({
      ruleId: "yeol-group",
      label: `열끗 ${yeol.length}장`,
      cardIds: yeol.map((c) => c.id),
      baseScore: s.base,
      multBonus: s.mult + fullBonus,
    });
  }

  if (tti.length >= rules.TTI_GROUP_MIN) {
    const s = statAt("tti-group");
    candidates.push({
      ruleId: "tti-group",
      label: `띠 ${tti.length}장`,
      cardIds: tti.map((c) => c.id),
      baseScore: s.base,
      multBonus: s.mult,
    });
  }

  const pi = byCategory(usable, "pi");
  const piCount = pieceCount(pi);
  if (piCount >= rules.PI_GROUP_MIN) {
    const s = statAt("pi-group");
    candidates.push({
      ruleId: "pi-group",
      label: `피 ${piCount}장`,
      cardIds: pi.map((c) => c.id),
      baseScore: s.base,
      multBonus: s.mult,
    });
  }

  // 같은 월 그룹 — 쌍월(2장)/폭탄(3장)/총통(4장 전부). 카테고리는 무관하다.
  const byMonth = new Map<number, CardData[]>();
  usable.forEach((c) => {
    const list = byMonth.get(c.month) ?? [];
    list.push(c);
    byMonth.set(c.month, list);
  });
  for (const monthCards of byMonth.values()) {
    if (monthCards.length >= 4) {
      const s = statAt("chongtong");
      candidates.push({ ruleId: "chongtong", label: "총통", cardIds: monthCards.map((c) => c.id), baseScore: s.base, multBonus: s.mult });
    } else if (monthCards.length === 3) {
      const s = statAt("bomb");
      candidates.push({ ruleId: "bomb", label: "폭탄", cardIds: monthCards.map((c) => c.id), baseScore: s.base, multBonus: s.mult });
    } else if (monthCards.length === 2) {
      const s = statAt("ssangwol");
      candidates.push({ ruleId: "ssangwol", label: "쌍월", cardIds: monthCards.map((c) => c.id), baseScore: s.base, multBonus: s.mult });
    }
  }

  // 풀하우스 — 선택 5장 전부가 (띠3+광2) 또는 (광3+띠2)로 구성될 때만.
  if (usable.length === 5 && ((tti.length === 3 && gwang.length === 2) || (gwang.length === 3 && tti.length === 2))) {
    const s = statAt("fullhouse");
    candidates.push({ ruleId: "fullhouse", label: "풀하우스", cardIds: usable.map((c) => c.id), baseScore: s.base, multBonus: s.mult });
  }

  // 열차 — 선택 5장의 월이 전부 다르고, 연속된 5개 월(예: 3~7월)을 이룰 때만.
  if (usable.length === 5) {
    const months = usable.map((c) => c.month).sort((a, b) => a - b);
    const allDistinct = new Set(months).size === 5;
    if (allDistinct && months[4] - months[0] === 4) {
      const s = statAt("yeolcha");
      candidates.push({ ruleId: "yeolcha", label: "열차", cardIds: usable.map((c) => c.id), baseScore: s.base, multBonus: s.mult });
    }
  }

  // 후보 중 최종 리빌 점수가 가장 높은 하나만 채택.
  let best: HandMatch | null = null;
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    const score = revealScoreOf(candidate.baseScore, candidate.multBonus, candidate.cardIds.length);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  const matches: HandMatch[] = [];
  if (best) {
    matches.push(best);
  } else if (usable.length > 0) {
    // 하이카드 폴백 — 위 어떤 족보에도 해당하지 않을 때, 선택한 카드 중 월이
    // 가장 높은 카드 1장만 판정 대상이 된다(발라트로의 High Card와 동일한 위치).
    // usable 기준이라, 선택한 카드가 전부 무효화된 카테고리면 이 폴백도 없이 0점 처리된다.
    const highest = usable.reduce((highestSoFar, c) => (c.month > highestSoFar.month ? c : highestSoFar), usable[0]);
    const s = statAt("high-card");
    matches.push({ ruleId: "high-card", label: "하이카드", cardIds: [highest.id], baseScore: s.base, multBonus: s.mult });
  }

  const totalBase = matches.reduce((sum, m) => sum + m.baseScore, 0);
  const totalMult = 1 + matches.reduce((sum, m) => sum + m.multBonus, 0);
  return { matches, totalBase, totalMult, totalScore: totalBase * totalMult };
}

/**
 * ScoreResolver의 리빌 연출이 실제로 도달하는 최종 base×mult — 채택된 족보의
 * 즉시반영 base에, 그 족보에 속한 카드가 한 장씩 리빌될 때마다 쌓이는
 * 카드당 가산분(BASE_SCORE_PER_CARD)을 한 번 더 더한다(ScoreResolver.ts의
 * applyBaseMultStep 참고). 프리뷰 텍스트와 실제 점수 차감이 항상 연출과
 * 일치하도록 이 함수 하나로 계산을 통일한다.
 */
export function computeRevealScore(evaluation: HandEvaluation): { base: number; mult: number; score: number } {
  const base = evaluation.matches.reduce((sum, m) => sum + m.baseScore + m.cardIds.length * rules.BASE_SCORE_PER_CARD, 0);
  const mult = evaluation.totalMult;
  return { base, mult, score: base * mult };
}
