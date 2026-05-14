# Puzzle Game — 2단계 디자인 (인증 + 일일 랭킹)

**날짜**: 2026-05-15
**범위**: 2단계 — Google OAuth + 익명 사용자 + 일일 랭킹 + 백엔드 도입
**전제**: 1단계 MVP 완료

---

## 1. 목표와 비목표

### 목표

- Google 계정으로 로그인 가능.
- 로그인 없이도 익명으로 플레이 & 랭킹 참여 가능 (장기적으로 회원 전환 유도).
- 게임 완료 시 자동으로 서버에 결과 전송.
- 피스 수별(12/30/60/100) **오늘의 랭킹** 조회 가능.
- 내가 오늘 어떤 위치에 있는지 확인 가능.
- 로컬 기록은 그대로 유지 (오프라인 대비).
- 이메일/비밀번호 회원가입은 **나중에** — Google OAuth 하나로 시작.

### 비목표 (2단계에서 제외)

- 전체 기간 랭킹 (오늘만).
- 친구/팔로우.
- 알림 (이메일/푸시).
- 사용자 프로필 편집 UI (자동 닉네임만).
- 어드민 패널 (3단계).
- 멀티플레이/시합 (4단계).
- 결제/도토리 (5단계).

---

## 2. 기술 스택

| 영역 | 선택 | 이유 |
|---|---|---|
| 런타임 | Node.js 20+ | 안정적, 도입 비용 낮음 |
| 백엔드 프레임워크 | **Hono** | 빠름, TypeScript 친화, 작은 의존성 |
| 라우팅 | Hono 내장 | |
| ORM | **Drizzle ORM** | TypeScript 타입 안전, 마이그레이션 도구 |
| DB | **PostgreSQL** | 표준, Postgres ↔ Drizzle 궁합 좋음 |
| 로컬 DB | **Docker Compose** | 로컬 개발 단순화 |
| 인증 | Google OAuth 2.0 직접 구현 (Hono OAuth 미들웨어 사용) | 외부 SaaS 의존성 회피 |
| 세션 | **HMAC 서명된 JWT** + **httpOnly Cookie** | 표준, XSS 방어 |
| HTTP 클라이언트 (FE) | `fetch` + 가벼운 래퍼 | 외부 라이브러리 불필요 |
| 테스트 | Vitest | FE와 동일 |

> 이유 요약: Hono는 최근 가장 빠르게 성장하는 TypeScript 백엔드 프레임워크. Drizzle은 Prisma 대비 가벼우면서도 타입 안전. PostgreSQL은 검증된 선택.

### 호스팅 (참고)

- **백엔드**: Fly.io 또는 Railway (저렴, Node 직접 실행). Cloudflare Workers는 OAuth 콜백 + Postgres 연결 셋업이 복잡해서 1차 후보 아님.
- **DB**: Neon (Postgres 서버리스, 무료 티어 풍부) 추천.
- 본 spec은 로컬 개발 환경까지만 완성. 실제 배포는 README 가이드만 제공.

---

## 3. 프로젝트 구조 변화

기존 구조를 유지하면서 새 디렉토리만 추가:

```
puzzle/
├── src/                        # 1단계 프론트엔드 (그대로)
├── server/                     # 2단계: 백엔드 (신규)
│   ├── package.json
│   ├── tsconfig.json
│   ├── drizzle.config.ts
│   ├── docker-compose.yml
│   ├── .env.example
│   ├── src/
│   │   ├── index.ts            # 진입점
│   │   ├── app.ts              # Hono 앱 + 라우트 마운트
│   │   ├── env.ts              # 환경변수 파싱/검증
│   │   ├── db/
│   │   │   ├── schema.ts       # Drizzle 테이블 정의
│   │   │   ├── client.ts       # pg pool + Drizzle 클라이언트
│   │   │   └── migrations/     # SQL 마이그레이션
│   │   ├── routes/
│   │   │   ├── auth.ts
│   │   │   ├── me.ts
│   │   │   ├── games.ts
│   │   │   └── rankings.ts
│   │   ├── middleware/
│   │   │   └── auth.ts         # JWT 쿠키 파싱 → context.user
│   │   ├── lib/
│   │   │   ├── jwt.ts
│   │   │   ├── google.ts       # OAuth 코드 교환
│   │   │   ├── nickname.ts     # 익명 닉네임 생성
│   │   │   └── kst.ts          # KST 일일 랭킹 기준 시각
│   │   └── tests/              # Vitest
│   │       ├── ranking.test.ts
│   │       └── api.test.ts
│   └── README.md
└── shared/                     # 양쪽이 import (신규)
    └── api-types.ts            # API 요청/응답 타입
```

### 공유 타입 import 경로

- 프론트엔드: `import { ApiGame } from '../../shared/api-types'`  
- 백엔드: `import { ApiGame } from '../../../shared/api-types'`

각 tsconfig에 `shared/`를 include하도록 추가.

---

## 4. 데이터 모델 (DB)

```typescript
// server/src/db/schema.ts
import { pgTable, uuid, text, timestamp, integer, smallint, boolean, index } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  googleSub: text('google_sub').unique(),     // null이면 익명
  email: text('email'),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url'),
  isAnonymous: boolean('is_anonymous').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const games = pgTable(
  'games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    pieceCount: integer('piece_count').notNull(),
    elapsedMs: integer('elapsed_ms').notNull(),
    stars: smallint('stars').notNull(),
    score: integer('score').notNull(),
    playedAt: timestamp('played_at').notNull().defaultNow(),
    rankingDate: text('ranking_date').notNull(),  // KST 기준 YYYY-MM-DD (인덱스용)
  },
  (t) => ({
    rankingIdx: index('games_ranking_idx').on(t.rankingDate, t.pieceCount, t.score),
    userIdx: index('games_user_idx').on(t.userId, t.playedAt),
  }),
);
```

### `rankingDate` 필드

- 클라이언트 시각 무시. 서버에서 `Asia/Seoul`(KST) 기준 "오늘 날짜"로 결정.
- 일일 랭킹 쿼리에 인덱스 활용 (`WHERE ranking_date = ? AND piece_count = ?`).
- 매일 자정(KST) 기준 자동으로 새 날짜로 분리.

### 점수 산정 (서버 측 검증)

- 클라이언트가 제출한 `elapsedMs`, `pieceCount`로 서버가 별/점수 재계산.
- 클라이언트가 보낸 `stars`/`score`는 무시(또는 검증용으로 비교만).
- 1단계의 `game/score.ts` 로직을 백엔드에도 복제 (지금은 단순 함수라 복제가 낫고, 나중에 shared로 옮길 수 있음).
- 명백한 부정(예: 100피스를 1초만에 완료) 거부 — 피스당 최소 0.3초 미만이면 reject.

---

## 5. API 설계

베이스 경로: `/api/v1`

### 인증

#### `POST /api/v1/auth/anonymous`
익명 사용자 생성/취득. 클라이언트가 첫 방문 시 호출.

요청:
```json
{ "deviceId": "uuid-from-localStorage" }
```
응답: 세션 쿠키 설정 + JSON
```json
{ "user": { "id": "...", "displayName": "고래#3421", "isAnonymous": true } }
```

#### `GET /api/v1/auth/google`
OAuth 시작. 서버가 Google 인증 URL로 302 리다이렉트.

쿼리: `?return_to=/` (로그인 후 리턴 경로, 기본값 `/`)

#### `GET /api/v1/auth/google/callback`
Google이 콜백. `code`로 액세스토큰 교환 → 프로필 조회 → 사용자 upsert → 세션 쿠키 설정 → 프론트로 302.

기존 익명 세션이 있으면 **익명 사용자의 기록을 회원 사용자로 병합** (UPDATE games SET user_id = newId WHERE user_id = anonId; DELETE anon user).

#### `POST /api/v1/auth/logout`
세션 쿠키 삭제.

### 사용자

#### `GET /api/v1/me`
현재 세션의 사용자 정보. 없으면 401.

```json
{
  "user": {
    "id": "...",
    "displayName": "홍길동",
    "avatarUrl": "https://...",
    "isAnonymous": false
  }
}
```

### 게임

#### `POST /api/v1/games`
게임 결과 제출. 세션 필수.

요청:
```json
{
  "pieceCount": 60,
  "elapsedMs": 245000
}
```
서버 처리: stars/score 재계산, `rankingDate` = today(KST), 저장.

응답:
```json
{
  "game": {
    "id": "...",
    "pieceCount": 60,
    "elapsedMs": 245000,
    "stars": 4,
    "score": 240000,
    "rankingDate": "2026-05-15",
    "playedAt": "2026-05-15T13:42:00Z"
  },
  "todayRank": { "rank": 12, "total": 47 }
}
```

### 랭킹

#### `GET /api/v1/rankings/daily?pieceCount=60&limit=50`
오늘의 랭킹 (상위 N명).

응답:
```json
{
  "date": "2026-05-15",
  "pieceCount": 60,
  "entries": [
    { "rank": 1, "displayName": "토끼#1245", "stars": 5, "score": 300000, "elapsedMs": 142000 },
    ...
  ]
}
```

#### `GET /api/v1/rankings/me?pieceCount=60`
내 오늘 베스트와 순위.

```json
{
  "date": "2026-05-15",
  "pieceCount": 60,
  "myBest": { "rank": 12, "score": 240000, "elapsedMs": 245000, "stars": 4 },
  "total": 47
}
```

---

## 6. 인증/세션 흐름

### 세션 토큰 (JWT)

페이로드: `{ uid: <user.id>, anon: true|false, iat, exp }`
서명: HMAC-SHA256 (`JWT_SECRET` 환경변수)
유효기간: 30일
저장: `Set-Cookie: session=<jwt>; HttpOnly; Secure; SameSite=Lax; Path=/`

### 익명 부트스트랩

- 클라이언트가 `puzzle.deviceId` 키로 UUID를 localStorage에 저장.
- 첫 방문 시 자동으로 `POST /auth/anonymous` 호출 → 익명 user 생성 + 세션 발급.
- 이후 모든 요청은 쿠키로 인증.

### Google OAuth 흐름

1. 사용자가 "Google로 로그인" 클릭 → `GET /auth/google?return_to=/` 로 이동
2. 서버가 `state`(CSRF 토큰)와 `code_verifier`(PKCE) 생성 → httpOnly 쿠키에 저장 → Google authorize URL로 302
3. Google이 `/auth/google/callback?code=...&state=...` 콜백
4. 서버가:
   - state 검증
   - code → access_token 교환 (PKCE)
   - access_token → 프로필 조회
   - user upsert (`google_sub` 기준)
   - 기존 익명 세션 있으면 게임 기록 마이그레이션
   - 새 세션 쿠키 발급
5. `return_to` 경로로 302

### CORS

- 프론트엔드와 백엔드가 같은 origin이면 불필요.
- 다른 origin(예: `web.example.com` ↔ `api.example.com`)이면 CORS + `credentials: 'include'` 필요. 로컬 개발에선 Vite proxy로 동일 origin처럼 처리.

---

## 7. 익명 닉네임 생성

- 형식: `{동물}#{1000-9999}` (예: "고래#1234", "토끼#7892")
- 생성 시 충돌 검사 없이 단순 랜덤 — 충돌은 사용자 식별엔 영향 없음(내부는 UUID).
- 한국어 동물 목록 20-30개 (예: "고양이", "강아지", "토끼", "고래", "거북이", ...).

---

## 8. 프론트엔드 변경

### 새 컨텍스트 / 훅

- `AuthContext` — 현재 사용자 정보, 로그인/로그아웃 액션.
- `useAuth()` — context 접근.
- 앱 진입 시 `bootstrap()` 함수가:
  1. `GET /api/v1/me` 시도
  2. 401이면 deviceId 확보 → `POST /api/v1/auth/anonymous`
  3. 사용자 정보 컨텍스트에 저장

### 새 페이지

- `/login` — 로그인 페이지 (Google 버튼만)
- `/rankings` — 일일 랭킹 페이지 (피스 수 탭)

### 기존 페이지 변경

- **HomePage**: 헤더에 사용자 표시 + "랭킹 보기" 버튼 추가
- **ResultPage**: 완료 시 자동으로 `POST /games` 호출, 응답의 `todayRank`를 화면에 표시 ("오늘 60피스 랭킹: 12위 / 47명")

### API 클라이언트

`src/api/client.ts`:
- `fetch` 기반 가벼운 래퍼
- 기본 옵션 `credentials: 'include'`
- 응답 JSON 파싱 + 에러 throw
- 401 시 자동 익명 세션 부트스트랩 시도

### LocalStorage와 서버 동기화

- 게임 완료 시 **둘 다 저장** (localStorage + 서버)
- 서버 저장이 실패해도 게임은 완료된 것으로 처리 (오프라인 친화)
- 랭킹 페이지는 서버 데이터만 보여줌

---

## 9. 환경 변수

`.env.example`:

```
# Server
NODE_ENV=development
PORT=3000

# Frontend URL (CORS, OAuth return)
WEB_BASE_URL=http://localhost:5173

# Postgres
DATABASE_URL=postgresql://puzzle:puzzle@localhost:5432/puzzle_dev

# Auth
JWT_SECRET=replace-with-32+-random-chars
SESSION_COOKIE_NAME=session
SESSION_DAYS=30

# Google OAuth
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_REDIRECT_URL=http://localhost:3000/api/v1/auth/google/callback
```

부팅 시 `env.ts`가 모든 필수 변수 검증. 누락 시 명확한 에러 메시지 + 즉시 종료.

---

## 10. 로컬 개발 워크플로

```bash
# 1. Postgres 띄우기
cd server && docker compose up -d

# 2. DB 마이그레이션
cd server && npm run db:migrate

# 3. 백엔드 dev 서버
cd server && npm run dev    # http://localhost:3000

# 4. (다른 터미널) 프론트엔드 dev 서버
npm run dev                 # http://localhost:5173 (이미 띄워둠)
```

Vite의 `server.proxy` 설정으로 `/api/*` 요청을 `http://localhost:3000`으로 프록시 → 같은 origin 효과.

---

## 11. 테스트 전략

### 백엔드 단위 테스트

- `kst.ts`: KST 기준 날짜 계산 (자정 경계).
- `nickname.ts`: 닉네임 생성 형식.
- `jwt.ts`: 토큰 발행/검증, 만료.
- `lib/score.ts`: 1단계와 동일한 점수 함수 (복제) 검증.

### 백엔드 통합 테스트

- Postgres 컨테이너 또는 `pglite` 인-메모리.
- API 시나리오:
  1. 익명 세션 부트스트랩 → `/me` → 게임 제출 → 랭킹 조회
  2. 익명으로 게임 1번 → Google 로그인 (mock) → 이전 게임이 회원에게 병합되었는지 확인
  3. 음수/터무니없이 빠른 시간 → 거부
  4. 다른 날짜의 게임은 오늘 랭킹에 없어야 함

본 단계에서는 Google API 자체는 mock 처리.

### 프론트엔드 테스트

- `AuthContext` 부트스트랩 (401 fallback → anonymous)
- API 클라이언트 에러 처리
- 랭킹 리스트 렌더

---

## 12. 구현 순서

1. **shared/api-types.ts** 작성 (API 계약 먼저)
2. **server/ 부트스트랩** — package.json, tsconfig, Hono, env, docker-compose
3. **DB 스키마 + 마이그레이션** — Drizzle 정의, 첫 마이그레이션 적용
4. **JWT + 세션 미들웨어**
5. **인증 라우트** — 익명 부트스트랩 → /me → Google OAuth 콜백 → 마이그레이션
6. **게임 + 랭킹 라우트**
7. **백엔드 테스트**
8. **프론트엔드 API 클라이언트**
9. **AuthContext + 앱 부트스트랩**
10. **HomePage 헤더 + ResultPage 자동 제출**
11. **랭킹 페이지**
12. **로컬 풀스택 동작 검증**
13. **README 배포 가이드 작성**

---

## 13. 위험 요소와 완화

| 위험 | 영향 | 완화 |
|---|---|---|
| Google OAuth 비밀번호/redirect URI 셋업 실수 | 로그인 불가 | `.env.example` 명확화. README에 Google Cloud Console 단계별 안내. |
| 익명 사용자 폭증 → DB 부하 | DB 비용 ↑ | `users.is_anonymous = true AND last_played_at < now() - 30 days` 정기 청소 (3단계 어드민에서 처리). |
| 클라이언트 시간 위조 | 부정 랭킹 | 모든 시간/날짜는 서버에서 결정. 클라이언트의 시간 정보 신뢰 안 함. |
| 너무 빠른 게임 제출 (부정) | 랭킹 왜곡 | 피스당 0.3초 미만은 reject. |
| 새벽 0시 직전/직후 → 어느 날짜? | 사용자 혼란 | 게임 **완료 시각** 기준 KST 날짜. 시작 시점이 어제여도 종료가 오늘이면 오늘 랭킹에 포함. |
| Hono + Node.js 외부 OAuth 실패 (네트워크) | 로그인 불가 | 명확한 에러 메시지, 재시도 가이드. |
| localStorage와 서버 기록 불일치 | 혼란 | 우선순위: **랭킹은 서버**, **개인 기록은 localStorage**(오프라인 친화). |

---

## 14. 비-목표 항목 명시 (스코프 보호)

이 단계에서는 다음을 만들지 **않습니다**:

- 이메일/비밀번호 가입
- 프로필 편집 (닉네임/아바타 변경)
- 비밀번호 찾기 / 계정 통합 / 계정 삭제 UI
- 전체 기간 랭킹 / 주간 랭킹 / 카테고리 별 랭킹 외 다른 통계
- 친구/팔로우 / 댓글 / 좋아요
- 푸시/이메일 알림
- 이미지 라이브러리 (3단계)
- 멀티플레이/시합 (4단계)
- 도토리/결제/베팅 (5단계)

이들은 모두 후속 단계의 별도 spec 대상.
