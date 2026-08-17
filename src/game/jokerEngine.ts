import type { CardData } from "../types/card";
import type { HandEvaluation, HandMatch } from "./handEvaluator";
import type { JokerAction, JokerCondition, JokerDefinition, JokerInstance } from "../types/joker";
import { BASE_SCORE_PER_CARD } from "../data/handRules";
import jokerData from "../data/jokers.json";

const JOKER_DEFS: Record<string, JokerDefinition> = Object.fromEntries(
  (jokerData as JokerDefinition[]).map((j) => [j.id, j]),
);

export function getJokerDefinition(jokerId: string): JokerDefinition | undefined {
  return JOKER_DEFS[jokerId];
}

export function allJokerDefinitions(): JokerDefinition[] {
  return jokerData as JokerDefinition[];
}

interface HandScoredContext {
  trigger: "on_hand_scored";
  match: HandMatch;
}

interface CardScoredContext {
  trigger: "on_card_scored";
  card: CardData;
  match: HandMatch;
  isFirst: boolean;
  isLast: boolean;
}

type EffectContext = HandScoredContext | CardScoredContext;

function conditionMatches(condition: JokerCondition | undefined, ctx: EffectContext): boolean {
  if (!condition) return true;
  if (condition.ruleIds && !condition.ruleIds.includes(ctx.match.ruleId)) return false;

  if (ctx.trigger === "on_card_scored") {
    if (condition.category && !condition.category.includes(ctx.card.category)) return false;
    if (condition.months && !condition.months.includes(ctx.card.month)) return false;
    if (condition.cardPosition === "first" && !ctx.isFirst) return false;
    if (condition.cardPosition === "last" && !ctx.isLast) return false;
    return true;
  }

  // on_hand_scored에는 카드 단위 조건(category/months/cardPosition)을 걸 수 없다.
  return !condition.category && !condition.months && !condition.cardPosition;
}

/**
 * instances[index]가 최종적으로 발동시킬 "구체적인" 효과를 찾는다. copy_adjacent가
 * 아니면 자기 자신의 효과를 그대로 쓰고, copy_adjacent면 지정한 방향의 옆 조커
 * 효과를 대신 쓴다(단, 그 옆 조커도 copy_adjacent면 무시 — 서로를 복제하지 않는다).
 */
function resolveConcreteEffect(instances: JokerInstance[], index: number) {
  const def = getJokerDefinition(instances[index].jokerId);
  if (!def) return null;
  if (def.effect.trigger !== "copy_adjacent") return def.effect;

  const targetIndex = index + (def.effect.direction === "left" ? -1 : 1);
  const target = instances[targetIndex];
  if (!target) return null;
  const targetDef = getJokerDefinition(target.jokerId);
  if (!targetDef || targetDef.effect.trigger === "copy_adjacent") return null;
  return targetDef.effect;
}

/** 조커 한 장이 특정 순간에 실제로 발동시키는 효과 한 건 — ScoreResolver가 이
 * 목록을 조커 배열 순서(왼쪽부터) 그대로 하나씩 재생해서, "누가 언제 발동했는지"가
 * 화면에 그대로 드러나게 한다(집계된 합산값 하나로 뭉뚱그리지 않는다). */
export interface JokerContribution {
  instanceId: string;
  jokerId: string;
  action: JokerAction;
  value: number;
}

/** instances를 왼쪽부터 순서대로 훑으며, 이 트리거 컨텍스트에 실제로 발동하는
 * 조커들의 기여분을 조커 배치 순서 그대로 반환한다. */
function collectContributions(instances: JokerInstance[], ctx: EffectContext): JokerContribution[] {
  const contributions: JokerContribution[] = [];
  instances.forEach((instance, i) => {
    const effect = resolveConcreteEffect(instances, i);
    if (!effect || effect.trigger !== ctx.trigger) return;
    if (!conditionMatches(effect.condition, ctx)) return;
    contributions.push({ instanceId: instance.instanceId, jokerId: instance.jokerId, action: effect.action, value: effect.value });
  });
  return contributions;
}

/** 손이 제출되어 즉시반영(lump)되는 순간 발동하는 조커들 — 조커 배치 순서 그대로. */
export function collectHandScoredContributions(instances: JokerInstance[], match: HandMatch): JokerContribution[] {
  return collectContributions(instances, { trigger: "on_hand_scored", match });
}

/** 카드 한 장이 리빌될 때 발동하는 조커들(재발동 여부와 무관하게 "1회분") — 조커 배치 순서 그대로. */
export function collectCardScoredContributions(
  instances: JokerInstance[],
  card: CardData,
  match: HandMatch,
  isFirst: boolean,
  isLast: boolean,
): JokerContribution[] {
  return collectContributions(instances, { trigger: "on_card_scored", card, match, isFirst, isLast });
}

export interface EffectDelta {
  addBase: number;
  addMult: number;
  /** 곱연산이라 기본값 1. */
  multMult: number;
  addTrigger: number;
  addMoney: number;
}

function emptyDelta(): EffectDelta {
  return { addBase: 0, addMult: 0, multMult: 1, addTrigger: 0, addMoney: 0 };
}

/** 기여분 목록을 하나의 합계로 접는다 — 최종 수치(finalBase/finalMult, triggerCount)
 * 계산에만 쓰고, 리빌 연출 자체는 이 합계가 아니라 위 contributions를 순서대로 재생한다. */
function reduceContributions(contributions: JokerContribution[]): EffectDelta {
  const delta = emptyDelta();
  contributions.forEach((c) => {
    switch (c.action) {
      case "add_base":
        delta.addBase += c.value;
        break;
      case "add_mult":
        delta.addMult += c.value;
        break;
      case "mult_mult":
        delta.multMult *= c.value;
        break;
      case "add_trigger":
        delta.addTrigger += c.value;
        break;
      case "add_money":
        delta.addMoney += c.value;
        break;
      // add_hand_count/add_discard_count는 on_stage_start 전용이라 이 경로(카드/손
      // 리빌 연출)에는 나타나지 않는다(RunState.startStage가 직접 처리).
    }
  });
  return delta;
}

export interface CardRevealPlan {
  contributions: JokerContribution[];
  delta: EffectDelta;
  triggerCount: number;
}

export interface RevealPlan {
  match: HandMatch | null;
  handDelta: EffectDelta | null;
  /** 손 전체 조커(on_hand_scored)들의 발동 목록 — 조커 배치 순서 그대로, 개별 카드
   * 루틴이 전부 끝난 뒤에 재생된다(ScoreResolver 참고). */
  handContributions: JokerContribution[];
  /** match.cardIds를 카드 원래 순서(hand order)로 정렬한 결과. */
  sortedMatchCardIds: string[];
  firstCardId: string | null;
  lastCardId: string | null;
  cardPlanById: Map<string, CardRevealPlan>;
  /** 조커 효과까지 전부 반영한 최종 base×mult — 프리뷰, 실제 점수 차감, 리빌
   * 연출(ScoreResolver) 셋 다 이 함수 하나로 계산을 통일한다. */
  finalBase: number;
  finalMult: number;
  finalScore: number;
  /** 이번 손에서 조커 효과로 획득한 냥 총합(손 전체 + 카드별 × triggerCount). */
  finalMoney: number;
}

/**
 * evaluation의 채택된 족보(항상 0~1개)에 조커 효과를 전부 적용한 리빌 계획을
 * 계산한다. cards는 카드 원래 순서(왼쪽→오른쪽)를 담고 있어야 하며, match에
 * 속하지 않은 카드가 섞여 있어도 무해하다(조회에만 쓰인다).
 */
export function planReveal(evaluation: HandEvaluation, jokers: JokerInstance[], cards: CardData[]): RevealPlan {
  const match = evaluation.matches[0] ?? null;
  if (!match) {
    return {
      match: null,
      handDelta: null,
      handContributions: [],
      sortedMatchCardIds: [],
      firstCardId: null,
      lastCardId: null,
      cardPlanById: new Map(),
      finalBase: 0,
      finalMult: 1,
      finalScore: 0,
      finalMoney: 0,
    };
  }

  const cardIndex = new Map(cards.map((c, i) => [c.id, i]));
  const sortedMatchCardIds = [...match.cardIds].sort((a, b) => (cardIndex.get(a) ?? 0) - (cardIndex.get(b) ?? 0));
  const firstCardId = sortedMatchCardIds[0] ?? null;
  const lastCardId = sortedMatchCardIds[sortedMatchCardIds.length - 1] ?? null;

  const handContributions = collectHandScoredContributions(jokers, match);
  const handDelta = reduceContributions(handContributions);

  const cardById = new Map(cards.map((c) => [c.id, c]));
  const cardPlanById = new Map<string, CardRevealPlan>();
  sortedMatchCardIds.forEach((cardId) => {
    const cardData = cardById.get(cardId);
    if (!cardData) return;
    const contributions = collectCardScoredContributions(jokers, cardData, match, cardId === firstCardId, cardId === lastCardId);
    const delta = reduceContributions(contributions);
    cardPlanById.set(cardId, { contributions, delta, triggerCount: 1 + delta.addTrigger });
  });

  let base = match.baseScore + handDelta.addBase;
  let mult = 1 + match.multBonus + handDelta.addMult;
  mult *= handDelta.multMult;
  let money = handDelta.addMoney;
  sortedMatchCardIds.forEach((cardId) => {
    const plan = cardPlanById.get(cardId);
    if (!plan) return;
    for (let t = 0; t < plan.triggerCount; t++) {
      base += BASE_SCORE_PER_CARD + plan.delta.addBase;
      mult += plan.delta.addMult;
      mult *= plan.delta.multMult;
      money += plan.delta.addMoney;
    }
  });

  return {
    match,
    handDelta,
    handContributions,
    sortedMatchCardIds,
    firstCardId,
    lastCardId,
    cardPlanById,
    finalBase: base,
    finalMult: mult,
    finalScore: base * mult,
    finalMoney: money,
  };
}
