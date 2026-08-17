/**
 * 족보(핸드 타입) 규칙표 — 실제 값은 handRules.json에 있고, 이 파일은 그걸 읽어
 * 재수출하는 얇은 로더다(stageConfig.ts와 같은 패턴). 발라트로처럼 족보마다
 * 고정된 base(즉시반영)를 갖고, 그 위에 카드가 한 장씩 리빌될 때마다 카드당
 * 고정점(BASE_SCORE_PER_CARD)이 추가로 쌓이는 2단 구조다. 한 손패에 여러 족보
 * 조건이 동시에 걸려도(예: 초단이면서 띠 3장이기도 한 경우) 최종 점수가 가장
 * 높은 족보 하나만 채점된다(handEvaluator.ts의 evaluateHand 참고).
 *
 * ruleId별 base/mult는 원소 카드(elementCards.json)로 레벨업될 수 있다 —
 * ruleStatsAt(ruleId, level)이 레벨 반영된 실제 값을 계산해준다. 이 파일 전체는
 * 사용자 검수 전까지 가안이다.
 */
import handRulesData from "./handRules.json";

// 카드 한 장이 리빌될 때마다 base에 더해지는 고정값 (발라트로의 카드별 칩과 같은 역할).
export const BASE_SCORE_PER_CARD = handRulesData.baseScorePerCard;

// 고도리: 2월·4월·8월의 열끗(새) 3장이 모두 선택되어야 성립.
export const GODORI_MONTHS: readonly number[] = handRulesData.godoriMonths;

// 띠 3종 조합에 들어가는 월. 셋 다 선택되어야 각 단이 성립한다.
export const HONGDAN_MONTHS: readonly number[] = handRulesData.hongdanMonths;
export const CHEONGDAN_MONTHS: readonly number[] = handRulesData.cheongdanMonths;
export const CHODAN_MONTHS: readonly number[] = handRulesData.chodanMonths;

// 열끗/띠/피 "무리" 족보 — 특정 조합이 아니라 같은 범주를 몇 장 모았는지로 성립.
// 최대 선택 장수가 5장이라 문턱을 3장으로 낮췄다(전통 규칙의 "5장부터"는
// 12개월 전체를 누적하는 방식이라 5장 손패 선택 구조에는 그대로 못 옮긴다).
export const YEOL_GROUP_MIN = handRulesData.yeolGroupMin;
export const TTI_GROUP_MIN = handRulesData.ttiGroupMin;
export const PI_GROUP_MIN = handRulesData.piGroupMin;

// 열끗을 정확히 5장(전체) 냈을 때 레벨과 무관하게 추가로 얹는 배수 보너스.
export const YEOL_FULL_BONUS_MULT = handRulesData.yeolFullBonusMult;

interface RuleStat {
  base: number;
  mult: number;
  levelBaseStep: number;
  levelMultStep: number;
}

const RULES = handRulesData.rules as Record<string, RuleStat>;

/**
 * ruleId가 level(1부터 시작, 레벨 1 = 원소 카드 미사용 기본값)일 때의 실제
 * base/mult. handEvaluator.ts가 후보를 만들 때마다 이 함수로 조회한다.
 */
export function ruleStatsAt(ruleId: string, level: number): { base: number; mult: number } {
  const stat = RULES[ruleId];
  if (!stat) return { base: 0, mult: 0 };
  const steps = Math.max(0, level - 1);
  return { base: stat.base + stat.levelBaseStep * steps, mult: stat.mult + stat.levelMultStep * steps };
}
