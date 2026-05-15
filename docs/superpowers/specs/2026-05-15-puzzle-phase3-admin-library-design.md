# Puzzle Game — 3단계 디자인 (어드민 + 이미지 라이브러리)

**날짜**: 2026-05-15
**범위**: 3단계 — 어드민 패널 + 사용자 이미지 라이브러리 + 공유/좋아요 + 서버 기록 + 이미지별 베스트
**전제**: 1단계 + 2단계 + 1.5단계 완료

---

## 1. 목표

### 어드민 패널
1. 어드민 권한 부여 (env `ADMIN_EMAILS` 기반 + Google 로그인 시 자동 승격)
2. 회원 목록 / 검색 / 기본 상태 변경
3. 업로드된 이미지 목록 / 공유 토글 / 강제 삭제
4. 간단한 통계 카드 (총 회원, 총 게임, 오늘의 활동량)

### 사용자 이미지 라이브러리
5. 사용자가 업로드한 이미지가 **서버에 영구 저장** — 다음에 다시 사용 가능
6. **공유 기능**: 이미지를 "공유 가능"으로 표시 → 다른 사용자가 라이브러리에서 사용 가능
7. **좋아요**: 공유 이미지에 다른 사용자가 좋아요 누름 → 좋아요 수 표시

### 기록 강화
8. 게임 결과를 **서버에 기록** (이미 2단계에서 구현됨, 보강)
9. 게임에 `image_id` 연결 → **이미지별 베스트** 조회 가능
10. **내 기록 페이지** — 내가 한 모든 게임을 이미지별/피스수별로 그룹핑한 베스트 표

### 비목표 (3단계에서 제외)
- 이미지 카테고리/태그 (운영 도입 후 고려)
- 댓글, 팔로우, 채팅
- 이미지 신고/모더레이션 워크플로 (간단 삭제만)
- 어드민의 사용자 강제 비활성화/삭제 (보기/검색만)
- 썸네일 별도 생성 (원본만 사용, CSS로 사이즈 조정)
- 결제, 도토리, 베팅 (5단계)
- 멀티플레이 (4단계)

---

## 2. 기술 결정

### 이미지 저장
- **방식**: 백엔드 파일시스템 (`server/uploads/`)
- **경로 규칙**: `uploads/<sha256[0:2]>/<sha256>.<ext>` — 디렉토리 fanout으로 한 폴더에 너무 많은 파일 방지
- **Dedup**: SHA-256 해시. 같은 해시 이미지면 새 파일 안 만들고 같은 path 가리킴
- **서빙**: Hono 정적 서빙 + 인증 미들웨어 (공유 이미지면 누구나, 비공유면 소유자만)
- **포맷**: JPG/PNG/WebP만 허용 (기존 검증 재사용)
- **크기**: 클라이언트에서 2000px 리사이즈 후 업로드 (기존 로직 그대로). 서버는 그대로 저장.
- **썸네일**: MVP에선 별도 생성 안 함. 원본을 CSS `object-fit: cover`로 표시.
- **클라우드 스토리지(S3 등)**: 다음 단계. 본 단계는 로컬 디스크.

> 향후 클라우드 스토리지로 전환 시 `lib/storage.ts` 추상화 한 곳만 바꾸도록 설계.

### 업로드 프로토콜
- **multipart/form-data** — 표준, 브라우저/curl 모두 친화적
- 필드: `file` (이미지), `isShared` (true/false, optional, 기본 false)

### 어드민 권한
- `users.is_admin` boolean 추가
- Google OAuth 콜백 시 환경변수 `ADMIN_EMAILS` (콤마 구분)에 포함된 email이면 `is_admin = true`로 upsert
- 익명 사용자는 어드민 불가
- 라우트에서 `requireAdmin` 미들웨어 사용 → 비-어드민이면 403

### 좋아요
- `image_likes(image_id, user_id, created_at)` 복합 PK
- POST `/images/:id/like` 토글 (이미 있으면 삭제, 없으면 추가)
- 응답에 새 `likeCount`, `isLikedByMe` 포함

### 이미지별 베스트
- `games.image_id` 추가 (nullable for legacy)
- 신규 게임 제출 시 imageId 함께 보냄
- `/me/games/best` → 사용자의 (image_id, piece_count) 그룹별 베스트

---

## 3. DB 스키마 변경

```typescript
// puzzle_images
export const puzzleImages = pgTable('puzzle_images', {
  id: uuid('id').primaryKey().defaultRandom(),
  uploaderId: uuid('uploader_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sha256: text('sha256').notNull(),                  // 컨텐츠 해시
  storagePath: text('storage_path').notNull(),       // 'uploads/ab/abcd...jpg'
  originalName: text('original_name'),               // 'beach.jpg'
  contentType: text('content_type').notNull(),       // 'image/jpeg'
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  byteSize: integer('byte_size').notNull(),
  isShared: boolean('is_shared').notNull().default(false),
  isDeleted: boolean('is_deleted').notNull().default(false),  // soft delete
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uploaderIdx: index('puzzle_images_uploader_idx').on(t.uploaderId, t.createdAt),
  sharedIdx: index('puzzle_images_shared_idx').on(t.isShared, t.createdAt),
}));

// image_likes
export const imageLikes = pgTable('image_likes', {
  imageId: uuid('image_id').notNull().references(() => puzzleImages.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.imageId, t.userId] }),
  byUserIdx: index('image_likes_by_user_idx').on(t.userId),
}));

// users.is_admin
// ALTER TABLE users ADD COLUMN is_admin boolean NOT NULL DEFAULT false;

// games.image_id (nullable for legacy)
// ALTER TABLE games ADD COLUMN image_id uuid REFERENCES puzzle_images(id) ON DELETE SET NULL;
```

---

## 4. API

베이스: `/api/v1`

### 이미지

#### `POST /images` (multipart/form-data)
업로드. `file` 필드. `isShared`(선택) 폼 필드.
응답: `{ image: ApiPuzzleImage }`

#### `GET /images/:id`
단일 이미지 메타. 비공유 이미지는 소유자만 접근.
응답: `{ image: ApiPuzzleImage }`

#### `GET /images/:id/file`
실제 이미지 바이트. 권한 동일.

#### `GET /images/my?limit=50`
내 이미지 목록.

#### `GET /images/shared?limit=50&sort=likes|recent`
공유 이미지 목록. 기본 정렬: `recent` (최신순), 옵션 `likes` (좋아요순).

#### `PATCH /images/:id`
body: `{ isShared?: boolean }`. 소유자만.

#### `DELETE /images/:id`
소유자 또는 어드민.

#### `POST /images/:id/like`
좋아요 토글. body 없음.
응답: `{ liked: boolean; likeCount: number }`

### 게임 (확장)

#### `POST /games` (body 확장)
```json
{ "pieceCount": 60, "elapsedMs": 245000, "imageId": "uuid-or-null" }
```

#### `GET /me/games?imageId=<id>&pieceCount=<n>&limit=50`
내 게임 이력 필터.

#### `GET /me/games/best`
내가 풀어본 모든 (image, pieceCount) 조합별 베스트 1개씩.
응답: `{ entries: Array<{ image: ApiPuzzleImage | null, pieceCount, bestScore, bestElapsedMs, bestStars, playedAt }> }`

### 어드민

#### `GET /admin/users?q=<query>&limit=50`
회원 목록 + 검색 (이름/이메일).

#### `GET /admin/images?status=all|shared|deleted&limit=50`
이미지 목록.

#### `PATCH /admin/images/:id`
어드민이 강제로 isShared/isDeleted 변경.

#### `GET /admin/stats`
대시보드용 카운트: 총 회원, 총 게임, 오늘 활동 사용자, 총 이미지.

---

## 5. 권한 매트릭스

| 액션 | 익명 | 회원 (자기 것) | 회원 (남의 것) | 어드민 |
|---|---|---|---|---|
| 이미지 업로드 | ✅ | ✅ | — | ✅ |
| 내 이미지 보기 | ✅ | ✅ | — | ✅ |
| 공유 이미지 보기 | ✅ | ✅ | ✅ | ✅ |
| 이미지 공유 토글 | — | ✅ (본인) | ❌ | ✅ (모두) |
| 이미지 삭제 | ✅ (본인) | ✅ (본인) | ❌ | ✅ (모두) |
| 좋아요 | ✅ (공유 이미지) | ✅ | ✅ | ✅ |
| 어드민 페이지 | ❌ | ❌ | ❌ | ✅ |
| 내 기록 | ✅ (익명 세션 내) | ✅ | — | ✅ |

익명 사용자도 이미지 업로드/좋아요 가능 (UX 보장). Google 로그인 시 익명 기록 + 이미지 모두 이관 (2단계의 user merge 로직 확장).

---

## 6. 프론트엔드 변경

### 새 페이지
- `/library` — 이미지 라이브러리 (탭: 내 이미지 / 공유 이미지)
- `/admin` — 어드민 (어드민만 진입 가능)
- `/me/records` — 내 기록 (이미지별 베스트)

### 기존 변경
- **HomePage**: "라이브러리" 진입 버튼 추가
- **HomePage/ImageUploader**: 업로드 후 서버에 저장 → ConfigPage로
- **ConfigPage**: 기존 image 흐름 유지, 라이브러리에서 진입 시 imageId 사용
- **ResultPage**: `submitGame`에 `imageId` 포함 (현재 게임의 imageId가 있으면)
- **PlayPage**: imageId가 있으면 게임 결과에 포함

### 컴포넌트 추가
- `ImageCard`: 이미지 썸네일 + 업로더 닉네임 + 좋아요 + "사용" 버튼
- `ImageGrid`: 카드 그리드 레이아웃
- `AdminUsersTable`, `AdminImagesTable`, `AdminStatsCards`
- `MyRecordsTable`: 이미지 + 피스수 그룹 베스트

### 게임 컨텍스트 확장
```ts
interface GameContextValue {
  // ...기존
  imageId: string | null;  // 라이브러리에서 선택했거나 업로드한 이미지의 서버 ID
  setImageId: (id: string | null) => void;
}
```

---

## 7. 마이그레이션 / 호환성

- 기존 게임에는 `image_id`가 null. 정상 동작.
- 기존 로컬 기록(localStorage)은 그대로 유지. 표시는 계속 됨. 새 게임부터 서버에 imageId 포함.
- `users.is_admin` 기본 false. Google OAuth 콜백에서 email이 ADMIN_EMAILS에 있으면 true로 업데이트.
- 익명 사용자가 Google 로그인 → 기존 익명의 이미지 + 게임이 새 사용자로 이관 (이미 2단계에 있는 game 이관 로직을 확장: images도 함께)

---

## 8. 환경 변수 추가

```
# Admin (콤마 구분)
ADMIN_EMAILS=admin@example.com,ops@example.com

# 업로드 디렉토리 (기본: ./uploads, 절대 경로 권장)
UPLOAD_DIR=./uploads

# 업로드 최대 크기 (바이트, 기본 10MB)
MAX_UPLOAD_BYTES=10485760
```

---

## 9. 보안 고려

- 업로드 검증: 클라이언트 측 외에 서버 측에서도 `content-type` + 매직 바이트 확인 (JPG/PNG/WebP 시그니처)
- 파일명 sanitize: 원본 파일명을 DB에는 저장하지만 디스크 path는 sha256만 사용
- Path traversal 방지: 절대 경로 + sha256만으로 path 구성
- 비공유 이미지 접근 차단: file 엔드포인트도 권한 검사
- 좋아요 race: 복합 PK + ON CONFLICT 처리
- 어드민 권한 escalation 방지: ADMIN_EMAILS만 신뢰. API로 권한 변경 불가.

---

## 10. 구현 순서

1. DB 스키마 + 마이그레이션
2. 이미지 lib (storage 추상화, dedup, 검증)
3. 이미지 API (CRUD, 좋아요)
4. 어드민 권한 + API
5. 게임 imageId 연결 + /me/games/best
6. 백엔드 통합 테스트 확장
7. 프론트엔드: 라이브러리 페이지
8. 프론트엔드: ConfigPage가 imageId 지원
9. 프론트엔드: 어드민 페이지
10. 프론트엔드: 내 기록 페이지
11. 풀스택 검증 + 커밋

---

## 11. 위험과 완화

| 위험 | 영향 | 완화 |
|---|---|---|
| 디스크 용량 폭주 | 호스팅 비용 ↑ | 사용자당 업로드 개수 제한 (50개) + 어드민이 임의 삭제 가능 |
| 부적절한 이미지 공유 | 평판/법적 리스크 | 어드민이 강제 비공유/삭제 가능. 후속 단계에서 신고 시스템 |
| sha256 충돌 (실질적으로 거의 0) | 데이터 손상 | 무시 가능. content_type까지 같이 키로 사용하면 더 안전 |
| 익명 사용자 이미지 폭주 | 청소 어려움 | 1.5단계의 익명 청소 job이 cascade로 이미지도 삭제 |
| 좋아요 어뷰징 (동일 계정 다중) | 데이터 왜곡 | 복합 PK로 중복 차단 |
| 어드민 자기 권한 회수 | 락아웃 | ADMIN_EMAILS는 env에 있어 항상 복구 가능 |
