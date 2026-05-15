# Puzzle Game — 1.5단계 디자인 (MVP 보강 + 2단계 부채 정리)

**날짜**: 2026-05-15
**범위**: 1단계 MVP에서 미뤘던 기능들 + 2단계의 잔여 부채 동시 처리
**전제**: 1단계 + 2단계 완료

---

## 1. 목표

### 1.5단계 (UX 보강)
1. 진행 중 게임 자동 저장/복구
2. 힌트 (가장자리 피스 강조, 펜널티 동반)
3. 잘못된 위치 펜널티
4. 모바일 반응형
5. 카메라 패닝/줌
6. 자유 각도 회전 (Shift 드래그)
7. 피스 클러스터링 (인접 피스 그룹화)

### 2단계 잔여 부채
8. 익명 사용자 자동 청소
9. CSRF 보호 (Origin/Referer)
10. pglite 기반 DB 통합 테스트

### 비목표
- 새로운 페이지 추가 (홈/Config/Play/Result/Rankings 구조 유지)
- 사용자 프로필 편집
- 백엔드 핵심 API 변경 (점수/랭킹 산정 로직 그대로)

---

## 2. 각 기능 상세

### 2.1 자동 저장/복구

- `localStorage` key: `puzzle.activeGame.v1`
- 저장 내용: `{ puzzle: Puzzle, startedAtMs, totalPausedMs, savedAt }` — 단, `imageDataUrl`은 별도 키 `puzzle.activeImage.v1`로 분리 (수MB → IndexedDB 고려 안 함, 단순 localStorage)
- 저장 트리거: 매 5초 + 피스가 잠길 때마다
- 복구 시점: 홈 페이지 진입 시 활성 게임이 있으면 "이어서 풀기 / 새로 시작" 다이얼로그
- 완료/포기 시 삭제

이미지 크기 우려: 2000px max로 리사이즈된 이미지 → 약 0.5-2MB. localStorage 5MB 제한 내. 초과 시 자동 저장 비활성화 + 경고.

### 2.2 힌트 (가장자리 강조)

- HUD에 "💡 힌트" 토글 버튼
- 켜면: 잠금 안 된 외곽 피스 (edges 중 'flat'이 있는 피스) 모두 노란색 글로우 윤곽
- 사용 시 elapsedMs에 **+30초 펜널티** (한 번만 가산, 같은 게임 내 중복 X)
- 결과 화면에 "힌트 사용" 표시

### 2.3 잘못된 위치 펜널티

- 흡착 실패 시(드롭한 위치가 정답에서 30~80px 거리, 회전이 0°일 때) **+10초 펜널티**
- 시각 피드백: 짧은 빨간 플래시 + "X" 아이콘
- 한 번 펜널티 받은 위치 근처에 다시 드롭해도 동일 펜널티 (남용 시 사용자 손해)

### 2.4 모바일 반응형

- 기존 `MobileBlocker`(900px 미만 차단) 제거
- 대신 모바일에서 **별도 레이아웃**:
  - 보드: 화면 가로의 95%, 상단에서 약 30vh
  - 트레이: 하단 고정, 가로 스크롤, 높이 약 25vh
  - 피스: 시작 시 트레이에 한 줄로 정렬 (작업대 X)
- 터치 이벤트: Konva가 onTouchStart/Move/End 자동 지원, draggable 그대로 동작
- 더블클릭 → 더블탭(Konva 자동)
- viewport meta 변경: `width=device-width` 추가

### 2.5 카메라 패닝/줌

- Konva Stage 자체에 `scale`/`x`/`y` state 도입 (Zustand 없이 useReducer)
- 마우스 휠 → 줌 (포인터 위치 중심), 휠과 함께 cmd/ctrl 키
- 빈 영역(스테이지 바닥) 드래그 → 팬
- 모바일 핀치 → 줌
- 줌 범위: 0.4x ~ 2.5x
- 더블클릭 빈 영역 → 1.0x로 리셋
- 피스 좌표는 변하지 않음. Stage transform만 변경. 흡착 로직은 그대로(절대 좌표).

### 2.6 자유 각도 회전

- 기존 더블클릭 90° 유지
- 추가: `Shift + 드래그`로 자유 회전 (피스 중심 기준)
- 회전 표시: rotation은 0~360 정규화
- 흡착: rotation이 -10° ~ +10° 이내(또는 90/180/270 ±10° — 이 경우 잠금은 안 됨, 자동 회전 후 다시 시도) → 자동 0°로 정렬 후 잠금
- 데이터 모델 변경: `rotation: 0 | 90 | 180 | 270` → `rotation: number` (실수 허용)

### 2.7 피스 클러스터링

- 새 자료구조: Union-Find (Disjoint Set)
- Piece에 `clusterId` 필드 추가 (초기엔 자기 id)
- 두 피스가 **둘 다 unlocked** + **둘 다 rotation=0** + **둘이 정답 인접** + **현재 위치 차이가 정답 차이와 거의 같다(±15px)** → 같은 클러스터로 union
- 클러스터 안의 한 피스를 드래그하면 같이 이동
- 클러스터의 임의 피스가 정답 위치(보드 슬롯)와 일치 → 전체 클러스터가 보드에 흡착 (모두 잠금)

복잡도 관리:
- 클러스터링은 옵션 (설정 메뉴에서 toggle, 기본 ON)
- 데이터 모델은 piece 외부에 `clusters: Map<pieceId, clusterId>` 저장 (immer 활용 또는 그냥 새 Map)

### 2.8 익명 사용자 자동 청소

- 백엔드 부트 시점에 한 번, 그리고 매 6시간마다 setInterval로 실행
- `DELETE FROM users WHERE is_anonymous = true AND last_seen_at < now() - interval '30 days'`
- 외래키 cascade로 games도 같이 삭제

### 2.9 CSRF 보호

- 미들웨어 `csrfGuard`: POST/PUT/DELETE/PATCH 요청에 대해 `Origin` 헤더가 `env.WEB_BASE_URL`과 일치하는지 확인
- 일치 안 하면 403
- OAuth 콜백(GET)은 우회 (CSRF 영향 없음, state 토큰으로 보호)

### 2.10 pglite 기반 DB 통합 테스트

- `db/client.ts` 리팩토링: `db` 모듈 변수 대신 lazy 초기화 + 테스트용 override 함수
- `tests/integration/` 디렉토리에 시나리오 테스트:
  - 익명 부트스트랩 → /me → 게임 제출 → 랭킹
  - 같은 deviceId 재호출 시 같은 사용자
  - 부정 게임 제출 거부
  - 일일 랭킹 정렬 정확도

---

## 3. 구현 순서

(독립성 높은 것부터)

1. **백엔드 잔여 부채** — 익명 청소, CSRF, pglite 테스트
2. **자동 저장/복구**
3. **힌트 + 펜널티**
4. **모바일 반응형**
5. **카메라 팬/줌**
6. **자유 각도 회전**
7. **클러스터링** (가장 복잡, 마지막)

각 단계마다 typecheck + 테스트 통과 후 다음으로.

---

## 4. 변경되는 데이터 모델

```typescript
// game/types.ts (변경)
export type Rotation = number;  // 기존 0|90|180|270 → 자유 각도. 단, 시작 시엔 0/90/180/270 중 하나.

export interface Piece {
  // ... 기존 필드
  clusterId: number;       // 신규: Union-Find. 초기값 = id
}

// 진행 저장
export interface ActiveGame {
  puzzle: Puzzle;
  startedAtMs: number;
  totalPausedMs: number;
  lockedCount: number;
  penaltyMs: number;       // 신규: 펜널티 누적
  hintUsed: boolean;       // 신규
  savedAt: number;
}

// score 입력 변경
interface ScoreInput {
  elapsedMs: number;       // 클라이언트 raw
  penaltyMs: number;       // 합산 펜널티
}
// 서버 점수 계산은 (elapsedMs + penaltyMs)로 처리.
```

서버 API:
- `POST /games`: `{ pieceCount, elapsedMs, penaltyMs, hintUsed }` (선택 필드는 기본 0/false)

---

## 5. 위험과 완화

| 위험 | 완화 |
|---|---|
| 모바일 터치와 마우스 드래그 충돌 | Konva의 unified pointer events에 위임. 별도 처리 X. |
| 자동 저장 5MB 초과 | 저장 실패 시 silent + 콘솔 경고. 사용자에겐 게임 영향 없음. |
| 클러스터링 + 흡착 상호작용 버그 | 잠긴 클러스터는 추가 변경 불가. 단방향 흡수만 허용. |
| 자유 회전 후 시각이 흐림 | Konva의 이미지 스무딩 활성화 (기본). |
| 팬/줌 후 흡착 좌표 계산 오류 | 모든 흡착은 스테이지 절대 좌표 기준. Konva 이벤트는 자동으로 변환. |
| 백엔드 청소 작업이 부트 시 무거움 | 비동기 백그라운드, 1초 후 시작. 인덱스 활용. |
| pglite 마이그레이션 호환성 | pglite는 PostgreSQL 16 호환 — 우리 마이그레이션 그대로 적용 가능. |

---

## 6. 비-목표

- 클러스터 안에서 자유 회전 → 클러스터는 항상 rotation 0만 허용 (회전된 피스는 클러스터 진입 거부)
- 모바일에서 클러스터 진행 중 줌 → 줌 영향 X, 클러스터 좌표는 월드 좌표
- 힌트 한도 → 회당 1회만 (남용 방지)
- 펜널티 누진 → 단순 +10초 고정
