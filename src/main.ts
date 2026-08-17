import { PlayScene } from "./scenes/PlayScene";
import { JuiceLab } from "./scenes/JuiceLab";
import { DeckPreview } from "./scenes/DeckPreview";
import { JokerEditorPage } from "./editor/JokerEditorPage";

// URL 해시로 씬을 고른다. 기본은 Phase 3 코어 루프. #juice는 Phase 1 연출 튜닝
// 샌드박스, #deck은 Phase 2 카드 48장 미리보기, #jokers는 조커 데이터 에디터
// (Pixi 없이 일반 DOM 폼 — 게임 화면과 완전히 별도의 페이지).
async function boot(): Promise<void> {
  if (window.location.hash === "#juice") {
    await new JuiceLab().init();
  } else if (window.location.hash === "#deck") {
    await new DeckPreview().init();
  } else if (window.location.hash === "#jokers") {
    await new JokerEditorPage().init();
  } else {
    await new PlayScene().init();
  }
}

boot().catch((err) => {
  console.error("씬 초기화 실패:", err);
});
