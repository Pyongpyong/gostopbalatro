import { Application, Container, Graphics, Text } from "pixi.js";
import gsap from "gsap";
import type { CardData } from "../types/card";
import type { HandEvaluation } from "../game/handEvaluator";
import { evaluateHand } from "../game/handEvaluator";
import { RunState } from "../game/runState";
import { MAX_SELECT, STAGE_TARGETS } from "../data/stageConfig";
import { CardView, CARD_WIDTH, CARD_HEIGHT, SELECT_LIFT } from "../render/CardView";
import { DeckView } from "../render/DeckView";
import { ScoreDisplay } from "../render/ScoreDisplay";
import { ShakeController } from "../render/ShakeController";
import { SoundManager } from "../audio/SoundManager";
import { ScoreResolver } from "../sequence/ScoreResolver";
import { TweakPanel } from "../debug/TweakPanel";
import { juiceConfig } from "../config/juice";
import { allJokerDefinitions, getJokerDefinition, planReveal } from "../game/jokerEngine";
import type { JokerContribution } from "../game/jokerEngine";
import { DragReorderRow } from "../render/DragReorderRow";
import { JokerCardView, JOKER_CARD_HEIGHT, JOKER_CARD_WIDTH } from "../render/JokerCardView";
import { ElementCardView, ELEMENT_CARD_HEIGHT, ELEMENT_CARD_WIDTH } from "../render/ElementCardView";
import { ShopView } from "../render/ShopView";
import { jokerPrice, rollShopOffers, elementCardPrice, rollElementOffers, sellPriceFor } from "../game/shopEngine";
import { CURRENCY_UNIT, SHOP_OFFER_COUNT, ELEMENT_OFFER_COUNT, ELEMENT_INVENTORY_MAX } from "../data/shopConfig";
import type { JokerDefinition, JokerInstance } from "../types/joker";
import type { ElementCardDefinition, ElementCardInstance } from "../types/elementCard";
import { createButton } from "../render/Button";
import { IdleView } from "../render/IdleView";
import { ConfirmDialog } from "../render/ConfirmDialog";

// Tweakpane 패널(우측 상단 고정 폭)이 덮는 영역을 피하기 위한 여백. JuiceLab.ts와 동일.
const PANEL_RESERVE = 300;

export class PlayScene {
  private app!: Application;
  private shakeRoot!: Container;
  private cardLayer!: Container;
  private popupLayer!: Container;
  private particleLayer!: Container;

  private scoreDisplay!: ScoreDisplay;
  private deckView!: DeckView;
  private jokerLayer!: Container;
  private elementLayer!: Container;
  private jokerPanelBg!: Graphics;
  private elementPanelBg!: Graphics;
  private stageLabel!: Text;
  private bossLabel!: Text;
  private previewText!: Text;
  private handResultText!: Text;
  private counterText!: Text;
  private moneyText!: Text;
  private endText!: Text;
  private hint!: Text;
  private submitButton!: Container;
  private discardButton!: Container;
  private shopView!: ShopView;
  private idleView!: IdleView;
  private confirmDialog!: ConfirmDialog;
  private exitButton!: Container;
  private settingButtonGame!: Container;

  private shake!: ShakeController;
  private sound!: SoundManager;

  private run = new RunState();
  private resolver: ScoreResolver | null = null;
  private cards: CardView[] = [];
  private jokerViews: JokerCardView[] = [];
  private elementInventoryViews: ElementCardView[] = [];
  private openJokerOverlayView: JokerCardView | null = null;
  private openElementOverlayView: ElementCardView | null = null;
  private readonly selected = new Set<string>();
  private ended = false;
  // 딜/제출/버리기 애니메이션이 진행 중인 동안 전부 켜둔다 — resolver의
  // 정산 타임라인뿐 아니라, 정산이 끝난 뒤 새 카드를 딜하는 구간까지 포함해서
  // 입력을 막아야 하므로 resolver.isPlaying()보다 넓은 개념이다.
  private busy = false;
  /** 지금 어느 화면인지 — layout()/setScreen()이 이 값에 따라 UI 표시 여부를 일괄 정리한다. */
  private screen: "idle" | "play" | "shop" = "idle";
  private shopOffers: (JokerDefinition | null)[] = [];
  private shopElementOffers: (ElementCardDefinition | null)[] = [];

  private handDrag!: DragReorderRow<CardView>;
  private jokerDrag!: DragReorderRow<JokerCardView>;

  // 조커 테스트 패널(Tweakpane)이 직접 바인딩하는 mutable 카운트 — 상점이
  // 아직 없어 여기서 슬라이더로 보유 개수를 조절해 RunState.jokers와 동기화한다.
  private readonly jokerCounts: Record<string, number> = Object.fromEntries(
    allJokerDefinitions().map((d) => [d.id, 0]),
  );

  async init(): Promise<void> {
    this.app = new Application();
    await this.app.init({
      resizeTo: window,
      background: 0x0f0f14,
      antialias: true,
    });

    const mount = document.getElementById("app");
    if (!mount) throw new Error("#app 마운트 지점을 찾을 수 없습니다");
    mount.appendChild(this.app.canvas);

    this.shakeRoot = new Container();
    this.app.stage.addChild(this.shakeRoot);

    this.cardLayer = new Container();
    this.popupLayer = new Container();
    this.particleLayer = new Container();
    this.jokerLayer = new Container();
    this.elementLayer = new Container();
    this.shakeRoot.addChild(this.cardLayer, this.jokerLayer, this.elementLayer, this.popupLayer, this.particleLayer);

    // 조커/원소 패널 배경 — 각 레이어의 맨 뒤(첫 자식)에 깔아 카드 범위를
    // 감싸는 패널처럼 보이게 한다. 실제 크기는 drawJokerPanelBg/drawElementPanelBg가
    // 슬롯 배치가 바뀔 때마다(패널 재구성, 리사이즈) 다시 계산해서 그린다.
    this.jokerPanelBg = new Graphics();
    this.jokerLayer.addChild(this.jokerPanelBg);
    this.elementPanelBg = new Graphics();
    this.elementLayer.addChild(this.elementPanelBg);

    this.deckView = new DeckView();
    this.shakeRoot.addChild(this.deckView.container);

    // 정보 UI(스테이지/점수/프리뷰/버튼/카운터)는 화면 우측 상단에 오른쪽 정렬로
    // 몰아두고, 비어난 중앙 상단은 조커 패널(jokerLayer)이 차지한다.
    this.stageLabel = new Text({ text: "", style: { fill: 0x8a8a99, fontSize: 16 } });
    this.stageLabel.anchor.set(1, 0);
    this.shakeRoot.addChild(this.stageLabel);

    // 보스 스테이지일 때만 보이는 이름·디버프 배너 — 조커 패널 위쪽 가로 중앙에
    // "임시 enemy" 자리표시자로 띄운다(stages.json의 boss 필드, CLAUDE.md 미결
    // 항목대로 실제 적 구조는 Phase 5에서 결정). 보스가 있는 스테이지에는
    // computeJokerSlots()가 조커 패널을 이 배너 아래로 살짝 밀어준다.
    this.bossLabel = new Text({
      text: "",
      style: { fill: 0xff6b6b, fontSize: 13, align: "center", wordWrap: true, wordWrapWidth: 520 },
    });
    this.bossLabel.anchor.set(0.5, 0);
    this.bossLabel.visible = false;
    this.shakeRoot.addChild(this.bossLabel);

    this.scoreDisplay = new ScoreDisplay(0, "right");
    this.shakeRoot.addChild(this.scoreDisplay.container);

    // 제출된 족보와 그 레벨 — 평소엔 빈 텍스트, 제출 순간 채워졌다가 정산이
    // 끝나면(onHandResolved) 다시 비워진다. previewText가 있던 우측 정보 컬럼
    // 자리를 그대로 물려받는다(요청 2).
    this.handResultText = new Text({
      text: "",
      style: { fill: 0xffd166, fontSize: 16, fontWeight: "700" },
    });
    this.handResultText.anchor.set(1, 0);
    this.shakeRoot.addChild(this.handResultText);

    // 카드 선택 중 실시간 미리보기 — 손패 카드들 바로 아래로 이동(요청 1).
    this.previewText = new Text({
      text: "카드를 선택하세요",
      style: { fill: 0xffd166, fontSize: 16 },
    });
    this.previewText.anchor.set(0.5, 0);
    this.shakeRoot.addChild(this.previewText);

    const submit = createButton("제출", 0xffd166, 0x2a1e08, () => this.submit());
    this.submitButton = submit;
    this.shakeRoot.addChild(this.submitButton);

    const discard = createButton("버리기", 0x6e7681, 0xffffff, () => void this.discard());
    this.discardButton = discard;
    this.shakeRoot.addChild(this.discardButton);

    this.counterText = new Text({ text: "", style: { fill: 0x8a8a99, fontSize: 15 } });
    this.counterText.anchor.set(1, 0);
    this.shakeRoot.addChild(this.counterText);

    this.moneyText = new Text({ text: "", style: { fill: 0xffd166, fontSize: 15, fontWeight: "700" } });
    this.moneyText.anchor.set(1, 0);
    this.shakeRoot.addChild(this.moneyText);

    this.shopView = new ShopView(
      (offerIndex) => this.buyOffer(offerIndex),
      (offerIndex) => this.buyElementOffer(offerIndex),
      (offerIndex) => this.useElementOffer(offerIndex),
      () => this.reroll(),
      () => this.continueFromShop(),
    );
    this.shopView.container.visible = false;
    this.shakeRoot.addChild(this.shopView.container);

    this.endText = new Text({
      text: "",
      style: { fill: 0xffffff, fontSize: 32, fontWeight: "800" },
    });
    this.endText.anchor.set(0.5);
    this.shakeRoot.addChild(this.endText);

    this.hint = new Text({
      text: "카드/조커 드래그: 순서 변경   ·   카드 클릭: 선택(최대 5장)   ·   제출/버리기 버튼   ·   R: 처음부터 다시",
      style: { fill: 0x8a8a99, fontSize: 16 },
    });
    this.hint.anchor.set(0.5, 1);
    this.shakeRoot.addChild(this.hint);

    this.idleView = new IdleView(
      () => this.enterGame(),
      () => this.requestSetting(),
    );
    this.shakeRoot.addChild(this.idleView.container);

    // 게임/상점 화면 좌상단에 상시 노출되는 나가기·설정 버튼(요청 2).
    this.exitButton = createButton("나가기", 0x5a2020, 0xffb3b3, () => this.requestExit(), 90, 36, 14);
    this.shakeRoot.addChild(this.exitButton);
    this.settingButtonGame = createButton("설정", 0x3a3560, 0xffffff, () => this.requestSetting(), 90, 36, 14);
    this.shakeRoot.addChild(this.settingButtonGame);

    // 화면 전체를 덮는 확인 팝업 — 다른 모든 UI 위에 그려지도록 마지막에 추가.
    this.confirmDialog = new ConfirmDialog();
    this.shakeRoot.addChild(this.confirmDialog.container);

    this.shake = new ShakeController(this.shakeRoot);
    this.sound = new SoundManager();
    new TweakPanel({
      jokerTest: {
        counts: this.jokerCounts,
        onChange: (jokerId, count) => {
          this.run.setJokerCount(jokerId, count);
          this.rebuildJokerPanel();
        },
      },
      moneyTest: {
        initial: this.run.money,
        onChange: (value) => {
          this.run.money = value;
          this.updateMoneyText();
        },
      },
    });

    this.handDrag = new DragReorderRow<CardView>({
      app: this.app,
      getItems: () => this.cards,
      getSlotPositions: () => this.computeHandSlots(this.cards.length),
      moveDuration: juiceConfig.handSlideDuration,
      liftY: 12,
      getItemLift: (card) => (card.isSelected ? SELECT_LIFT : 0),
      onClick: (card) => this.toggleSelect(card),
      onReorder: () => {},
      isDisabled: () => this.busy || this.ended,
    });

    this.jokerDrag = new DragReorderRow<JokerCardView>({
      app: this.app,
      getItems: () => this.jokerViews,
      getSlotPositions: () => this.computeJokerSlots(this.jokerViews.length),
      moveDuration: juiceConfig.handSlideDuration,
      liftY: 10,
      onReorder: (newOrder) => {
        // 조커 순서가 화면(jokerViews)에서 바뀌면 RunState.jokers도 즉시 같은
        // 순서로 맞춘다 — 위치에 의존하는 복제 조커(거울못/그림자)가 바로
        // 새 옆자리를 인식하도록, 재정렬 직후 프리뷰를 다시 계산한다(요청 4).
        this.run.jokers = newOrder.map((v) => v.instance);
        this.updatePreview();
      },
      onClick: (view) => this.toggleJokerSellOverlay(view),
      isDisabled: () => this.busy,
    });

    window.addEventListener("resize", () => {
      if (!this.busy) this.layout();
    });

    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyR" && !this.busy && this.screen !== "idle") {
        void this.beginStage(0);
      }
    });

    this.setScreen("idle");
    this.layout();
  }

  /** Play 버튼 — 아이들 화면에서 새 런을 시작한다. */
  private enterGame(): void {
    void this.beginStage(0);
  }

  /** 조커 카드를 클릭해 구매 등과 무관한 더미 버튼 — 실제 설정 화면은 아직 없다(CLAUDE.md 참고). */
  private requestSetting(): void {
    this.confirmDialog.show(
      "설정 기능은 아직 준비 중입니다.",
      () => this.confirmDialog.hide(),
      () => this.confirmDialog.hide(),
      { hideCancel: true },
    );
  }

  /** "나가기" 클릭 — 확인 팝업을 띄운다. */
  private requestExit(): void {
    this.confirmDialog.show(
      "아이들 화면으로 나갈까요?\n진행 중인 런은 저장되지 않습니다.",
      () => this.confirmExitToIdle(),
      () => this.confirmDialog.hide(),
    );
  }

  /** 나가기 확인 — 진행 중이던 런을 완전히 정리하고 아이들 화면으로 돌아간다. */
  private confirmExitToIdle(): void {
    this.confirmDialog.hide();

    this.resolver?.reset();
    this.resolver = null;
    this.cards.forEach((c) => {
      c.resetVisual();
      this.cardLayer.removeChild(c.container);
      c.container.destroy({ children: true });
    });
    this.cards = [];
    this.selected.clear();
    this.jokerViews.forEach((v) => {
      this.jokerLayer.removeChild(v.container);
      v.container.destroy({ children: true });
    });
    this.jokerViews = [];
    this.elementInventoryViews.forEach((v) => {
      this.elementLayer.removeChild(v.container);
      v.container.destroy({ children: true });
    });
    this.elementInventoryViews = [];

    // 완전히 새 런으로 — 나가기는 "이번 런을 그만둔다"는 의미라 머니/조커도 초기화된다
    // (R 재시작은 같은 런을 이어가는 것과 구분되는 동작으로 그대로 둔다).
    this.run = new RunState();
    Object.keys(this.jokerCounts).forEach((id) => (this.jokerCounts[id] = 0));

    this.ended = false;
    this.busy = false;
    this.endText.text = "";
    this.setScreen("idle");
    this.layout();
  }

  /**
   * 화면 상태를 바꾸고 그에 맞춰 UI 표시 여부를 한 번에 정리한다 — idle/play/shop이
   * 각자 다른 곳에서 조각조각 visible을 껐다 켰다 하면 빠뜨리기 쉬워서 한곳에 모았다.
   */
  private setScreen(screen: "idle" | "play" | "shop"): void {
    this.screen = screen;
    const isIdle = screen === "idle";
    const isPlay = screen === "play";
    const isShop = screen === "shop";

    this.idleView.container.visible = isIdle;

    this.stageLabel.visible = !isIdle;
    this.scoreDisplay.container.visible = !isIdle;
    this.jokerLayer.visible = !isIdle;
    this.elementLayer.visible = !isIdle;
    this.moneyText.visible = !isIdle;
    this.exitButton.visible = !isIdle;
    this.settingButtonGame.visible = !isIdle;
    this.hint.visible = !isIdle;

    this.cardLayer.visible = isPlay;
    this.submitButton.visible = isPlay;
    this.discardButton.visible = isPlay;
    this.previewText.visible = isPlay;
    this.handResultText.visible = isPlay;
    this.counterText.visible = isPlay;
    // 보스 배너는 play 화면이면서 실제로 보스가 활성화된 스테이지일 때만 —
    // 정확한 텍스트/활성 여부는 beginStage()가 run.startStage() 직후에 갱신한다.
    this.bossLabel.visible = isPlay && !!this.run.activeBoss;
    this.deckView.container.visible = isPlay;

    this.shopView.container.visible = isShop;

    this.hint.text = isShop
      ? "조커/원소 카드 탭: 구매 버튼 표시   ·   리롤/다음 스테이지 버튼"
      : "카드/조커 드래그: 순서 변경   ·   카드 탭: 선택(최대 5장) 또는 판매·사용 버튼 표시   ·   제출/버리기 버튼   ·   R: 처음부터 다시";
  }

  /** index번째 스테이지를 새로 시작한다 — 점수/손패/시도 횟수를 전부 리셋하고 8장을 딜한다. */
  private async beginStage(index: number): Promise<void> {
    this.resolver?.reset();
    this.resolver = null;
    this.busy = true;
    this.ended = false;
    this.endText.text = "";
    this.selected.clear();
    this.setScreen("play");

    this.cards.forEach((c) => {
      c.resetVisual();
      this.cardLayer.removeChild(c.container);
      c.container.destroy({ children: true });
    });
    this.cards = [];

    this.run.startStage(index);

    this.stageLabel.text = `스테이지 ${this.run.stageIndex + 1}/${STAGE_TARGETS.length}`;
    this.bossLabel.visible = !!this.run.activeBoss;
    this.bossLabel.text = this.run.activeBoss ? `[보스] ${this.run.activeBoss.name} — ${this.run.activeBoss.description}` : "";
    this.handResultText.text = "";
    this.scoreDisplay.reset(this.run.target);
    this.deckView.setCount(this.run.drawPileCount);
    this.updatePreview();
    this.updateCounters();
    this.updateMoneyText();
    this.rebuildJokerPanel();
    this.rebuildElementPanel();
    this.updateButtons();
    this.layout();

    await this.dealCards(this.run.hand);

    this.busy = false;
    this.updateButtons();
  }

  /**
   * newData만큼 새 CardView를 만들어 덱 위치에서 뒤집으며 손패 자리로 딜한다.
   * 이미 손에 있던 카드는(제출/버리기로 빈자리가 생겨 슬롯이 바뀌었을 수 있으므로)
   * 새 슬롯 자리로 슬라이드해 이동한다 — newData가 비어 있어도(드로우 파일 소진)
   * 남은 카드는 계속 재정렬돼야 하므로 여기서 return하지 않는다.
   */
  private async dealCards(newData: CardData[]): Promise<void> {
    this.deckView.setCount(this.run.drawPileCount);

    await CardView.preload(newData);

    const newViews = newData.map((data) => {
      const view = new CardView(data, 0, 0, this.popupLayer);
      this.cardLayer.addChild(view.container);
      this.handDrag.attach(view);
      return view;
    });
    const newViewSet = new Set(newViews);
    this.cards.push(...newViews);

    if (this.cards.length === 0) return;

    const slots = this.computeHandSlots(this.cards.length);
    const origin = this.deckView.dealOrigin;

    await new Promise<void>((resolve) => {
      const tl = gsap.timeline({ onComplete: resolve });
      this.cards.forEach((card, i) => {
        card.setHomePosition(slots[i].x, slots[i].y);
        if (newViewSet.has(card)) {
          tl.add(card.playDealIn(origin.x, origin.y, i * juiceConfig.dealStagger), 0);
        } else {
          tl.add(card.flyTo(slots[i].x, slots[i].y, juiceConfig.handSlideDuration), 0);
        }
      });
    });
  }

  private toggleSelect(card: CardView): void {
    if (this.busy || this.ended) return;

    if (card.isSelected) {
      card.setSelected(false);
      this.selected.delete(card.data.id);
    } else if (this.selected.size < MAX_SELECT) {
      card.setSelected(true);
      this.selected.add(card.data.id);
    }
    this.updatePreview();
    this.updateButtons();
  }

  private updatePreview(): void {
    const selectedData = this.cards.filter((c) => this.selected.has(c.data.id)).map((c) => c.data);
    if (selectedData.length === 0) {
      this.previewText.text = "카드를 선택하세요";
      return;
    }
    // 선택된 카드가 1장 이상이면 evaluateHand가 최소 하이카드 폴백을 포함해
    // 보통 매치를 하나 이상 반환한다 — 단, 보스 디버프(disabledCategory)로 선택한
    // 카드가 전부 무효화된 카테고리뿐이면 usable이 비어 matches도 빈 배열이 된다.
    const evaluation = evaluateHand(selectedData, { disabledCategory: this.run.disabledCategory, levels: this.run.ruleLevels });
    if (evaluation.matches.length === 0) {
      this.previewText.text = "선택한 카드가 모두 무효화됨 — 점수 없음";
      return;
    }
    const names = evaluation.matches.map((m) => m.label).join(" + ");
    // planReveal이 조커 효과까지 반영한 실제 리빌 결과와 같은 공식을 쓴다 —
    // 그래야 프리뷰가 실제로 제출했을 때 보여줄 값과 항상 일치한다.
    const { finalBase, finalMult, finalScore } = planReveal(evaluation, this.run.jokers, selectedData);
    this.previewText.text = `${names} → ${finalBase} × ${finalMult} = ${finalScore}`;
  }

  private updateCounters(): void {
    this.counterText.text = `제출 ${this.run.handsLeft}/${juiceConfig.handsPerStage}   ·   버리기 ${this.run.discardsLeft}/${juiceConfig.discardsPerStage}`;
  }

  private updateMoneyText(): void {
    this.moneyText.text = `보유 머니 ${this.run.money}${CURRENCY_UNIT}`;
  }

  /**
   * run.jokers 순서 그대로 조커 카드를 화면 상단 중앙에 다시 그린다. 상점이
   * 아직 없어 이 목록은 Tweakpane "조커" 폴더에서만 바뀌므로, 매번 전부
   * destroy하고 새로 만드는 단순한 방식으로 충분하다(드래그 중에는 개수
   * 슬라이더 조작과 동시에 일어나지 않으므로 진행 중인 드래그와 충돌하지 않는다).
   */
  private rebuildJokerPanel(): void {
    this.jokerViews.forEach((v) => {
      this.jokerLayer.removeChild(v.container);
      v.container.destroy({ children: true });
    });
    this.openJokerOverlayView = null;
    const slots = this.computeJokerSlots(this.run.jokers.length);
    this.jokerViews = this.run.jokers.map((instance, i) => {
      const view = new JokerCardView(instance, slots[i].x, slots[i].y);
      this.jokerLayer.addChild(view.container);
      this.jokerDrag.attach(view);
      return view;
    });
    this.drawJokerPanelBg();
  }

  /** 조커 패널 배경 — 현재 슬롯 범위를 감싸는 둥근 사각형. 조커가 하나도 없어도
   * "빈 패널 한 칸" 크기로 그려서 자리가 안 보이는 일이 없게 한다. */
  private drawJokerPanelBg(): void {
    const slots = this.computeJokerSlots(Math.max(this.run.jokers.length, 1));
    const pad = 14;
    const width = slots.length > 1 ? slots[slots.length - 1].x - slots[0].x + JOKER_CARD_WIDTH : JOKER_CARD_WIDTH;
    const centerX = (slots[0].x + slots[slots.length - 1].x) / 2;
    const centerY = slots[0].y;
    this.jokerPanelBg
      .clear()
      .roundRect(centerX - width / 2 - pad, centerY - JOKER_CARD_HEIGHT / 2 - pad, width + pad * 2, JOKER_CARD_HEIGHT + pad * 2, 14)
      .fill({ color: 0x14111d, alpha: 0.55 })
      .stroke({ width: 1, color: 0x2c2740 });
  }

  /**
   * run.elementCards(미사용 인벤토리) 순서 그대로 원소 카드를 화면 우측 상단에
   * 다시 그린다 — 최대 ELEMENT_INVENTORY_MAX장뿐이라 조커 패널과 마찬가지로
   * 매번 전부 destroy하고 새로 만드는 단순한 방식으로 충분하다. 드래그 재정렬은
   * 없고(순서가 효과에 영향을 주지 않음) 탭하면 사용/판매 버튼이 오버레이된다.
   */
  private rebuildElementPanel(): void {
    this.elementInventoryViews.forEach((v) => {
      this.elementLayer.removeChild(v.container);
      v.container.destroy({ children: true });
    });
    this.openElementOverlayView = null;
    const slots = this.computeElementSlots(this.run.elementCards.length);
    this.elementInventoryViews = this.run.elementCards.map((instance, i) => {
      const view = new ElementCardView(instance, slots[i].x, slots[i].y);
      this.elementLayer.addChild(view.container);
      view.enableClick(() => this.toggleElementOverlay(view, instance));
      return view;
    });
    this.drawElementPanelBg();
  }

  /** 원소 패널 배경 — 보유 장수와 무관하게 항상 ELEMENT_INVENTORY_MAX칸 크기로
   * 그려서 "빈 슬롯이 있는 트레이"처럼 보이게 한다. */
  private drawElementPanelBg(): void {
    const slots = this.computeElementSlots(ELEMENT_INVENTORY_MAX);
    const pad = 14;
    const width = slots[slots.length - 1].x - slots[0].x + ELEMENT_CARD_WIDTH;
    const centerX = (slots[0].x + slots[slots.length - 1].x) / 2;
    const centerY = slots[0].y;
    this.elementPanelBg
      .clear()
      .roundRect(centerX - width / 2 - pad, centerY - ELEMENT_CARD_HEIGHT / 2 - pad, width + pad * 2, ELEMENT_CARD_HEIGHT + pad * 2, 14)
      .fill({ color: 0x0a1f22, alpha: 0.55 })
      .stroke({ width: 1, color: 0x1e4a48 });
  }

  /** 탭하면 "사용"/"판매" 버튼을 오버레이한다. */
  private toggleElementOverlay(view: ElementCardView, instance: ElementCardInstance): void {
    if (this.busy) return;
    if (view.isActionOverlayOpen()) {
      view.hideActionOverlay();
      this.openElementOverlayView = null;
      return;
    }
    this.openElementOverlayView?.hideActionOverlay();
    const price = sellPriceFor(elementCardPrice());
    view.showActionOverlay([
      { label: "사용", onClick: () => this.useElementCard(instance.instanceId) },
      { label: `판매 (${price}${CURRENCY_UNIT})`, onClick: () => this.sellElementCard(instance) },
    ]);
    this.openElementOverlayView = view;
  }

  /** 인벤토리의 원소 카드 한 장을 사용한다 — 대상 족보 레벨업 후 카드가 사라진다. */
  private useElementCard(instanceId: string): void {
    if (this.busy) return;
    const view = this.elementInventoryViews.find((v) => v.instance.instanceId === instanceId);
    this.run.useElementCard(instanceId);
    if (view) {
      view.container.eventMode = "none";
      view.useAndFadeOut().eventCallback("onComplete", () => {
        this.rebuildElementPanel();
        this.refreshShopView();
        this.layout();
      });
    } else {
      this.rebuildElementPanel();
      this.refreshShopView();
      this.layout();
    }
    this.updatePreview();
  }

  /** 인벤토리의 원소 카드 한 장을 레벨업 없이 판매한다. */
  private sellElementCard(instance: ElementCardInstance): void {
    if (this.busy) return;
    const price = sellPriceFor(elementCardPrice());
    this.run.removeElementCardInstance(instance.instanceId);
    this.run.addMoney(price);
    this.updateMoneyText();
    this.rebuildElementPanel();
    this.refreshShopView();
    this.layout();
  }

  /**
   * 스테이지 클리어 보상을 받은 뒤 다음 스테이지로 넘어가기 전에 여는 상점.
   * 남은 손패는 정리되고, 조커 2장과 원소 카드 1장이 무작위로 진열된다(shopEngine.ts).
   */
  private openShop(): void {
    this.cards.forEach((c) => {
      c.resetVisual();
      this.cardLayer.removeChild(c.container);
      c.container.destroy({ children: true });
    });
    this.cards = [];
    this.selected.clear();

    this.run.resetShopReroll();
    this.shopOffers = rollShopOffers(SHOP_OFFER_COUNT);
    this.shopElementOffers = rollElementOffers(ELEMENT_OFFER_COUNT);
    this.setScreen("shop");
    this.refreshShopView();
    this.layout();
  }

  private refreshShopView(): void {
    const prices = this.shopOffers.map((o) => (o ? jokerPrice(o) : 0));
    const affordable = this.shopOffers.map((o, i) => !!o && this.run.canAfford(prices[i]) && this.run.canHoldJoker());
    this.shopView.setOffers(this.shopOffers, prices, affordable);

    // 원소 카드는 "구매"(인벤토리 자리 필요)와 "사용"(자리 무관, 바로 레벨업)
    // 버튼이 따로 있어서, 카드 자체를 탭할 수 있는지는 돈만 보고(canAfford),
    // 자리 여부(canHold)는 버튼 구성에서 따로 반영한다(ShopView.setElementOffers 참고).
    const elementPrices = this.shopElementOffers.map(() => elementCardPrice());
    const elementCanAfford = this.shopElementOffers.map((o, i) => !!o && this.run.canAfford(elementPrices[i]));
    this.shopView.setElementOffers(this.shopElementOffers, elementPrices, elementCanAfford, this.run.canHoldElementCard());

    this.shopView.setRerollCost(this.run.nextRerollCost, this.run.canAfford(this.run.nextRerollCost));
  }

  private buyOffer(index: number): void {
    const offer = this.shopOffers[index];
    if (!offer) return;
    if (!this.run.canHoldJoker()) return;
    if (!this.run.spendMoney(jokerPrice(offer))) return;
    this.run.addJoker(offer.id);
    this.shopOffers[index] = null;
    this.rebuildJokerPanel();
    this.refreshShopView();
    this.updateMoneyText();
    this.layout();
  }

  private buyElementOffer(index: number): void {
    const offer = this.shopElementOffers[index];
    if (!offer) return;
    if (!this.run.canHoldElementCard()) return;
    if (!this.run.spendMoney(elementCardPrice())) return;
    this.run.addElementCard(offer.id);
    this.shopElementOffers[index] = null;
    this.rebuildElementPanel();
    this.refreshShopView();
    this.updateMoneyText();
    this.layout();
  }

  /** 원소 카드를 인벤토리에 넣지 않고 그 자리에서 즉시 사용한다 — 구매+사용을 한 번에 처리하는 단축 구매. */
  private useElementOffer(index: number): void {
    const offer = this.shopElementOffers[index];
    if (!offer) return;
    if (!this.run.spendMoney(elementCardPrice())) return;
    offer.ruleIds.forEach((ruleId) => this.run.levelUp(ruleId, offer.levelAmount));
    this.shopElementOffers[index] = null;
    this.refreshShopView();
    this.updateMoneyText();
    this.layout();
  }

  private reroll(): void {
    if (!this.run.spendReroll()) return;
    this.shopOffers = rollShopOffers(SHOP_OFFER_COUNT);
    this.shopElementOffers = rollElementOffers(ELEMENT_OFFER_COUNT);
    this.refreshShopView();
    this.updateMoneyText();
  }

  /** 상점을 닫고 다음 스테이지로 진행한다. */
  private continueFromShop(): void {
    void this.beginStage(this.run.stageIndex + 1);
  }

  private updateButtons(): void {
    const hasSelection = this.selected.size > 0;
    const canSubmit = !this.ended && !this.busy && hasSelection && this.run.handsLeft > 0;
    const canDiscard = !this.ended && !this.busy && hasSelection && this.run.discardsLeft > 0;

    this.submitButton.eventMode = canSubmit ? "static" : "none";
    this.submitButton.alpha = canSubmit ? 1 : 0.4;
    this.discardButton.eventMode = canDiscard ? "static" : "none";
    this.discardButton.alpha = canDiscard ? 1 : 0.4;
  }

  /** 선택한 카드를 정산 대상으로 제출한다 — 카드 집결·정산·퇴장은 ScoreResolver가 전담한다. */
  private submit(): void {
    if (this.busy || this.ended) return;
    if (this.selected.size === 0 || this.run.handsLeft <= 0) return;

    this.busy = true;
    const playedViews = this.cards.filter((c) => this.selected.has(c.data.id));
    this.cards = this.cards.filter((c) => !this.selected.has(c.data.id));
    const ids = Array.from(this.selected);
    this.selected.clear();
    this.updateButtons();

    const playedCards = this.run.playSelected(ids);
    const evaluation = evaluateHand(playedCards, { disabledCategory: this.run.disabledCategory, levels: this.run.ruleLevels });
    const remainingScore = this.run.remainingScore;

    // 판정된 족보와 그 레벨을 정산이 끝날 때까지 표시한다(요청 2) — 무효화로
    // 아무 족보도 안 잡히면 빈 텍스트 그대로 둔다.
    const judgedMatch = evaluation.matches[0];
    this.handResultText.text = judgedMatch ? `${judgedMatch.label} Lv.${this.run.getLevel(judgedMatch.ruleId)}` : "";

    const resolver = new ScoreResolver(
      playedViews,
      this.scoreDisplay,
      this.shake,
      this.sound,
      this.particleLayer,
      this.run.target,
      () => ({ x: this.scoreDisplay.container.x, y: this.scoreDisplay.container.y + 40 }),
      () => this.cardGatherOrigin(),
    );
    this.resolver = resolver;

    resolver.play(evaluation, remainingScore, this.run.jokers, this.jokerViews, () => this.onHandResolved(evaluation, playedCards));
  }

  private onHandResolved(evaluation: HandEvaluation, playedCards: CardData[]): void {
    // 정산이 끝났으니 제출 족보·레벨 표시를 비운다(요청 2).
    this.handResultText.text = "";

    // ScoreResolver의 리빌 연출이 실제로 도달하는 값(즉시반영 + 카드별 가산 +
    // 조커 효과)과 반드시 같은 공식을 써야 화면에 보여준 만큼 정확히 차감된다.
    const plan = planReveal(evaluation, this.run.jokers, playedCards);
    this.run.addHandScore(plan.finalScore);

    if (plan.finalMoney > 0) {
      this.run.addMoney(plan.finalMoney);
      this.updateMoneyText();
    }
    this.resolveJokerDestroys(plan.handContributions);

    if (this.run.isStageCleared()) {
      this.run.addMoney(this.run.stageMoneyReward);
      this.updateMoneyText();
      if (this.run.isLastStage) {
        this.ended = true;
        this.busy = false;
        this.endText.text = "런 클리어! R로 다시 시작";
        this.updateButtons();
      } else {
        this.busy = false;
        this.openShop();
      }
      return;
    }

    if (this.run.isStageFailed()) {
      this.ended = true;
      this.busy = false;
      this.endText.text = "실패 — R로 다시 시작";
      this.updateButtons();
      return;
    }

    const currentIds = new Set(this.cards.map((c) => c.data.id));
    const newData = this.run.hand.filter((d) => !currentIds.has(d.id));
    void this.dealCards(newData).then(() => {
      this.busy = false;
      this.updatePreview();
      this.updateCounters();
      this.updateButtons();
      this.layout();
    });
  }

  /**
   * 손 전체 조커(on_hand_scored)가 이번 판에 실제로 발동했는지 여부를
   * handContributions로 확인해, destroyChance가 걸린 조커는 이 시점에 확률을
   * 굴려 파괴 여부를 정한다(그로 미셸/캐번디시류). 애니메이션은 이미 끝난
   * 뒤(onHandResolved는 ScoreResolver의 onComplete)라 안전하게 즉시 제거·재구성한다.
   */
  private resolveJokerDestroys(handContributions: JokerContribution[]): void {
    let destroyedAny = false;
    handContributions.forEach((c) => {
      const def = getJokerDefinition(c.jokerId);
      const chance = def && def.effect.trigger === "on_hand_scored" ? def.effect.destroyChance : undefined;
      if (!chance || Math.random() >= chance) return;
      this.run.removeJokerInstance(c.instanceId);
      destroyedAny = true;
    });
    if (destroyedAny) this.rebuildJokerPanel();
  }

  /** 보유 조커를 탭하면 "판매" 버튼을 오버레이한다(드래그와는 jokerDrag의 탭/드래그 구분으로 공존). */
  private toggleJokerSellOverlay(view: JokerCardView): void {
    if (this.busy) return;
    if (view.isActionOverlayOpen()) {
      view.hideActionOverlay();
      this.openJokerOverlayView = null;
      return;
    }
    this.openJokerOverlayView?.hideActionOverlay();
    const def = getJokerDefinition(view.instance.jokerId);
    if (!def) return;
    const price = sellPriceFor(jokerPrice(def));
    view.showActionOverlay([{ label: `판매 (${price}${CURRENCY_UNIT})`, onClick: () => this.sellJoker(view.instance) }]);
    this.openJokerOverlayView = view;
  }

  /** 보유 조커 한 장을 판매한다. */
  private sellJoker(instance: JokerInstance): void {
    const def = getJokerDefinition(instance.jokerId);
    if (!def) return;
    const price = sellPriceFor(jokerPrice(def));
    this.run.removeJokerInstance(instance.instanceId);
    this.run.addMoney(price);
    this.updateMoneyText();
    this.rebuildJokerPanel();
    this.refreshShopView();
    this.layout();
  }

  /** 선택한 카드를 정산 없이 아래로 퇴장시키고 다시 채운다. */
  private async discard(): Promise<void> {
    if (this.busy || this.ended) return;
    if (this.selected.size === 0 || this.run.discardsLeft <= 0) return;

    this.busy = true;
    const discardViews = this.cards.filter((c) => this.selected.has(c.data.id));
    this.cards = this.cards.filter((c) => !this.selected.has(c.data.id));
    const ids = Array.from(this.selected);
    this.selected.clear();
    this.updateButtons();

    this.run.discardSelected(ids);

    const exitY = this.app.renderer.height + CARD_HEIGHT;
    await new Promise<void>((resolve) => {
      const tl = gsap.timeline({ onComplete: resolve });
      discardViews.forEach((view) => tl.add(view.exitTo(exitY, juiceConfig.cardExitDuration), 0));
    });
    discardViews.forEach((view) => {
      view.container.parent?.removeChild(view.container);
      view.container.destroy({ children: true });
    });

    const currentIds = new Set(this.cards.map((c) => c.data.id));
    const newData = this.run.hand.filter((d) => !currentIds.has(d.id));
    await this.dealCards(newData);

    this.busy = false;
    this.updatePreview();
    this.updateCounters();
    this.updateButtons();
    this.layout();
  }

  private playAreaWidth(): number {
    return Math.max(this.app.renderer.width - PANEL_RESERVE, 480);
  }

  /**
   * 제출 카드가 전부 모이는 화면 중앙의 한 지점 — 점수판/버튼 영역과 손패 줄
   * 사이, 화면 세로 중앙 부근. 판정/비판정으로 위·아래로 갈라지는 건 이
   * 지점에 모인 "다음" 카드별 리빌 단계에서 일어난다(ScoreResolver 참고).
   */
  private cardGatherOrigin(): { x: number; y: number } {
    const h = this.app.renderer.height;
    return { x: this.playAreaWidth() / 2, y: h / 2 };
  }

  private computeHandSlots(count: number): { x: number; y: number }[] {
    const playAreaWidth = this.playAreaWidth();
    const h = this.app.renderer.height;
    const spacing = Math.min(110, (playAreaWidth - 160) / (count - 1 || 1));
    const totalWidth = spacing * (count - 1);
    const startX = playAreaWidth / 2 - totalWidth / 2;
    const cardY = h - 160;
    return Array.from({ length: Math.max(count, 0) }, (_, i) => ({ x: startX + i * spacing, y: cardY }));
  }

  /** 조커 패널 슬롯 — 화면 중앙 상단, 손패와 같은 가로 정렬 방식(간격을 두고 나열).
   * JOKER_INVENTORY_MAX(5)까지 꽉 차도 우측 상단 원소 패널과 겹치지 않도록,
   * 중앙에서 원소 패널 왼쪽 가장자리까지의 거리로 최대 폭을 한 번 더 제한한다. */
  private computeJokerSlots(count: number): { x: number; y: number }[] {
    const playAreaWidth = this.playAreaWidth();
    const centerX = playAreaWidth / 2;
    const rightX = playAreaWidth - 20;
    const elementPanelLeftEdge = rightX - (ELEMENT_CARD_WIDTH + 14) * ELEMENT_INVENTORY_MAX - 14;
    const maxHalfWidth = Math.min(centerX - 80, elementPanelLeftEdge - 20 - centerX);
    const spacing = Math.min(JOKER_CARD_WIDTH + 14, (maxHalfWidth * 2) / (count - 1 || 1));
    const totalWidth = spacing * (count - 1);
    const startX = centerX - totalWidth / 2;
    // 보스 배너(bossLabel)가 떠 있는 스테이지에는 조커 패널을 그 아래로 밀어준다.
    const topOffset = this.run.activeBoss ? 40 : 20;
    const jokerY = topOffset + JOKER_CARD_HEIGHT / 2;
    return Array.from({ length: Math.max(count, 0) }, (_, i) => ({ x: startX + i * spacing, y: jokerY }));
  }

  /** 원소 카드 인벤토리 슬롯 — 화면 우측 상단, 오른쪽 끝이 항상 정보 컬럼과 같은
   * 기준선(rightX)에 맞도록 오른쪽 정렬한다(요청 2). */
  private computeElementSlots(count: number): { x: number; y: number }[] {
    const playAreaWidth = this.playAreaWidth();
    const rightX = playAreaWidth - 20;
    const spacing = ELEMENT_CARD_WIDTH + 14;
    const n = Math.max(count, 1);
    const lastCenterX = rightX - ELEMENT_CARD_WIDTH / 2;
    const startX = lastCenterX - spacing * (n - 1);
    const y = 20 + ELEMENT_CARD_HEIGHT / 2;
    return Array.from({ length: Math.max(count, 0) }, (_, i) => ({ x: startX + i * spacing, y }));
  }

  private layout(): void {
    const h = this.app.renderer.height;
    const playAreaWidth = this.playAreaWidth();
    const centerX = playAreaWidth / 2;
    // 정보 UI 오른쪽 정렬 기준선 — 손패/조커가 차지하는 중앙 영역을 침범하지
    // 않도록 버튼을 세로로 쌓아 폭을 좁게 유지한다(요청 2).
    const rightX = playAreaWidth - 20;

    // 원소 카드 패널이 화면 우측 상단을 차지하게 되면서(computeElementSlots),
    // 원래 그 자리에 있던 우측 정보 컬럼(스테이지~머니) 전체를 이만큼 아래로 민다.
    const RIGHT_COLUMN_TOP_OFFSET = 150;

    this.stageLabel.x = rightX;
    this.stageLabel.y = 10 + RIGHT_COLUMN_TOP_OFFSET;

    this.bossLabel.x = centerX;
    this.bossLabel.y = 4;

    this.scoreDisplay.container.x = rightX;
    this.scoreDisplay.container.y = 36 + RIGHT_COLUMN_TOP_OFFSET;

    // scoreDisplay 내부에서 multText가 y=138~166까지 차지하므로(ScoreDisplay.ts 참고) 그 아래부터
    // 배치한다 — previewText가 빠진 이 자리는 이제 제출된 족보·레벨 표시(handResultText)가 쓴다(요청 2).
    this.handResultText.x = rightX;
    this.handResultText.y = 172 + RIGHT_COLUMN_TOP_OFFSET;

    // 손패 카드 바로 아래, 중앙 정렬 — 카드 행(computeHandSlots)과 힌트 텍스트
    // 사이의 여백에 들어간다(요청 1).
    this.previewText.x = centerX;
    this.previewText.y = h - 76;

    this.submitButton.x = rightX - 140;
    this.submitButton.y = 202 + RIGHT_COLUMN_TOP_OFFSET;
    this.discardButton.x = rightX - 140;
    this.discardButton.y = 250 + RIGHT_COLUMN_TOP_OFFSET;

    this.counterText.x = rightX;
    this.counterText.y = 306 + RIGHT_COLUMN_TOP_OFFSET;

    this.moneyText.x = rightX;
    this.moneyText.y = 332 + RIGHT_COLUMN_TOP_OFFSET;

    this.shopView.reposition(centerX, 200);

    this.endText.x = centerX;
    this.endText.y = h / 2 - 40;

    this.hint.x = centerX;
    this.hint.y = h - 20;

    this.deckView.container.x = playAreaWidth - CARD_WIDTH - 40;
    this.deckView.container.y = h - CARD_HEIGHT - 40;

    const slots = this.computeHandSlots(this.cards.length);
    this.cards.forEach((card, i) => card.reposition(slots[i].x, slots[i].y));

    const jokerSlots = this.computeJokerSlots(this.jokerViews.length);
    this.jokerViews.forEach((view, i) => view.reposition(jokerSlots[i].x, jokerSlots[i].y));
    this.drawJokerPanelBg();

    const elementSlots = this.computeElementSlots(this.elementInventoryViews.length);
    this.elementInventoryViews.forEach((view, i) => view.reposition(elementSlots[i].x, elementSlots[i].y));
    this.drawElementPanelBg();

    this.idleView.reposition(centerX, h / 2);

    this.exitButton.x = 20;
    this.exitButton.y = 10;
    this.settingButtonGame.x = 20 + 90 + 10;
    this.settingButtonGame.y = 10;

    this.confirmDialog.resize(this.app.renderer.width, h);
    this.confirmDialog.reposition(this.app.renderer.width / 2, h / 2);
  }
}
