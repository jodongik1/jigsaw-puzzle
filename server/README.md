# Puzzle Server

Puzzle 백엔드. Hono + Drizzle + Postgres.

전체 셋업 안내는 [상위 README](../README.md) 참고.

## API 요약

### 인증

- `POST /api/v1/auth/anonymous` — 익명 사용자 생성/취득. body: `{ deviceId }`
- `GET /api/v1/auth/google?return_to=/` — Google OAuth 시작
- `GET /api/v1/auth/google/callback` — Google 콜백
- `POST /api/v1/auth/logout` — 세션 종료

### 사용자

- `GET /api/v1/me` — 현재 사용자 정보 (401 if no session)

### 게임

- `POST /api/v1/games` — 게임 결과 제출. body: `{ pieceCount, elapsedMs }`. 서버가 stars/score 재계산.

### 랭킹

- `GET /api/v1/rankings/daily?pieceCount=60&limit=50` — 오늘의 랭킹
- `GET /api/v1/rankings/me?pieceCount=60` — 내 오늘 베스트 + 순위

## 환경 변수

`.env.example` 참고. 필수: `DATABASE_URL`, `JWT_SECRET`. 선택: Google OAuth 3종 (비우면 익명만 동작).

## 마이그레이션

- 스키마 정의: `src/db/schema.ts`
- 마이그레이션 생성: `npm run db:generate -- --name <설명>`
- 마이그레이션 적용: `npm run db:migrate`

## 부정행위 차단

- 모든 시간/점수는 서버에서 결정 (클라이언트 값 신뢰 X).
- 피스당 0.3초 미만 → 400 거부.
- 같은 사용자가 동일 (날짜, 피스수)에 50개 초과 게임은 가장 오래된 것부터 자동 삭제.
- 일일 랭킹 날짜는 **KST(Asia/Seoul) 자정 기준**.
