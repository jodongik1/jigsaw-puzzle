# Puzzle Game — MVP Design

**날짜**: 2026-05-14
**범위**: 1단계 MVP (싱글 플레이, 로컬 저장)
**다음 단계 로드맵**: 부록 A 참고

---

## 1. 목표와 비목표

### 목표 (MVP)

- 사용자가 자기 이미지를 업로드해서 클래식 직소 퍼즐로 풀 수 있다.
- 작업대 스타일 UX — 보드 가운데, 피스는 가장자리 흩뿌림.
- 4가지 피스 수 프리셋(12 / 30 / 60 / 100) 중 선택.
- 90° 단위 랜덤 회전된 피스를 더블클릭으로 회전.
- 정답 슬롯에 흡착되면 잠금. 모두 잠기면 완료.
- 별 등급(★1~★5) + 점수 계산 후 결과 화면.
- 최근 기록을 브라우저에 영구 저장하고 홈에서 조회.

### 비목표 (MVP에서 제외)

- 회원가입/로그인 — 다음 단계.
- 서버, DB, 일일 랭킹 — 다음 단계.
- 멀티플레이어, 시합, 베팅, 결제 — 후속 단계.
- 어드민 패널, 큐레이션 이미지 라이브러리 — 후속 단계.
- 모바일 UX — 데스크탑 전용. 모바일은 "PC에서 접속해주세요" 안내.
- 피스 클러스터링 (인접 피스끼리 그룹으로 묶이는 동작) — 향후 확장.
- 카메라(패닝/줌) — 화면 고정.
- 자유 각도 회전 — 90° 단위만.
- 진행 중 게임 자동 저장/복구 — 새로고침 시 게임 손실은 의도된 동작.
- 힌트, 실수 패널티 — 단순한 점수 모델 유지.

---

## 2. 기술 스택

| 영역 | 선택 | 이유 |
|---|---|---|
| 언어 | TypeScript (strict mode) | 도메인 로직 안전성 |
| 빌드 | Vite 5 | 빠른 dev, 적은 설정 |
| UI | React 18 | 컴포넌트화, 후속 단계 재사용 |
| 캔버스 | Konva.js + react-konva | 100피스급 드래그/이벤트 처리, 적당한 추상화 |
| 라우팅 | react-router-dom v6 | 표준, 가벼움 |
| 상태 | `useReducer` + `useContext` | MVP 규모에 외부 라이브러리 불필요 |
| 스타일 | CSS 모듈 (또는 일반 CSS) | 프레임워크 의존 최소 |
| 테스트 | Vitest + @testing-library/react | Vite 네이티브, 빠름 |
| 린트 | ESLint + Prettier | 표준 React + TS 룰셋 |
| 배포 | Cloudflare Pages (무료) | 빠른 CDN, 정적 호스팅 |

---

## 3. 디렉토리 구조

```
puzzle/
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── eslint.config.js
├── public/
│   └── favicon.svg
└── src/
    ├── main.tsx                    # React 진입점
    ├── App.tsx                     # 라우터
    ├── pages/
    │   ├── HomePage.tsx
    │   ├── ConfigPage.tsx
    │   ├── PlayPage.tsx
    │   └── ResultPage.tsx
    ├── components/
    │   ├── puzzle/
    │   │   ├── PuzzleStage.tsx     # Konva Stage 컨테이너
    │   │   ├── BoardLayer.tsx      # 정답 슬롯 윤곽선
    │   │   ├── PiecesLayer.tsx     # 모든 피스 렌더
    │   │   └── Piece.tsx           # 개별 피스
    │   ├── hud/
    │   │   ├── Timer.tsx
    │   │   ├── ProgressBar.tsx
    │   │   ├── HudPanel.tsx
    │   │   └── PauseModal.tsx
    │   ├── upload/
    │   │   └── ImageUploader.tsx
    │   ├── result/
    │   │   ├── StarRating.tsx
    │   │   ├── ScoreCard.tsx
    │   │   └── ActionButtons.tsx
    │   ├── records/
    │   │   └── RecordsList.tsx
    │   └── common/
    │       ├── Button.tsx
    │       └── ErrorBoundary.tsx
    ├── contexts/
    │   └── GameContext.tsx         # 페이지 간 게임 상태 공유
    ├── game/                       # 순수 로직 (React 의존성 X)
    │   ├── types.ts
    │   ├── geometry.ts             # 직소 경로 생성
    │   ├── puzzle.ts               # 퍼즐 초기화
    │   ├── snap.ts                 # 흡착 판정
    │   ├── score.ts                # 별/점수 계산
    │   └── grid.ts                 # 격자 결정 (이미지 비율 기반)
    ├── hooks/
    │   ├── useTimer.ts
    │   ├── usePuzzleReducer.ts     # 게임 상태 머신
    │   └── useRecords.ts
    ├── storage/
    │   └── records.ts              # localStorage 어댑터
    ├── utils/
    │   ├── image.ts                # 검증/리사이즈
    │   ├── random.ts               # 시드 PRNG
    │   └── format.ts               # 시간/숫자 포맷
    └── styles/
        ├── global.css
        └── theme.css
```

### 레이어 규칙

- **`game/`**: 순수 함수. React, Konva, DOM 의존성 없음. Vitest로 100% 단위 테스트 가능.
- **`hooks/`**: 게임 로직과 React 상태를 연결. 컴포넌트가 직접 `game/`을 호출하지 않음.
- **`components/`**: 렌더링과 이벤트 핸들링만. 로직 분기 X.
- **`pages/`**: 라우트 단위 조립. 데이터 페칭/저장 트리거.
- **`storage/`**: 부수효과 어댑터. 스키마 버전 관리.

---

## 4. 화면 흐름

```
/  (Home) ──[upload]──> /config ──[start]──> /play ──[complete]──> /result ──┐
   │                                                                          │
   └─────────────────────────────[다시 도전 / 새 퍼즐]──────────────────────────┘
```

### 페이지별 책임

| 라우트 | 컴포넌트 | 입력 | 출력/액션 |
|---|---|---|---|
| `/` | HomePage | 없음 | 파일 선택 → 검증 → `GameContext.image` 세팅 → `/config` 이동 |
| `/config` | ConfigPage | `GameContext.image` | 피스 수 선택 → `GameContext.puzzle` 초기화 → `/play` 이동 |
| `/play` | PlayPage | `GameContext.puzzle` | 게임 진행, 완료 시 `GameContext.result` 세팅 → `/result` 이동 |
| `/result` | ResultPage | `GameContext.result` | 점수 표시, localStorage에 자동 저장, 액션 선택 |

### 가드

- `/config` 진입 시 `image` 없으면 `/`로 리다이렉트.
- `/play` 진입 시 `puzzle` 없으면 `/`로 리다이렉트.
- `/result` 진입 시 `result` 없으면 `/`로 리다이렉트.
- `/play` 새로고침/뒤로가기 시 `beforeunload` 다이얼로그.

---

## 5. 데이터 모델

```typescript
// game/types.ts

export type EdgeKind = 'flat' | 'tab' | 'slot';

export interface PieceEdges {
  top: EdgeKind;
  right: EdgeKind;
  bottom: EdgeKind;
  left: EdgeKind;
}

export interface Piece {
  id: number;              // 0 .. rows*cols-1
  row: number;             // 격자 위치 (정답)
  col: number;
  edges: PieceEdges;       // 변 모양 (시드 기반 결정)
  x: number;               // 현재 작업대 좌표
  y: number;
  rotation: 0 | 90 | 180 | 270;
  isLocked: boolean;       // 정답 슬롯에 놓였는가
}

export interface Puzzle {
  id: string;              // 세션 ID (uuid)
  imageDataUrl: string;
  imageWidth: number;      // 리사이즈 후 자연 크기
  imageHeight: number;
  rows: number;
  cols: number;
  pieceWidth: number;      // 픽셀 단위 (boardWidth / cols)
  pieceHeight: number;
  boardOriginX: number;    // 작업대 위 보드 좌상단 위치
  boardOriginY: number;
  pieces: Piece[];
  seed: number;            // 변 모양 결정에 사용
}

export type GamePhase = 'idle' | 'playing' | 'paused' | 'completed';

export interface GameState {
  phase: GamePhase;
  puzzle: Puzzle | null;
  startedAtMs: number | null;
  endedAtMs: number | null;
  lockedCount: number;
}

export type GameAction =
  | { type: 'INIT'; puzzle: Puzzle }
  | { type: 'START' }
  | { type: 'MOVE_PIECE'; id: number; x: number; y: number }
  | { type: 'ROTATE_PIECE'; id: number }
  | { type: 'LOCK_PIECE'; id: number }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'COMPLETE'; endedAtMs: number }
  | { type: 'RESET' };

export interface Result {
  pieceCount: number;
  startedAtMs: number;
  endedAtMs: number;
  elapsedMs: number;
  stars: 1 | 2 | 3 | 4 | 5;
  score: number;
}

export interface RecordEntry {
  id: string;              // uuid
  dateIso: string;
  pieceCount: number;
  elapsedMs: number;
  stars: 1 | 2 | 3 | 4 | 5;
  score: number;
}
```

### 상태 머신

```
idle ──INIT──> idle ──START──> playing ──PAUSE──> paused
                                  │                  │
                                  │                  └─RESUME→ playing
                                  │
                                  └──(all locked)──> COMPLETE → completed
                                                       │
                                                       └─RESET→ idle
```

`reducer`는 `MOVE_PIECE`/`ROTATE_PIECE`/`LOCK_PIECE`를 처리하면서, `LOCK_PIECE`로 `lockedCount`가 `rows*cols`에 도달하면 자동으로 `COMPLETE` 트랜지션.

---

## 6. 핵심 알고리즘

### 6.1 격자 결정 (자동 비율 매칭)

이미지의 `width/height` 비율과 사용자가 선택한 총 피스 수로 격자를 결정.

```typescript
// game/grid.ts
function computeGrid(imageW: number, imageH: number, totalPieces: number): {rows: number, cols: number} {
  const aspect = imageW / imageH;
  // cols * rows ≈ totalPieces 가 되도록 aspect에 비례 분배
  // cols = round(sqrt(totalPieces * aspect)), rows = round(totalPieces / cols)
  // 그 후 cols*rows가 totalPieces에 가장 가깝게 미세 조정
}
```

각 프리셋(12/30/60/100)에 대해 가로/세로 이미지 비율을 모두 처리.
예: 100 + 가로 16:9 이미지 → 12×8 (96) 또는 13×8 (104). 가까운 쪽 선택, 실제 표시는 "약 100피스".

### 6.2 직소 모양 생성 (시드 결정)

각 내부 변(인접 피스 사이)에 대해 `tab`/`slot` 중 하나를 결정. 같은 변을 공유하는 두 피스는 서로 반대 종류.

```typescript
// 시드 PRNG로 각 내부 변에 0/1 할당
// 외곽 변은 항상 'flat'
// 피스 (r, c)의 top edge:
//   r == 0 → 'flat'
//   else  → 위 피스 (r-1, c)의 bottom edge의 반대
// 피스 (r, c)의 left edge:
//   c == 0 → 'flat'
//   else  → 왼쪽 피스 (r, c-1)의 right edge의 반대
// 피스 (r, c)의 bottom, right는 자유롭게 시드 PRNG로 결정
```

### 6.3 피스 SVG/Konva 경로 생성

피스 크기 `w × h`, 변 종류 4개로부터 path 생성:

```
M 0 0
 → top edge: drawEdge(edges.top, w, horizontal)
 → right edge: drawEdge(edges.right, h, vertical)
 → bottom edge: drawEdge(edges.bottom, w, horizontal-reverse)
 → left edge: drawEdge(edges.left, h, vertical-reverse)
Z
```

`drawEdge`는 종류에 따라:
- `flat`: 직선 `L w 0`
- `tab` / `slot`: 변 중앙에 베지어로 그린 knob (밖으로 / 안으로). 표준 knob 크기는 변 길이의 약 25%.

이렇게 만든 path를 Konva.Shape의 `sceneFunc`에서 그리고, 이미지를 클립해 사용.

```typescript
// components/puzzle/Piece.tsx 핵심
<Shape
  sceneFunc={(ctx, shape) => {
    drawPiecePath(ctx, piece, pieceWidth, pieceHeight);
    ctx.clip();
    ctx.drawImage(image, sourceX, sourceY, pieceWidth, pieceHeight, ...);
    ctx.strokeShape(shape);
  }}
/>
```

knob 영역까지 클립에 포함시키기 위해 path 좌표는 음수/초과 좌표도 포함 (knob는 피스 경계 밖으로 튀어나옴).

### 6.4 흡착 (Snap to Slot)

피스 드래그 종료 시:

```typescript
function trySnap(piece: Piece, puzzle: Puzzle): boolean {
  if (piece.rotation !== 0) return false;
  const target = {
    x: puzzle.boardOriginX + piece.col * puzzle.pieceWidth,
    y: puzzle.boardOriginY + piece.row * puzzle.pieceHeight,
  };
  const dx = piece.x - target.x;
  const dy = piece.y - target.y;
  return Math.hypot(dx, dy) <= SNAP_THRESHOLD; // 약 24px
}
```

스냅 성공 시 reducer에 `LOCK_PIECE` 디스패치. 컴포넌트는 위치를 target에 짧은 트윈으로 정렬. 잠긴 피스는 더이상 드래그/회전 불가.

### 6.5 점수 (등급제)

```typescript
// game/score.ts
const BASE_SEC_PER_PIECE = 5;

function computeStars(elapsedMs: number, pieceCount: number): 1|2|3|4|5 {
  const baselineMs = pieceCount * BASE_SEC_PER_PIECE * 1000;
  const ratio = elapsedMs / baselineMs;
  if (ratio <= 0.5) return 5;
  if (ratio <= 0.8) return 4;
  if (ratio <= 1.2) return 3;
  if (ratio <= 2.0) return 2;
  return 1;
}

function computeScore(stars: number, pieceCount: number): number {
  return stars * 1000 * pieceCount;
}
```

예: 60피스, 5분(300s) 완료 → baseline 300s → ratio 1.0 → ★3 → 점수 180,000.

### 6.6 초기 피스 배치

작업대(보드 외 영역)에 무작위로 흩뿌림. 보드와 겹치지 않도록 좌/우/상/하 4영역에 균등 분배. 시드 PRNG로 재현 가능.

```typescript
// 4영역: 좌, 우, 상, 하 — 보드 주변 마진 영역
// 각 피스를 영역들에 순환 분배, 영역 내 위치는 PRNG로 결정
// 회전: PRNG로 0/90/180/270 중 선택 (시작 시 100% 비회전이 아니도록)
```

---

## 7. 이미지 처리

### 7.1 업로드 검증

```typescript
// utils/image.ts
async function validateAndPrepareImage(file: File): Promise<{
  ok: boolean;
  error?: string;
  dataUrl?: string;
  width?: number;
  height?: number;
}>
```

검사:
- 포맷: `image/jpeg`, `image/png`, `image/webp` 만 허용. HEIC는 거부 + 안내.
- 크기: ≤ 10 MB.
- 해상도: 최소 600×600. 그 이하면 거부.

### 7.2 리사이즈

긴 변이 2000px를 초과하면 클라이언트에서 비율 유지하며 축소. canvas로 변환 후 dataURL(JPEG quality 0.92).

### 7.3 격자 비율 표시

Config 페이지에서 이미지 미리보기 위에 격자 오버레이 표시: `cols × rows` (예: "12 × 8 ≈ 100피스").

---

## 8. 영구 저장 (localStorage)

### 8.1 스키마

```typescript
// storage/records.ts
const STORAGE_KEY = 'puzzle.records.v1';

interface StorageDocV1 {
  version: 1;
  records: RecordEntry[];   // 최신순 정렬
}
```

최대 50개 유지 (그 이상은 오래된 순으로 삭제). 50개에서 평균 ~200 byte → 약 10KB로 안전.

### 8.2 API

```typescript
export const recordsStore = {
  load(): RecordEntry[],
  save(entry: RecordEntry): void,
  clear(): void,
};
```

### 8.3 마이그레이션

`version` 필드 기반. 미래 스키마 변경 시 `STORAGE_KEY_V2` 키로 변경 + migrate.

### 8.4 에러 처리

- QuotaExceededError → 토스트 + 오래된 기록 자동 삭제 후 재시도.
- 잘못된 JSON → 빈 배열로 fallback + 콘솔 경고.

---

## 9. 에러 처리

| 시나리오 | 대응 |
|---|---|
| 잘못된 파일 포맷 | 인라인 에러 메시지, 홈에 머무름 |
| HEIC 업로드 | "iPhone 사진은 JPG로 변환 후 업로드해주세요" 안내 |
| 이미지 너무 작음 | "최소 600×600 이상 이미지를 사용해주세요" |
| 이미지 디코드 실패 | "이미지를 불러올 수 없습니다. 다른 파일을 시도해주세요." |
| localStorage 가득 | 자동 삭제 + 토스트 |
| Konva 렌더 오류 | ErrorBoundary로 잡고 "다시 시작" 버튼 표시 |
| 새로고침 시도 | beforeunload 다이얼로그 |

---

## 10. 테스트 전략

### 10.1 단위 테스트 (Vitest)

`game/` 모듈 전부 — 순수 함수만 모여 있어서 100% 커버리지 목표:

- `geometry.test.ts`: knob 베지어 path 생성, 인접 피스 변 짝 일치성.
- `grid.test.ts`: 다양한 비율 이미지에서 격자 결정.
- `snap.test.ts`: 거리/회전 조건에 따른 스냅 판정.
- `score.test.ts`: 별 등급 경계값, 점수 계산.
- `puzzle.test.ts`: 시드가 같으면 같은 퍼즐 (결정론).

### 10.2 컴포넌트 테스트

- `Timer.test.tsx`: 시작/일시정지/재개.
- `StarRating.test.tsx`: 별 개수 렌더.
- `RecordsList.test.tsx`: 빈 상태 / 여러 기록 렌더.
- `ImageUploader.test.tsx`: 검증 실패 시 에러 표시.

### 10.3 통합/수동 테스트

E2E는 MVP에서 제외. 다음 항목은 수동 체크리스트로:
- 4가지 프리셋 모두에서 시작-완료 가능한가
- 회전 후 흡착 차단 (90°/180°/270° 상태에서 정답 위치에 가도 잠금 X)
- 새로고침 다이얼로그
- localStorage 50개 초과 시 자동 삭제
- 다양한 비율 이미지(세로/가로/정사각)

---

## 11. 구현 순서 (단계별)

1. **부트스트랩** — Vite + React + TS + Konva + ESLint/Prettier 설정.
2. **`game/` 코어** — types, grid, geometry, snap, score (테스트와 함께).
3. **`storage/` + `utils/`** — image, records, random.
4. **컨텍스트 & 리듀서** — GameContext, usePuzzleReducer, useTimer, useRecords.
5. **공통 컴포넌트** — Button, ErrorBoundary, StarRating.
6. **HomePage** — ImageUploader + RecordsList.
7. **ConfigPage** — 이미지 미리보기 + PresetSelector.
8. **PlayPage** — PuzzleStage(Konva) + Piece + 드래그/회전/흡착 + HUD.
9. **ResultPage** — 점수 표시 + 자동 저장 + 액션 버튼.
10. **라우팅 + 가드** — App.tsx에서 라우트 연결.
11. **스타일 다듬기** — global.css/theme.css, 다크 테마.
12. **수동 테스트** — 위 체크리스트 4가지 비율 이미지로 4가지 프리셋 모두 확인.
13. **빌드 검증** — `vite build` 통과 + 정적 미리보기.

---

## 12. 위험 요소와 완화

| 위험 | 영향 | 완화 |
|---|---|---|
| 100피스에서 드래그 끊김 | UX 치명적 | Konva의 캐싱 사용. Piece 컴포넌트 memo. 드래그 중 다른 피스 리렌더 X. |
| 클립 + knob의 좌표 어긋남 | 그래픽 깨짐 | 단위 테스트에서 path 좌표 검증. 격자 경계에 디버그 윤곽선 토글. |
| 시드 PRNG 미일치 | 같은 퍼즐 재현 불가 (디버깅 방해) | mulberry32 같은 결정적 PRNG 사용. 시드는 puzzle.id에 저장. |
| 대용량 이미지 → 메모리 폭주 | 브라우저 다운 | 업로드 시 즉시 2000px max로 리사이즈. |
| localStorage 손상 | 기록 분실 | JSON.parse 실패 시 빈 배열 fallback. |

---

## 부록 A: 후속 단계 로드맵 (참고용)

본 스펙 범위는 1단계 MVP뿐이며, 다음 단계들은 별도 스펙으로 작성:

| 단계 | 범위 | 의존성 |
|---|---|---|
| **2** | Google OAuth + 익명/회원 일일 랭킹 | 백엔드 도입 (Node/Hono 등), DB (PostgreSQL) |
| **3** | 어드민 패널 (회원/이미지/카테고리 관리) | 2 |
| **4** | 1:1 실시간 시합 (베팅 없음) | 2, WebSocket (Socket.io 등) |
| **5** | 도토리(가상화폐) + 결제 PG 연동 + 베팅 | 4, **법적 검토 필수** (게임산업법) |

베팅 모델은 법적으로 민감하므로, 5단계 진입 전 변호사 자문 필요.

---

## 부록 B: 수익 모델 가설 (참고용, MVP에는 직접 영향 없음)

1. **기본 무료 + 광고** — 솔로 플레이는 광고로 운영 (Google AdSense).
2. **프리미엄 멤버십** — 광고 제거, 더 많은 이미지 라이브러리, 시합 우선 매칭.
3. **도토리 판매 마진** — 5단계 베팅 도입 시. 판매가의 일부를 플랫폼 수익으로 (시합 수수료 형태).
4. **사용자 이미지 → 인쇄 굿즈 연계** — 좋아하는 이미지로 실제 직소 퍼즐 인쇄 주문 (외주 인쇄 업체 제휴).

MVP는 수익화 기능 0이며, 검증 후 단계별 도입.
