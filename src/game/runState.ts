import type { CardData, CardCategory } from "../types/card";
import type { JokerInstance } from "../types/joker";
import type { BossStageDefinition } from "../types/stage";
import type { ElementCardInstance } from "../types/elementCard";
import { getJokerDefinition } from "./jokerEngine";
import { getElementCardDefinition } from "./elementCardEngine";
import { shuffledDeck } from "../data/hwatuDeck";
import { getStageBoss, HAND_SIZE, STAGE_MONEY_REWARD, STAGE_TARGETS } from "../data/stageConfig";
import { REROLL_BASE_COST, REROLL_COST_INCREMENT, ELEMENT_INVENTORY_MAX, JOKER_INVENTORY_MAX } from "../data/shopConfig";
// handsPerStage/discardsPerStage는 테스트 편의를 위해 Tweakpane에서 조절할 수
// 있도록 juiceConfig에 노출돼 있다(juice.ts 주석 참고). juice.ts 자체는
// Pixi/GSAP에 의존하지 않는 순수 객체라 이 클래스의 테스트 용이성은 그대로다.
import { juiceConfig } from "../config/juice";

/**
 * 스테이지 진행 상태. Pixi/GSAP에 의존하지 않는 순수 클래스라 테스트하기
 * 쉽고, PlayScene은 이 값을 그대로 화면에 반영하기만 하면 된다.
 */
export class RunState {
  stageIndex = 0;
  hand: CardData[] = [];
  private drawPile: CardData[] = [];
  handsLeft = 0;
  discardsLeft = 0;
  /** 스테이지 클리어까지 남은 점수 — target에서 시작해 손을 제출할 때마다 차감된다. 0 이하가 되면 클리어. */
  remainingScore = 0;
  /** 보유한 조커 인스턴스 — 상점이 아직 없어 지금은 PlayScene의 테스트용
   * Tweakpane 패널에서만 채워진다. 같은 jokerId를 여러 인스턴스로 가질 수 있다
   * (클론 가능, jokerEngine.ts 참고). 스테이지가 바뀌어도 유지된다(런 단위 상태). */
  jokers: JokerInstance[] = [];
  private nextJokerInstanceSeq = 0;
  /** 보유 머니(냥) — 스테이지 클리어 보상과 상점 구매/리롤로 오르내린다. 런 단위 상태(스테이지가 바뀌어도 유지). */
  money = 0;
  /** 이번 상점 방문에서 리롤한 횟수 — 상점에 들어올 때마다 0으로 리셋된다. */
  private shopRerollCount = 0;
  /** 이번 스테이지가 보스 스테이지면 그 정의, 아니면 null. startStage에서 갱신된다. */
  activeBoss: BossStageDefinition | null = null;
  /** ruleId별 현재 레벨(원소 카드 사용으로 오른다). 없는 ruleId는 레벨 1(기본값)로
   * 취급한다 — handEvaluator.ts에 그대로 넘겨서 base/mult 계산에 반영한다. 런
   * 단위 상태(스테이지가 바뀌어도 유지, 조커/머니와 동일한 수명). */
  ruleLevels: Record<string, number> = {};
  /** 보유한 원소 카드 인벤토리(미사용) — ELEMENT_INVENTORY_MAX장까지만 보관 가능하다. */
  elementCards: ElementCardInstance[] = [];
  private nextElementInstanceSeq = 0;

  /** activeBoss의 카테고리 무효화 디버프가 있으면 그 카테고리, 없으면 null —
   * evaluateHand에 그대로 넘겨서 판정에서 제외시킨다(handEvaluator.ts 참고). */
  get disabledCategory(): CardCategory | null {
    return this.activeBoss?.debuffs.find((d) => d.type === "disable_category")?.category ?? null;
  }

  get target(): number {
    return STAGE_TARGETS[this.stageIndex];
  }

  get isLastStage(): boolean {
    return this.stageIndex === STAGE_TARGETS.length - 1;
  }

  /** 지금 스테이지를 클리어하면 받을 머니(냥). */
  get stageMoneyReward(): number {
    return STAGE_MONEY_REWARD[this.stageIndex];
  }

  /** 다음 리롤 비용(냥) — 상점에 들어온 뒤 리롤할 때마다 REROLL_COST_INCREMENT씩 오른다. */
  get nextRerollCost(): number {
    return REROLL_BASE_COST + this.shopRerollCount * REROLL_COST_INCREMENT;
  }

  /** 손패를 제외하고 덱에 남아있는 장수 — DeckView 표시용. */
  get drawPileCount(): number {
    return this.drawPile.length;
  }

  /** index번째 스테이지를 새로 시작한다 — 덱을 다시 섞고 손패를 새로 딜한다. */
  startStage(index: number): void {
    this.stageIndex = index;
    this.handsLeft = juiceConfig.handsPerStage;
    this.discardsLeft = juiceConfig.discardsPerStage;
    this.remainingScore = this.target;
    this.activeBoss = getStageBoss(index) ?? null;

    // on_stage_start 조커(제출/버리기 횟수·냥 보정) — 조건 없이 항상 발동하며,
    // planReveal/ScoreResolver의 리빌 연출을 타지 않고 여기서 직접 적용한다.
    this.jokers.forEach((instance) => {
      const def = getJokerDefinition(instance.jokerId);
      if (!def || def.effect.trigger !== "on_stage_start") return;
      const { action, value } = def.effect;
      if (action === "add_hand_count") this.handsLeft += value;
      else if (action === "add_discard_count") this.discardsLeft += value;
      else if (action === "add_money") this.money += value;
    });
    this.handsLeft = Math.max(0, this.handsLeft);
    this.discardsLeft = Math.max(0, this.discardsLeft);

    const deck = shuffledDeck();
    this.hand = deck.slice(0, HAND_SIZE);
    this.drawPile = deck.slice(HAND_SIZE);
  }

  /** ids에 해당하는 카드를 손에서 빼고 drawPile에서 그만큼 다시 채운다. 뺀 카드를 반환한다. */
  private removeAndRefill(ids: string[]): CardData[] {
    const idSet = new Set(ids);
    const removed = this.hand.filter((c) => idSet.has(c.id));
    const remaining = this.hand.filter((c) => !idSet.has(c.id));

    const refillCount = Math.min(removed.length, this.drawPile.length);
    const drawn = this.drawPile.slice(0, refillCount);
    this.drawPile = this.drawPile.slice(refillCount);

    this.hand = [...remaining, ...drawn];
    return removed;
  }

  /** 선택한 카드를 제출(정산 대상으로) 처리한다 — 제출 횟수를 1 소모한다. */
  playSelected(ids: string[]): CardData[] {
    this.handsLeft -= 1;
    return this.removeAndRefill(ids);
  }

  /** 선택한 카드를 정산 없이 버린다 — 버리기 횟수를 1 소모한다. */
  discardSelected(ids: string[]): void {
    this.discardsLeft -= 1;
    this.removeAndRefill(ids);
  }

  /** amount(이번 손에서 획득한 점수)만큼 남은 점수를 차감한다. 0 밑으로는 내려가지 않는다. */
  addHandScore(amount: number): void {
    this.remainingScore = Math.max(0, this.remainingScore - amount);
  }

  isStageCleared(): boolean {
    return this.remainingScore <= 0;
  }

  isStageFailed(): boolean {
    return this.handsLeft <= 0 && !this.isStageCleared();
  }

  /** 조커 인벤토리에 자리가 남아있는지(기본 JOKER_INVENTORY_MAX장). */
  canHoldJoker(): boolean {
    return this.jokers.length < JOKER_INVENTORY_MAX;
  }

  /** jokerId 조커를 새 인스턴스로 하나 추가한다(이미 있어도 별개 인스턴스로 클론된다). 자리가 없으면 false. */
  addJoker(jokerId: string): boolean {
    if (!this.canHoldJoker()) return false;
    this.jokers.push({ instanceId: `${jokerId}-${this.nextJokerInstanceSeq++}`, jokerId });
    return true;
  }

  /** jokerId 인스턴스 중 아무거나 하나를 제거한다. */
  removeOneJoker(jokerId: string): void {
    const index = this.jokers.findIndex((j) => j.jokerId === jokerId);
    if (index !== -1) this.jokers.splice(index, 1);
  }

  /** instanceId로 정확히 지정한 조커 한 장을 제거한다(자기 파괴 조커의 destroyChance 처리용). */
  removeJokerInstance(instanceId: string): void {
    const index = this.jokers.findIndex((j) => j.instanceId === instanceId);
    if (index !== -1) this.jokers.splice(index, 1);
  }

  /** jokerId 보유 개수를 정확히 count로 맞춘다 — 상점 없이 테스트 패널에서 슬라이더로 조절할 때 사용. */
  setJokerCount(jokerId: string, count: number): void {
    let current = this.jokers.filter((j) => j.jokerId === jokerId).length;
    while (current < count) {
      this.addJoker(jokerId);
      current += 1;
    }
    while (current > count) {
      this.removeOneJoker(jokerId);
      current -= 1;
    }
  }

  addMoney(amount: number): void {
    this.money += amount;
  }

  canAfford(amount: number): boolean {
    return this.money >= amount;
  }

  /** amount만큼 머니를 쓴다. 부족하면 아무것도 바꾸지 않고 false를 반환한다. */
  spendMoney(amount: number): boolean {
    if (!this.canAfford(amount)) return false;
    this.money -= amount;
    return true;
  }

  /** 상점에 새로 들어올 때 호출 — 리롤 비용을 첫 리롤 가격으로 되돌린다. */
  resetShopReroll(): void {
    this.shopRerollCount = 0;
  }

  /** nextRerollCost를 지불하고 리롤 1회를 소모한다. 부족하면 false. */
  spendReroll(): boolean {
    if (!this.spendMoney(this.nextRerollCost)) return false;
    this.shopRerollCount += 1;
    return true;
  }

  /** ruleId의 현재 레벨(기본 1). */
  getLevel(ruleId: string): number {
    return this.ruleLevels[ruleId] ?? 1;
  }

  /** ruleId의 레벨을 amount만큼 올린다. */
  levelUp(ruleId: string, amount: number): void {
    this.ruleLevels[ruleId] = this.getLevel(ruleId) + amount;
  }

  /** 원소 카드 인벤토리에 자리가 남아있는지. */
  canHoldElementCard(): boolean {
    return this.elementCards.length < ELEMENT_INVENTORY_MAX;
  }

  /** cardId 원소 카드를 인벤토리에 새 인스턴스로 추가한다. 자리가 없으면 false. */
  addElementCard(cardId: string): boolean {
    if (!this.canHoldElementCard()) return false;
    this.elementCards.push({ instanceId: `${cardId}-${this.nextElementInstanceSeq++}`, cardId });
    return true;
  }

  /** instanceId 원소 카드를 사용한다 — 대상 ruleId들을 전부 레벨업시키고 인벤토리에서 제거한다. */
  useElementCard(instanceId: string): void {
    const index = this.elementCards.findIndex((c) => c.instanceId === instanceId);
    if (index === -1) return;
    const def = getElementCardDefinition(this.elementCards[index].cardId);
    if (def) def.ruleIds.forEach((ruleId) => this.levelUp(ruleId, def.levelAmount));
    this.elementCards.splice(index, 1);
  }

  /** instanceId로 정확히 지정한 원소 카드 한 장을 레벨업 없이 제거한다(판매용). */
  removeElementCardInstance(instanceId: string): void {
    const index = this.elementCards.findIndex((c) => c.instanceId === instanceId);
    if (index !== -1) this.elementCards.splice(index, 1);
  }
}
