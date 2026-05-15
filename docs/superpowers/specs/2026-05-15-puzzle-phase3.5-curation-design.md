# Puzzle Game — 3.5단계 디자인 (큐레이션 + 검색 + 즐겨찾기 + 온보딩)

**날짜**: 2026-05-15
**범위**: 3단계 위에 추가되는 큐레이션 UX 기능
**전제**: 1, 1.5, 2, 3단계 완료

---

## 1. 목표

1. **어드민 전용 이미지 업로드 페이지** — 드래그앤드롭 + 다중 파일 + 카테고리/해쉬태그 메타데이터 입력
2. **카테고리** — 어드민이 관리, 사용자가 필터링에 사용
3. **해쉬태그** — 이미지에 자유 태그 부착, 태그 클릭 검색
4. **사용자 검색 페이지** — 인기/좋아요/최신 정렬 + 카테고리 + 해쉬태그 필터 + 무한스크롤
5. **즐겨찾기** — 좋아요와는 별개의 개인 북마크
6. **이미지 프리뷰 모달** — 어드민/사용자 양쪽 — 클릭 시 라이트박스
7. **온보딩 오버레이** — 첫 방문 시 사용법 안내 (localStorage 플래그)
8. **홈 재설계** — 큐레이션된 이미지 그리드 + "▶ 플레이" 버튼으로 즉시 시작
9. **사용자 업로드 위치 이동** — 홈 → 라이브러리 "내 이미지" 탭
10. **어드민 이미지 목록 페이징** — cursor 기반 무한스크롤

### 비목표 (이 단계 제외)
- 이미지 편집 (크롭/필터)
- 다중 카테고리 부여 (단일 카테고리만)
- 해쉬태그 자동 추천
- 태그 통계/추적
- 알림/팔로우
- 결제 (5단계)

---

## 2. 데이터 모델 확장

### 2.1 새 테이블

```typescript
// image_categories
export const imageCategories = pgTable('image_categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),         // 'nature', 'animals'
  name: text('name').notNull(),                   // '자연', '동물'
  displayOrder: integer('display_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// image_favorites (좋아요와 별개)
export const imageFavorites = pgTable('image_favorites', {
  imageId: uuid('image_id').notNull().references(() => puzzleImages.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.imageId, t.userId] }),
  byUserIdx: index('image_favorites_by_user_idx').on(t.userId, t.createdAt),
}));
```

### 2.2 puzzle_images 컬럼 추가

```typescript
categoryId: uuid('category_id').references(() => imageCategories.id, { onDelete: 'set null' }),
hashtags: text('hashtags').array(),                // Postgres text[]
isOfficial: boolean('is_official').notNull().default(false),
playCount: integer('play_count').notNull().default(0),
```

- `isOfficial = true`: 어드민이 큐레이션한 이미지. 자동으로 `isShared = true`.
- `playCount`: 게임 제출 시 +1 (인기순 정렬용).
- `hashtags`: lowercase, 영문/숫자/한글 허용, '#' 제외, 최대 20개.

---

## 3. API 추가/변경

### 카테고리

- `GET /api/v1/categories` — 누구나, displayOrder asc
- `POST /api/v1/admin/categories` (admin) — body: `{ slug, name, displayOrder? }`
- `PATCH /api/v1/admin/categories/:id` (admin)
- `DELETE /api/v1/admin/categories/:id` (admin) — cascade로 이미지의 categoryId가 NULL이 됨

### 이미지 업로드 (확장)

- `POST /api/v1/images` (기존, multipart) — 추가 폼 필드:
  - `categoryId?` (uuid)
  - `hashtags?` (콤마 구분, "산,바다,여행")
  - `isOfficial?` ("true" — 어드민만 인정. 어드민 + isOfficial=true 면 isShared 자동 true)

### 이미지 검색

- `GET /api/v1/images/search` — 누구나 접근. 응답: 공유된 + 미삭제 이미지만.

쿼리:
- `q` (text): originalName 또는 hashtags 부분 일치 (case-insensitive)
- `categoryId` (uuid)
- `tag` (text): 단일 해쉬태그 일치
- `sort`: `recent` (기본) | `likes` | `popular` (= playCount desc)
- `official`: `true|false|all` (기본 `all`)
- `cursor`: 직전 응답의 nextCursor (opaque)
- `limit`: 1-50 (기본 20)

응답:
```json
{
  "items": [ApiPuzzleImage...],
  "nextCursor": "...",   // null이면 끝
  "categories": [...]    // 편의상 함께 (있으면)
}
```

### 즐겨찾기

- `POST /api/v1/images/:id/favorite` (인증) — 토글
- 응답: `{ favorited: boolean }`
- `GET /api/v1/me/favorites?cursor=&limit=20`

### 어드민 이미지 목록 (페이징 확장)

- `GET /api/v1/admin/images?status=&cursor=&limit=`
- 응답에 `nextCursor` 포함

### Cursor 포맷

- Cursor = base64(`createdAt|id`) — 정렬키 + tiebreaker
- Sort별로 cursor 키가 다름:
  - recent: `created_at|id`
  - likes: `like_count|created_at|id`
  - popular: `play_count|created_at|id`

서버는 cursor를 디코딩 후 `WHERE (sortKey, createdAt, id) < (?, ?, ?)` 조건 추가.

### play_count 증가

- `POST /api/v1/games`에서 `imageId`가 있고 유효하면 `UPDATE puzzle_images SET play_count = play_count + 1 WHERE id = ?`.
- 트랜잭션 X (단일 컬럼 증가 → race 무해, eventually correct).

---

## 4. 프론트엔드

### 4.1 새 페이지

| 경로 | 역할 |
|---|---|
| `/admin/upload` | 어드민 전용 이미지 업로드 (드래그앤드롭) |
| `/search` | 사용자 검색 (정렬/필터/태그/무한스크롤) |

### 4.2 변경 페이지

| 경로 | 변경 |
|---|---|
| `/` (Home) | ImageUploader 제거 → 큐레이션 그리드 + 즉시 플레이 + 첫방문 온보딩 |
| `/library` | 새 탭 추가: "즐겨찾기". "내 이미지" 탭 상단에 + 업로드 버튼 |
| `/admin` | "이미지" 탭에 무한스크롤 적용, 어드민 업로드 페이지로 가는 큰 버튼 추가 |

### 4.3 새 컴포넌트

- `<ImagePreviewModal />` — 라이트박스. 이미지 + 메타 + 액션(플레이/좋아요/즐겨찾기)
- `<AdminImageUploader />` — 드래그앤드롭 영역, 다중 파일, 카테고리 셀렉트, 해쉬태그 입력, 업로드 진행 상태
- `<ImageGridInfinite />` — 무한스크롤 그리드. IntersectionObserver 기반 자동 로드
- `<HashtagChip />` — 태그 칩, 클릭하면 /search?tag=... 로 이동
- `<OnboardingOverlay />` — 첫 방문 안내. localStorage `puzzle.onboarded.v1` 플래그

### 4.4 화면별 상세

#### 홈 (`/`)
```
[헤더: 브랜드 + 검색 + 라이브러리 + 랭킹 + 내기록 + (어드민) + UserBadge]

[온보딩 카드 — 첫 방문 시 화면 위 모달, 닫으면 localStorage flag]
  - "환영합니다!" 페이지: 사용법 4단계 설명
  - "닫기" / "다시 보지 않기"

[배경: 큐레이션 이미지 그리드 (공식+공유, 인기순 limit 12)]
  - 각 카드: 썸네일 + 제목 + 카테고리 + ♥ + ★ + ▶ 플레이 버튼
  - ▶ 클릭 → ConfigPage로 (라이브러리에서 선택한 흐름과 동일)
  - 그리드 하단: "전체 검색하기" 버튼 → /search

[기존 진행 중 게임 카드 (있을 때만)]
[로컬 기록 (기존 RecordsList)]
```

#### 검색 (`/search`)
```
[상단 검색바]
  [텍스트 입력]  [정렬 토글: 최신/좋아요/인기]
  [카테고리 칩들: "전체 / 자연 / 동물 / ..."]
  [활성 태그 표시 + X 제거]

[그리드: 무한스크롤]
  카드 클릭 → 프리뷰 모달
  ♥/★/▶ 인라인 가능
```

#### 어드민 업로드 (`/admin/upload`)
```
[드래그앤드롭 영역 (큰 박스 점선)]
  - 또는 클릭으로 파일 선택
  - 다중 파일 지원

[선택된 파일 카드들]
  - 각 카드: 썸네일, 파일명, 카테고리 셀렉트, 해쉬태그 입력, 진행률
  - "공식 이미지로 등록" 체크박스 (기본 ON, 어드민이므로)

[하단: 일괄 업로드 버튼]
```

#### 어드민 이미지 탭 (`/admin`)
```
[필터 칩 (기존)]
[추가: + 새 이미지 업로드 버튼 → /admin/upload]
[무한스크롤 테이블 (기존 테이블이지만 cursor 기반 페이징)]
  각 행 썸네일 클릭 → 프리뷰 모달
```

### 4.5 온보딩 컨텐츠

4 슬라이드:
1. "🧩 직소 퍼즐에 오신 것을 환영합니다!" — 사진을 클릭하면 바로 게임 시작
2. "더블클릭으로 90° 회전, Shift 드래그로 자유 회전"
3. "정답 위치 근처에 놓으면 자동 흡착. 인접 피스끼리는 그룹으로 묶입니다"
4. "라이브러리에 직접 이미지를 올리거나, 어드민이 큐레이션한 이미지를 검색해보세요"

각 슬라이드 하단: 점 인디케이터 + "다음" / 마지막 슬라이드는 "시작하기"
오른쪽 상단 X 닫기. 닫으면 localStorage `puzzle.onboarded.v1 = true`.

---

## 5. 공유 타입 변경

```typescript
export interface ApiCategory {
  id: string;
  slug: string;
  name: string;
  displayOrder: number;
}

export interface ApiPuzzleImage {
  // ...기존
  category: ApiCategory | null;
  hashtags: string[];
  isOfficial: boolean;
  playCount: number;
  isFavoritedByMe: boolean;
}

export interface ApiImageSearchResponse {
  items: ApiPuzzleImage[];
  nextCursor: string | null;
}

export interface ApiImageFavoriteResponse {
  favorited: boolean;
}
```

---

## 6. 권한 매트릭스

| 액션 | 익명 | 회원 | 어드민 |
|---|---|---|---|
| 카테고리 조회 | ✅ | ✅ | ✅ |
| 카테고리 CRUD | — | — | ✅ |
| 이미지 검색 | ✅ | ✅ | ✅ |
| 즐겨찾기 토글 | ✅ | ✅ | ✅ |
| 내 즐겨찾기 조회 | ✅ | ✅ | ✅ |
| 어드민 업로드 (isOfficial=true) | — | — | ✅ |
| 일반 업로드 | ✅ | ✅ | ✅ |
| /admin/upload 페이지 | — | — | ✅ |

---

## 7. Cursor 페이징 구현

서버 SQL 예시 (recent sort):
```sql
SELECT pi.*, ...
FROM puzzle_images pi
WHERE pi.is_deleted = false
  AND pi.is_shared = true
  AND (pi.created_at, pi.id) < (?, ?)    -- cursor 조건 (있을 때)
ORDER BY pi.created_at DESC, pi.id DESC
LIMIT ?
```

popular/likes도 유사하지만 정렬키 변경 + 동률 시 createdAt → id.

응답에 nextCursor 생성:
- 마지막 row의 (sortVal, createdAt, id) → base64

빈 결과 또는 limit 미만 row → nextCursor = null.

---

## 8. 구현 순서

1. DB 스키마 + 마이그레이션
2. 백엔드 카테고리 + 이미지 업로드 확장
3. 백엔드 검색 + 즐겨찾기 + cursor 페이징
4. play_count 카운팅
5. 백엔드 통합 테스트
6. 프론트 공유 타입 업데이트 + API 클라이언트
7. ImagePreviewModal + 공통 컴포넌트
8. 어드민 업로드 페이지
9. 검색 페이지
10. 라이브러리 — 즐겨찾기 탭 + 업로드 이전
11. 어드민 이미지 탭 페이징
12. 홈 재설계 (큐레이션 그리드)
13. 온보딩 오버레이
14. 풀스택 검증

---

## 9. 위험 / 완화

| 위험 | 완화 |
|---|---|
| 해쉬태그 자유 입력 → 어뷰징 | 길이 제한 (각 ≤30, 총 ≤20개), trim+lowercase, slug 검증 |
| 무한스크롤 성능 | DB 인덱스: (is_shared, created_at), (is_shared, play_count) 등. 처음엔 단순, 필요 시 추가 |
| 동시 업로드 다중 파일 | 클라이언트 측 순차 처리 (큐). 서버는 멱등 (sha256 dedup) |
| 카테고리 삭제 시 이미지 NULL | 의도된 동작 (이미지 자체는 살아있음) |
| play_count race | 단순 +1 → eventually correct. 정확한 카운트 필요 X |
| 즐겨찾기와 좋아요 혼동 | UI 라벨 명확화: ♥(좋아요), ★(즐겨찾기) |
| 온보딩이 매번 뜸 | localStorage 키 버전 관리. 새 버전 도입 시 키 변경으로 다시 표시 가능 |

---

## 10. 시드 데이터

마이그레이션 후 기본 카테고리 자동 시드 (어드민이 나중에 수정 가능):
- nature (자연)
- animals (동물)
- art (예술)
- travel (여행)
- food (음식)
- abstract (추상)

별도 시드 스크립트 또는 server 부팅 시 카테고리 없으면 자동 삽입.
