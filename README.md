# 직소 퍼즐 (Puzzle)

웹 기반 직소 퍼즐 게임. 사용자가 자신의 이미지를 업로드해서 클래식 직소 모양으로 풀고, 일일 랭킹에 참여할 수 있다.

## 단계 상태

- ✅ **1단계 MVP** — 솔로 플레이, 로컬 저장
- ✅ **1.5단계 UX 보강** — 모바일/오토세이브/힌트/펜널티/팬줌/자유회전/클러스터링
- ✅ **2단계 인증 + 일일 랭킹** — Google OAuth, 익명 사용자, 일일 랭킹
- ✅ **3단계 어드민 + 라이브러리** — 어드민, 이미지 공유/좋아요, 이미지별 베스트
- ✅ **3.5단계 큐레이션 + 검색** — 카테고리/해쉬태그/즐겨찾기/온보딩/홈 큐레이션
- ✅ **Google Photos 연동** — Google 포토에서 사진 직접 가져오기
- ⬜ 4단계 1:1 실시간 시합
- ⬜ 5단계 도토리 + 결제 + 베팅 (법적 검토 필요)

> 각 단계 디자인 문서는 `docs/superpowers/specs/`에 위치.

## 구조

```
puzzle/
├── src/                 프론트엔드 (React + Vite + Konva)
├── server/              백엔드 (Hono + Drizzle + Postgres)
├── shared/              FE/BE 공유 타입
└── docs/superpowers/specs/   단계별 설계 문서
```

## 로컬 실행 (전체 스택)

### 사전 준비

- Node.js 20+
- Docker (Postgres 컨테이너용) **또는** 다른 방식으로 띄운 PostgreSQL 16+

### 1. Postgres 띄우기

#### 옵션 A: docker compose (compose 플러그인이 있을 때)

```bash
cd server
docker compose up -d
```

#### 옵션 B: docker run (compose 플러그인이 없을 때)

```bash
docker run -d --name puzzle-postgres \
  -e POSTGRES_USER=puzzle \
  -e POSTGRES_PASSWORD=puzzle \
  -e POSTGRES_DB=puzzle_dev \
  -p 5432:5432 \
  postgres:16-alpine
```

#### 옵션 C: Colima 사용자

`/var/run/docker.sock`이 없을 수 있다. 환경변수로 소켓 지정:

```bash
export DOCKER_HOST=unix:///Users/$USER/.colima/default/docker.sock
# 이후 위의 docker run 명령 그대로 사용
```

### 2. 환경 변수 설정

```bash
cd server
cp .env.example .env
# .env 열어서 JWT_SECRET을 충분히 긴 랜덤 값으로 변경 (예: `openssl rand -base64 48`)
```

Google 로그인을 쓰려면 [Google Cloud Console](https://console.cloud.google.com/apis/credentials)에서 OAuth 2.0 클라이언트 ID 생성 후 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URL` 설정. **비워두면 익명 모드만 동작한다.**

#### Google Photos 가져오기 (선택 기능)

라이브러리/어드민 업로드에서 "📷 Google 포토에서 가져오기" 기능을 사용하려면 추가 설정이 필요합니다.

> ⚠️ **2025-03-31** 부로 Google이 Photos Library API의 `photoslibrary.readonly` 스코프를 신규/미검증 앱에 차단했습니다. 본 프로젝트는 이를 대체하는 **Google Photos Picker API**로 마이그레이션됐습니다. 사용자가 Google이 호스팅하는 Picker UI에서 직접 사진을 선택하면, 앱이 그 사진만 접근할 수 있습니다.

1. **루트 `.env` 파일 생성** (프론트엔드용):
   ```bash
   cp .env.example .env
   # VITE_GOOGLE_CLIENT_ID=... 에 server/.env의 GOOGLE_CLIENT_ID와 동일한 값 입력
   ```
   (Vite는 `VITE_` prefix가 있는 환경변수만 브라우저에 노출합니다)

2. **Google Cloud Console 설정** — Picker API 기준:
   - [API Library](https://console.cloud.google.com/apis/library) → **"Photos Picker API"** 검색 → **Enable**
     - (참고: "Photos Library API"가 아닌 "**Photos Picker API**" 임. 둘 다 enable 되어 있어도 무방)
   - [OAuth consent screen](https://console.cloud.google.com/apis/credentials/consent) → **Data Access** → "Add or remove scopes" →  
     `https://www.googleapis.com/auth/photospicker.mediaitems.readonly` 추가
     - (이전 `photoslibrary.readonly` 스코프가 추가돼 있더라도 사용 안 됨 — Picker용 스코프만 필요)
   - 앱이 "Testing" 상태인 경우 OAuth consent screen → "Test users"에 본인 이메일 추가
   - 운영 배포 시 Google 앱 검증(verification) 필요

3. **사용 흐름**:
   - "📷 Google 포토에서 가져오기" 클릭 → 권한 팝업
   - **Google이 호스팅하는 Picker 페이지**가 별도 팝업으로 열림
   - 그 팝업에서 사진 선택 → 자동으로 우리 모달에 선택 결과 표시
   - 어드민 모드면 카테고리/태그/공식 등록 입력 가능
   - "N장 가져오기" → 백엔드가 다운로드 후 라이브러리에 저장

### 3. DB 마이그레이션

```bash
cd server
npm install
npm run db:migrate
```

### 4. 백엔드 + 프론트엔드 동시 실행

터미널 두 개 필요.

```bash
# 터미널 1: 백엔드
cd server
npm run dev    # http://localhost:3000

# 터미널 2: 프론트엔드
npm install   # (한 번만)
npm run dev    # http://localhost:5173
```

브라우저에서 http://localhost:5173 열기.

## 명령어 요약

### 루트 (프론트엔드)

```bash
npm run dev          # Vite dev server
npm run build        # 프로덕션 빌드 (dist/)
npm run test         # 단위 테스트 (game/ 모듈)
npm run typecheck    # TS 타입 체크
npm run lint         # ESLint
```

### server/

```bash
npm run dev          # tsx watch
npm run build        # tsc → dist/
npm start            # node dist/index.js
npm run test         # vitest (단위 테스트)
npm run db:generate  # drizzle-kit 으로 마이그레이션 생성
npm run db:migrate   # 마이그레이션 적용
npm run db:push      # 스키마 직접 푸시 (개발용)
npm run db:studio    # Drizzle Studio UI
```

## 테스트 현황

| 영역 | 테스트 수 | 상태 |
|---|---|---|
| 프론트엔드 (game/ 모듈) | 33 | ✅ 통과 |
| 백엔드 (단위) | 21 | ✅ 통과 |
| 백엔드 (DB 통합) | — | ⚠️ 미구현 (수동 검증 완료) |

DB 통합 테스트는 pglite 기반으로 추후 추가 예정. 현재는 단위 테스트 + 수동 E2E 검증으로 보강.

## 배포 (참고)

### 백엔드

- **Fly.io** 또는 **Railway**: Node.js 기반, `npm run build && npm start` 가능. 환경변수 셋업 필요.
- **Cloudflare Workers**: 가능하지만 Hono와 호환되는 DB 어댑터(`drizzle-orm/postgres-js` + 외부 풀러) 필요. 본 spec에는 미포함.

### DB

- **Neon** (https://neon.tech): Postgres serverless, 무료 티어 풍부. `DATABASE_URL` 그대로 사용 가능.
- **Supabase**: Postgres + 다양한 부가 기능.
- **Fly Postgres**: Fly.io 전용.

### 프론트엔드

- **Cloudflare Pages / Vercel / Netlify**: `npm run build` → `dist/` 정적 배포.
- 환경변수 없음 (API 경로는 `/api/v1`로 고정 — 같은 origin 가정).

### CORS / 도메인

- 같은 도메인에서 서비스(reverse proxy로 `/api/*`를 백엔드로): 추가 설정 불필요.
- 다른 도메인: 백엔드 `WEB_BASE_URL`을 프론트 도메인으로 설정. Vite의 `import.meta.env.VITE_API_BASE` 등으로 frontend API 경로도 수정 필요 (현재 미구현).

## 기술 스택

| 영역 | 선택 |
|---|---|
| 프론트엔드 | React 18, TypeScript, Vite 5, Konva.js, react-router-dom |
| 백엔드 | Node.js 20+, Hono, Drizzle ORM, PostgreSQL 16, jose (JWT), zod |
| 인증 | Google OAuth 2.0, HMAC-SHA256 JWT (httpOnly cookie, 30일) |
| 테스트 | Vitest |

## 라이선스

내부 사용. 외부 공개 시 별도 결정.
