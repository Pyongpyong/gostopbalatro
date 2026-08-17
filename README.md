# 화투 로그라이크 덱빌더

화투 48장을 소재로 한 싱글플레이 로그라이크 덱빌더 웹 게임입니다.
발라트로(Balatro)의 "족보 × 배수" 구조를 차용하되, 포커 족보 대신 화투의
광/띠/열끗/피 조합 체계를 씁니다.

- 1차 타깃: 웹 브라우저
- 2차 타깃: Steam(Electron)

## 기술 스택

- **TypeScript** (strict 모드)
- **PixiJS v8** — 렌더러, 커스텀 GLSL 필터
- **Vite** — 개발 서버 및 HMR
- **GSAP** — 연출 타임라인 시퀀싱
- **Howler.js** — 사운드(`rate()`로 음정 제어)
- **Tweakpane** — 런타임 연출 파라미터 조절 패널

## 시작하기

```bash
npm install
npm run dev       # 개발 서버 (http://localhost:5173)
npm run build     # 타입체크 + 프로덕션 빌드
npm run preview   # 빌드 결과 미리보기
```

## 페이지

개발 서버 URL의 해시(#)로 화면을 고릅니다.

| URL | 내용 |
|---|---|
| `/` | 실제 게임 화면(아이들 → 스테이지 진행 → 상점) |
| `/#juice` | 연출(juice) 파라미터 튜닝 샌드박스 |
| `/#deck` | 화투 48장 카드 아트 미리보기 갤러리 |
| `/#jokers` | 조커 카드 데이터 편집기(추가/수정/삭제, `data/jokers.json`에 저장) |

`/#jokers` 편집기는 개발 서버 전용 API(`vite-plugins/jokerDataPlugin.ts`)로
파일에 직접 쓰기 때문에 프로덕션 빌드에는 포함되지 않습니다.

## 프로젝트 구조

```
src/
  scenes/       # PlayScene(실제 게임), JuiceLab, DeckPreview
  render/       # Pixi 뷰 컴포넌트(카드, 조커/원소 카드, 상점, 모달 등)
  game/         # 순수 로직(족보 판정, 조커/원소 효과, 상점, 런 상태)
  sequence/     # 점수 정산 리빌 연출(ScoreResolver)
  data/         # 게임 밸런스 데이터(JSON) — 족보 규칙, 스테이지, 상점, 조커/원소 카드
  types/        # 공용 타입 정의
  config/       # 연출 파라미터(juice.ts) — Tweakpane과 연결
  debug/        # Tweakpane 패널
  editor/       # 조커 데이터 편집기 페이지
  audio/        # 사운드 매니저
assets/         # 카드 아트 SVG
py/             # 카드 아트 생성/네이밍 보조 스크립트(Python)
```

## 현재 진행 상황

- Phase 0~3 완료: juice 연출 슬라이스, 화투 카드 비주얼, 족보 판정(16종),
  스테이지 진행(보스 스테이지 포함), 조커(40종) 및 원소 카드(16종) 레벨업
  시스템, 상점(구매/판매/사용, 리롤)까지 코어 루프가 전부 동작합니다.
- Phase 4(밸런스/빌드 다양성)부터가 다음 단계입니다.
- 자세한 로드맵과 설계 원칙, 개발 시 지켜야 할 규칙은 [CLAUDE.md](./CLAUDE.md)를
  참고하세요(이 저장소에서 AI 코딩 어시스턴트가 참고하는 프로젝트 지침 문서지만,
  로드맵·설계 원칙 등은 사람이 봐도 유용합니다).

## 참고

이 프로젝트는 화투 소재의 창작 게임이며, 실제 금전이 오가는 사행성 요소는
포함하지 않습니다.
