# Puzzle Game — 4단계 디자인 (1:1 실시간 시합)

**날짜**: 2026-05-15
**범위**: WebSocket 기반 실시간 1:1 매치. 사용자 발견 + 초대/수락 + 동시 플레이 + 진행률 공유 + 승자 판정.
**전제**: 1~3.5단계 완료
**제외**: 도토리/베팅(5단계)

---

## 1. 목표

1. **사용자 발견**: 3개 탭 — 랭킹 / 최근 접속 / 근처 (위치 옵트인)
2. **매치 초대**: 상대 선택 → 이미지 + 피스 수 지정 → 초대 발송
3. **수락/거절**: 상대가 30초 내 응답. 거절/타임아웃 시 만료
4. **동시 플레이**: 양쪽이 같은 시드로 같은 퍼즐을 각자 풀기
5. **실시간 진행률**: 상대 잠금 피스 수가 실시간 표시
6. **승자 판정**: 먼저 완료한 쪽 승 (양쪽 다 끝나면 시간 짧은 쪽)
7. **매치 이력**: `/me/matches`로 조회

### 비목표
- 도토리/베팅 (5단계)
- 상대 보드 실시간 스트리밍 (진행률 카운트만 공유, 피스 위치 X)
- 공개 채팅
- 관전(spectate)
- 3인 이상 멀티
- 토너먼트/리그

---

## 2. 기술 결정

### 트랜스포트: WebSocket (Hono + @hono/node-ws)

- 단일 엔드포인트: `WS /api/v1/ws`
- 세션 쿠키로 인증 (HTTP upgrade 시 쿠키 그대로 전달)
- JSON 메시지 (TypeScript 타입 공유)

### Presence: 인-메모리

- 서버 재시작 시 소실 — 허용 (사용자가 재연결하면 복구)
- `Map<userId, { wsList: WebSocket[], lastSeen, location? }>`
- 한 사용자가 여러 탭 열어도 같은 userId
- WS 연결 종료 → 즉시 제거, lastSeen 갱신

### 매치 데이터: DB (`matches` 테이블)

- 생성, 수락, 진행, 종료가 영구 기록됨
- 진행률(lockedCount)은 인-메모리(WS broadcasts) + 종료 시 DB 저장

### 동기화 모델: 결정적 + 진행률 broadcast

- 매치 시작 시 서버가 `seed` 생성
- 양쪽 클라이언트가 같은 (image, pieceCount, seed)로 `initPuzzle()` 호출 → 같은 퍼즐
- 각자 독립 플레이 — 보드 상태 동기화 X
- 진행률만 broadcast: `{ matchId, userId, lockedCount, elapsedMs }`
- 완료 시점에 양쪽 elapsedMs 비교로 승자 판정

### 위치 정보

- 옵트인: 사용자가 명시적으로 "위치 공유" 토글
- 정밀도 의도적으로 낮춤: 위/경도 소수점 둘째 자리 (≈ 1km 단위)
- `users.lastLat`, `users.lastLng`, `users.locationVisible`, `users.locationUpdatedAt`
- 30일 이상 안 갱신되면 자동 invisible 처리 (cleanup job)
- Haversine 공식으로 거리 계산

### 인증 한계

- 익명 사용자는 매치 가능? **가능** — 단, 닉네임이 익명 형태 ("토끼#1234")
- 익명 사용자도 WS 연결 가능 (세션 쿠키 보유)
- 어드민도 같은 흐름 — 특별 권한 없음

---

## 3. 데이터 모델

### matches 테이블

```typescript
export const matches = pgTable(
  'matches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requesterId: uuid('requester_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    opponentId: uuid('opponent_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    imageId: uuid('image_id').notNull().references(() => puzzleImages.id, { onDelete: 'cascade' }),
    pieceCount: integer('piece_count').notNull(),
    seed: bigint('seed', { mode: 'number' }).notNull(),
    status: text('status').$type<MatchStatus>().notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    winnerUserId: uuid('winner_user_id').references(() => users.id, { onDelete: 'set null' }),
    requesterElapsedMs: integer('requester_elapsed_ms'),
    opponentElapsedMs: integer('opponent_elapsed_ms'),
    requesterScore: integer('requester_score'),
    opponentScore: integer('opponent_score'),
  },
  (t) => ({
    byUserIdx: index('matches_user_idx').on(t.requesterId, t.opponentId),
    statusIdx: index('matches_status_idx').on(t.status, t.createdAt),
  }),
);

export type MatchStatus =
  | 'pending'    // 초대 발송, 응답 대기
  | 'rejected'   // 상대가 거절
  | 'expired'    // 30초 무응답
  | 'active'     // 양쪽 진행 중
  | 'completed'  // 정상 종료, 승자 결정
  | 'abandoned'; // 한쪽이 포기
```

### users 위치 컬럼 추가

```typescript
// users 테이블 확장
lastLat: real('last_lat'),
lastLng: real('last_lng'),
locationVisible: boolean('location_visible').notNull().default(false),
locationUpdatedAt: timestamp('location_updated_at', { withTimezone: true }),
```

---

## 4. WebSocket 프로토콜

### 인증

- 클라이언트가 `wss://.../api/v1/ws`로 연결
- 서버가 쿠키에서 세션 검증 → user 부착
- 검증 실패 → 즉시 close (code 4001)

### 메시지 포맷

모든 메시지 `{ type: string, ... payload }` JSON.

### Client → Server

```typescript
type ClientMessage =
  | { type: 'invite'; toUserId: string; imageId: string; pieceCount: 12|30|60|100 }
  | { type: 'accept'; matchId: string }
  | { type: 'reject'; matchId: string }
  | { type: 'progress'; matchId: string; lockedCount: number; elapsedMs: number }
  | { type: 'complete'; matchId: string; elapsedMs: number; penaltyMs: number; hintUsed: boolean }
  | { type: 'abandon'; matchId: string };
```

### Server → Client

```typescript
type ServerMessage =
  | { type: 'hello'; userId: string; displayName: string }
  | { type: 'invite-received'; matchId: string; from: ApiUser; imageId: string; pieceCount: number; expiresAt: string }
  | { type: 'invite-sent'; matchId: string; expiresAt: string }
  | { type: 'invite-result'; matchId: string; accepted: boolean }
  | { type: 'match-start'; matchId: string; image: ApiPuzzleImage; pieceCount: number; seed: number; opponent: ApiUser; isRequester: boolean }
  | { type: 'opponent-progress'; matchId: string; lockedCount: number; elapsedMs: number }
  | { type: 'match-end'; matchId: string; winnerUserId: string | null; meElapsedMs: number; opponentElapsedMs: number | null; meScore: number; opponentScore: number | null }
  | { type: 'error'; code: string; message: string };
```

### 흐름 다이어그램

```
User A (requester)              Server                User B (opponent)
   |                              |                          |
   | --- invite -------------->   |                          |
   |                              | --- invite-received ---> |
   | <-- invite-sent  -----       |                          |
   |                              | <-- accept ---------     |
   |                              | * matches: status=active |
   | <-- match-start  --------    | --- match-start  ----->  |
   |                              |                          |
   | --- progress ----------->    |                          |
   |                              | --- opponent-progress -> |
   |                              |                          |
   |                              | <-- progress -----       |
   | <-- opponent-progress ---    |                          |
   |                              |                          |
   |                              | <-- complete -----       |
   | <-- match-end  ----------    | --- match-end -------->  |
```

### 매치 종료 케이스

1. **양쪽 다 완료**: 더 짧은 elapsedMs(펜널티 포함) 가 승
2. **한쪽만 완료**: 완료한 쪽이 승
3. **한쪽 abandon**: 남은 쪽이 자동 승
4. **WS 끊김 30초**: 자동 abandon 처리
5. **양쪽 다 끊김**: 매치 expired

---

## 5. REST API 추가

### 사용자 발견

#### `GET /api/v1/users/discover?tab=ranking|recent|nearby&limit=50`

응답:
```json
{
  "users": [
    {
      "id": "...",
      "displayName": "...",
      "avatarUrl": "...",
      "isOnline": true,
      "isAnonymous": false,
      "topScoreToday": 240000,    // ranking 탭에서
      "lastSeenAt": "...",        // recent 탭에서
      "distanceKm": 1.5           // nearby 탭에서, 본인이 location 설정한 경우만
    }
  ]
}
```

- `ranking`: 오늘 최고 점수 내림차순 (모든 피스 수 통합 최고)
- `recent`: lastSeen 내림차순, 30분 이내 활동만
- `nearby`: 본인 위치 + 다른 사용자의 `locationVisible=true` 위치 → 거리 계산 → 가까운 순. 본인 위치 없으면 빈 결과 + 안내

### 위치 갱신

#### `PATCH /api/v1/me/location`

```json
{ "lat": 37.5665, "lng": 126.9780, "visible": true }
```

- 정밀도 낮춤: 소수점 2자리로 반올림
- visible=false면 좌표는 저장하되 검색에 노출 안 됨

### 매치 이력

#### `GET /api/v1/me/matches?limit=50&cursor=...`

응답: 최근 매치들 (cursor 페이징)

---

## 6. 권한 매트릭스

| 액션 | 익명 | 회원 | 어드민 |
|---|---|---|---|
| WS 연결 | ✅ | ✅ | ✅ |
| 매치 초대 송신 | ✅ | ✅ | ✅ |
| 매치 초대 수신 | ✅ | ✅ | ✅ |
| 사용자 발견 | ✅ | ✅ | ✅ |
| 위치 공유 | ✅ | ✅ | ✅ |
| 매치 이력 조회 | ✅ (자기 것만) | ✅ | ✅ |

---

## 7. 프론트엔드 변경

### 새 페이지

| 경로 | 역할 |
|---|---|
| `/match` | 사용자 발견 + 초대 시작 |
| `/match/play/:matchId` | 매치 플레이 화면 |
| `/me/matches` | 매치 이력 |

### 새 훅 / 컨텍스트

- `WebSocketContext`: 전역 1개 WS 연결, 자동 재연결, 메시지 router
- `useMatchInvitations()`: 받은 초대 / 보낸 초대 상태
- `useActiveMatch()`: 현재 활성 매치 (있을 때)

### 컴포넌트

- `UserDiscoveryList` — 사용자 목록 (탭별)
- `InviteModal` — 이미지 + 피스수 선택, 초대 발송
- `IncomingInviteToast` — 우측 상단 알림 + 수락/거절
- `MatchProgressBar` — 본인 vs 상대 진행 게이지 나란히
- `MatchEndModal` — 승/패 결과 + 시간 비교 + "다시 도전" 버튼

### MatchPlayPage 구조

```
[헤더: 매치 정보 + 본인 vs 상대 진행 바]
[퍼즐 보드 (기존 PuzzleStage 재사용)]
[하단: 매치 정보 + 포기 버튼]

[모달: 매치 종료 시]
```

- 본인 잠금 이벤트마다 WS 'progress' 전송
- 'opponent-progress' 수신 시 게이지 업데이트
- 완료 시 'complete' WS + 결과 표시

### 매치 초대 흐름

```
User A (in /match):
  1. 사용자 목록에서 User B 클릭
  2. InviteModal 열림: 이미지 선택 (라이브러리/검색) + 피스수 + 전송
  3. WS 'invite' → 'invite-sent' 수신 → "대기 중" 표시
  4. 30초 카운트다운
  5a. 'invite-result' accepted=true → 'match-start' → navigate('/match/play/...')
  5b. accepted=false → 거절 토스트
  5c. 만료 → 만료 토스트

User B (어디든):
  1. WS 'invite-received' 알림 토스트
  2. 수락/거절 버튼
  3. 수락 → 'accept' → 'match-start' → navigate('/match/play/...')
```

---

## 8. 점수 계산

매치에서도 솔로와 동일 공식: `score = stars × 1000 × pieceCount`

- 양쪽이 같은 piece count로 푸므로 비교 공정
- 완료한 사람만 점수 있음 (포기/타임아웃은 0)

랭킹 영향:
- 매치 완료 시에도 일일 랭킹에 자동 등록 (기존 `games` 테이블에도 INSERT)
- 매치 기록은 별도 `matches` 테이블

---

## 9. 위험 / 한계

| 위험 | 완화 |
|---|---|
| WS 끊김 도중 매치 진행 | 30초 grace period 후 abandon. 재연결 시 'match-start' 재전송으로 복구 |
| 동시 초대 충돌 (A→B, B→A) | 양쪽 수락하면 두 매치 다 시작. 단순 처리 (드물고 무해) |
| 어뷰징 (초대 폭탄) | 사용자당 동시 발송 1개 제한, 거절당한 사람에게 1분 쿨다운 |
| 시드 결정성 깨짐 | `initPuzzle({ seed })` 가 같은 시드 → 같은 퍼즐 보장 (이미 1단계 결정론 테스트) |
| 시계 차이 | 시간은 클라이언트에서 측정하지만 부정행위 차단 로직 (피스당 0.3초 미만 거부) 유지 |
| 위치 노출 | 옵트인 + 정밀도 낮춤 (1km 단위) + 언제든 visible=false 가능 |
| 인-메모리 presence 손실 | 서버 재시작 시 매치는 DB에 남아있으므로 'match-start' 재전송으로 복구 가능 |
| 모바일 백그라운드 시 WS 끊김 | 30초 grace → 짧으면 부당. 60초로 늘릴 수도 있음 (초기엔 30초) |

---

## 10. 구현 순서

1. DB 스키마 확장 (matches + users 위치)
2. WS 인프라 (@hono/node-ws + presence registry)
3. 매치 룰 (server/match.ts) — pure logic
4. WS 메시지 핸들러 (invite/accept/reject/progress/complete/abandon)
5. REST API (users/discover, me/location, me/matches)
6. 통합 테스트 (WS는 mock하기 까다로움 — REST 흐름 위주로)
7. 프론트엔드: WebSocketContext + hooks
8. 매치 디스커버리 페이지
9. 초대 송수신 UI (모달 + 토스트)
10. 매치 플레이 페이지 (PlayPage 일부 재사용)
11. 풀스택 검증

---

## 11. 환경변수

추가 없음. 기존 환경변수로 충분 (WS는 같은 호스트에서 서비스).

---

## 12. 명시적 비목표 (재차)

이 단계는 **순수 매치 메커니즘**만 다룹니다:
- 도토리/베팅: 5단계
- 친구/팔로우: 후순위
- 토너먼트: 후순위
- 음성/영상: 영원히 미정
- 실시간 보드 동기화 (피스 위치): 진행률만 공유
