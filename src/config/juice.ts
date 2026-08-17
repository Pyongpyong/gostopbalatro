// 모든 연출(juice) 파라미터를 모아두는 단일 상수 파일.
// 코드 수정 대신 Tweakpane(src/debug/TweakPanel.ts)에서 실시간으로 값을 조절한다.
// 이 객체는 mutable singleton이며, Tweakpane 바인딩과 시퀀스 코드가 동일 참조를 공유한다.
//
// handsPerStage/discardsPerStage는 엄밀히는 "연출" 파라미터가 아니라 게임
// 규칙(stageConfig.ts)에 속하지만, 테스트 편의를 위해 요청에 따라 여기 함께
// 노출한다. 기본값은 stageConfig.ts의 값을 그대로 따른다.
import { HANDS_PER_STAGE, DISCARDS_PER_STAGE } from "../data/stageConfig";

export interface JuiceConfig {
  /** 카드가 순차 발동되는 간격 (초) */
  staggerDelay: number;
  /** 카드 팝업 시 위로 튀는 높이 (px) */
  cardPopupHeight: number;
  /** 카드 팝업 시 스케일 펄스 강도 (1.0 = 변화 없음) */
  cardScalePulse: number;
  /** 카드 팝업 애니메이션 지속시간 (초) */
  cardPopupDuration: number;
  /** 카드 1장당 점수 롤업 지속시간 (초) */
  scoreRollupDuration: number;
  /** 시퀀스 시작 시점의 사운드 음정 배율 (Howler rate) */
  pitchStart: number;
  /** 시퀀스 종료 시점의 사운드 음정 배율 (Howler rate) */
  pitchEnd: number;
  /** 진행률 → 음정 매핑 커브 지수. 1=선형, >1=후반에 급상승, <1=초반에 급상승 */
  pitchCurve: number;
  /** 획득 점수에 비례한 화면 흔들림 강도 배율 */
  shakeIntensityMultiplier: number;
  /** 화면 흔들림 감쇠 속도 (클수록 빨리 멈춤) */
  shakeDecay: number;
  /** 목표 점수 돌파 시 파티클 개수 */
  particleCount: number;
  /** 파티클 초기 속도 */
  particleSpeed: number;
  /** 파티클 수명 (초) */
  particleLifetime: number;
  /** 전체 시퀀스 재생 속도 배율 (GSAP timeScale) */
  sequenceSpeedMultiplier: number;
  /** 덱 → 손패 자리로 이동하는 시간 (초) */
  dealMoveDuration: number;
  /** 카드 뒤집기(스케일 접기) 시간 (초) */
  dealFlipDuration: number;
  /** 카드를 한 장씩 딜할 때 장당 간격 (초) */
  dealStagger: number;
  /** 제출한 카드가 화면 중앙으로 모이는 시간 (초) */
  gatherDuration: number;
  /** 중앙에 모인 카드끼리 겹치지 않도록 두는 좌우 여백 (px, 카드 폭에 더해짐) */
  gatherCardGap: number;
  /** 정산/버리기 후 카드가 화면 밖으로 퇴장(이동+페이드)하는 시간 (초) */
  cardExitDuration: number;
  /** 중앙에 모인 뒤, 판정 결과에 따라 위/아래로 살짝 이동하는 거리 (px) */
  judgeOffset: number;
  /** 제출/버리기 후 남은 손패 카드가 새 슬롯 자리로 밀려 이동하는 시간 (초) */
  handSlideDuration: number;
  /** 스테이지당 제출(정산) 횟수 — 테스트용, 다음 스테이지 시작부터 반영 */
  handsPerStage: number;
  /** 스테이지당 버리기 횟수 — 테스트용, 다음 스테이지 시작부터 반영 */
  discardsPerStage: number;
  /** 재발동(조커) 카드의 반복 스텝 사이 시차 (초) — 팝업이 겹치지 않고 "한 번 더" 처럼 보이게 */
  retriggerStagger: number;
  /** 조커가 하나씩(왼쪽부터) 순서대로 발동할 때, 조커 한 장 발동과 다음 발동 사이 간격 (초) */
  jokerFireStagger: number;
}

export const DEFAULT_JUICE_CONFIG: JuiceConfig = {
  staggerDelay: 0.44,
  cardPopupHeight: 40,
  cardScalePulse: 1.18,
  cardPopupDuration: 0.45,
  scoreRollupDuration: 0.55,
  pitchStart: 0.85,
  pitchEnd: 1.7,
  pitchCurve: 1.0,
  shakeIntensityMultiplier: 1.0,
  shakeDecay: 0.85,
  particleCount: 80,
  particleSpeed: 300,
  particleLifetime: 0.8,
  sequenceSpeedMultiplier: 1.0,
  dealMoveDuration: 0.35,
  dealFlipDuration: 0.25,
  dealStagger: 0.08,
  gatherDuration: 0.35,
  gatherCardGap: 10,
  cardExitDuration: 0.4,
  judgeOffset: 36,
  handSlideDuration: 0.3,
  handsPerStage: HANDS_PER_STAGE,
  discardsPerStage: DISCARDS_PER_STAGE,
  retriggerStagger: 0.14,
  jokerFireStagger: 0.28,
};

// Tweakpane과 시퀀스 코드가 공유하는 실제 mutable 인스턴스.
export const juiceConfig: JuiceConfig = { ...DEFAULT_JUICE_CONFIG };

export function resetJuiceConfig(): void {
  Object.assign(juiceConfig, DEFAULT_JUICE_CONFIG);
}
