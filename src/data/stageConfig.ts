/**
 * 스테이지 진행 관련 설정 — 실제 값은 stages.json에 있고, 이 파일은 그걸 읽어
 * 기존 이름(HAND_SIZE, STAGE_TARGETS 등)으로 재수출하는 얇은 로더다. handRules.ts와
 * 마찬가지로 사용자 검수 전까지는 가안이다.
 */
import stagesData from "./stages.json";
import type { StageDefinition } from "../types/stage";

const STAGES = stagesData.stages as StageDefinition[];

/** 손에 유지하는 카드 수 */
export const HAND_SIZE = stagesData.handSize;

/** 제출/버리기 한 번에 고를 수 있는 최대 장수 */
export const MAX_SELECT = stagesData.maxSelect;

/** 스테이지당 제출(정산) 횟수 */
export const HANDS_PER_STAGE = stagesData.handsPerStage;

/** 스테이지당 버리기 횟수 */
export const DISCARDS_PER_STAGE = stagesData.discardsPerStage;

/**
 * 스테이지별 목표 점수. handRules.ts 기준 제출 1번에 보통 20~90점, 큰 족보는
 * 100~300점까지 나온다 — 스테이지당 4번의 제출로 누적해서 넘기는 난이도로
 * 잡은 초안이다.
 */
export const STAGE_TARGETS: readonly number[] = STAGES.map((s) => s.target);

/** 스테이지를 클리어할 때마다 얻는 머니(냥) — shopConfig.ts와 마찬가지로 가안. */
export const STAGE_MONEY_REWARD: readonly number[] = STAGES.map((s) => s.moneyReward);

/** stageIndex의 보스 정의 — 보스 스테이지가 아니면 undefined. */
export function getStageBoss(stageIndex: number) {
  return STAGES[stageIndex]?.boss;
}

// 48장 덱에서 스테이지당 최대로 소모되는 카드 수 =
// HAND_SIZE + (HANDS_PER_STAGE + DISCARDS_PER_STAGE) * MAX_SELECT
// = 8 + 7*5 = 43 <= 48 — 한 스테이지 안에서 드로우파일이 바닥나지 않는다.
