# Puzzle Game — Google Photos 연동 디자인

**날짜**: 2026-05-15
**범위**: 사용자가 자신의 Google Photos에서 이미지 선택 → 우리 라이브러리로 가져오기
**전제**: 3.5단계까지 완료

---

## 1. 목표

1. 라이브러리/어드민 업로드 화면에서 **"Google 포토에서 가져오기"** 진입
2. Google 권한 부여 → 사진 목록 모달 → 다중 선택 → 가져오기
3. 가져온 사진은 사용자의 일반 이미지로 저장 (기존 puzzle_images 흐름 재사용)
4. 어드민이 사용 시 공식/카테고리 등 메타 입력 가능

### 비목표
- Google Photos 검색/필터 (단순 최신순 그리드만)
- 앨범별 탐색 (1차 범위 외)
- 양방향 동기화/주기 import
- Picasa Web Albums 등 다른 Google 사진 API

---

## 2. 2026년 Google Photos API 현실 (중요)

2024-2025년에 Google이 Photos Library API의 readonly 스코프를 **신규 미검증 앱**에 점진적으로 제한 발표:
- 새로 등록한 OAuth 클라이언트는 사용자 전체 사진에 대한 광범위한 readonly 접근에 검증(verification)이 필요할 수 있음
- **Google Photos Picker API (newer)** 가 카메라/사진 import 용도로 권장됨
- 본 구현은 **`photoslibrary.readonly` 스코프**를 시도하고, GCP에서 enable 필요한 경우 README 안내

본 구현은 readonly API 기준이며, 만약 Google이 해당 스코프를 거부하면 추후 Picker API로 마이그레이션이 필요. 코드는 `lib/google-photos.ts`에 캡슐화되어 단일 지점에서 변경 가능하도록 구성.

---

## 3. 인증 흐름

### 옵션 결정: 프론트 토큰 + 백엔드 다운로드

```
1. 사용자 [Google 포토 가져오기] 클릭
2. Google Identity Services(GIS) 로 access token 요청
   - client_id = 기존 OAuth client (재사용)
   - scope = "https://www.googleapis.com/auth/photoslibrary.readonly"
   - prompt = "consent" (첫 회) / "" (재사용)
3. GIS 팝업 → 사용자 권한 승인 → access token (~1시간) 반환
4. 프론트 토큰으로 GET /v1/mediaItems 호출 (최근 50건)
5. 사용자가 모달 그리드에서 다중 선택 → [가져오기 N장] 클릭
6. 프론트가 백엔드에 POST { accessToken, mediaItemIds } 전송
7. 백엔드가 token으로 각 mediaItem 메타 + baseUrl 조회 + 다운로드
8. 기존 storeImage 흐름으로 puzzle_images에 저장
9. 임포트된 ApiPuzzleImage 배열 응답
10. 프론트: 모달 닫고 라이브러리 새로고침
```

이유:
- 백엔드 다운로드: CORS 회피, 보안(token 노출 최소화 — 한 번만 백엔드로 전달), 표준 storeImage 재사용
- 우리 서버에 refresh token 저장 불필요 (1회성 access token으로 충분)

### 토큰의 짧은 수명

- access token 만료 시 사용자가 모달을 다시 열면 GIS 가 자동 재발급
- 백엔드는 토큰을 즉시 사용하고 폐기 (DB 저장 X)

---

## 4. API 추가

### `POST /api/v1/images/import-google-photos`

요청 (인증 필요):
```json
{
  "accessToken": "ya29.a0AfH6SM...",
  "items": [
    { "mediaItemId": "AAA...", "categoryId": "uuid?", "hashtags": "string?", "isOfficial": false }
  ]
}
```

- 인증된 사용자 (익명 가능)
- `items[].isOfficial`은 어드민만 true 인정
- 항목별 카테고리/태그/공식 플래그를 다르게 줄 수 있음

응답:
```json
{
  "imported": [ApiPuzzleImage...],
  "failed": [{ "mediaItemId": "...", "error": "..." }]
}
```

부분 실패 허용 — 일부 실패해도 나머지 성공한 것들 반환.

서버 동작:
1. accessToken 유효성 검증 — `GET https://www.googleapis.com/oauth2/v1/tokeninfo?access_token=<token>` 으로 만료/스코프 확인
   - 토큰의 `scope`에 `photoslibrary.readonly` 포함 확인
2. 각 mediaItemId에 대해:
   - `GET https://photoslibrary.googleapis.com/v1/mediaItems/{id}` (Authorization: Bearer)
   - `mediaMetadata.width`, `height`, `baseUrl` 추출
   - `mimeType`이 image/* 가 아니면 skip
   - `baseUrl + "=d"` 로 원본 다운로드 (Bearer 헤더 불필요 — baseUrl 자체가 서명됨)
   - 다운로드 바이트로 기존 `storeImage` 호출
   - DB에 puzzle_images insert (originalName에 mediaItem.filename 사용)
3. 부분 실패는 failed 배열에, 성공은 imported 배열에

크기 제한: 각 이미지 우리 MAX_UPLOAD_BYTES(10MB) 이하만. 큰 이미지는 baseUrl에 `=w<MAX>-h<MAX>` 붙여 리사이즈 요청 가능 — 일단 원본 시도, 너무 크면 `=w2000-h2000-c` 로 폴백.

---

## 5. 환경 변수 추가

```
# 프론트엔드용 — Vite는 VITE_ prefix만 노출
VITE_GOOGLE_CLIENT_ID=975778690475-...apps.googleusercontent.com
```

기존 GOOGLE_CLIENT_ID와 동일한 값을 VITE_ prefix로 한 번 더 적어줘야 함 (Vite의 환경변수 노출 규칙).

`.env.example`에 추가:
```
# Google Photos 연동을 위해 프론트엔드에서 노출되는 client ID
VITE_GOOGLE_CLIENT_ID=
```

---

## 6. GCP 설정 요구사항 (사용자 수동 작업)

README와 .env.example에 명시:

1. **Photos Library API enable**: Google Cloud Console → API Library → "Photos Library API" → Enable
2. **OAuth 동의 화면 스코프 추가**: OAuth consent screen → Scopes → Add → `https://www.googleapis.com/auth/photoslibrary.readonly`
3. **테스트 사용자 추가** (앱이 "테스트" 상태인 경우): OAuth consent screen → Test users → 본인 이메일
4. **검증** (선택, 외부 사용자 대상): 운영 배포 시 Google 앱 검증 필요. 본인 또는 테스트 사용자만 쓸 거면 불필요

만약 readonly 스코프가 거부되면 Picker API로 전환 필요 (현 spec 범위 밖).

---

## 7. 프론트엔드 구현

### 새 파일

- `src/lib/google-photos.ts` — GIS 로딩, 토큰 요청, 사진 목록 fetch, 캡슐화
- `src/components/library/GooglePhotosPicker.tsx` — 모달 컴포넌트

### GIS 로딩

```ts
// google-photos.ts
let gisLoaded: Promise<void> | null = null;

export function loadGoogleIdentityServices(): Promise<void> {
  if (gisLoaded) return gisLoaded;
  gisLoaded = new Promise((resolve, reject) => {
    if ((window as any).google?.accounts?.oauth2) return resolve();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('GIS script load failed'));
    document.head.appendChild(s);
  });
  return gisLoaded;
}

export async function requestPhotosAccessToken(): Promise<string> {
  await loadGoogleIdentityServices();
  return new Promise((resolve, reject) => {
    const tokenClient = (window as any).google.accounts.oauth2.initTokenClient({
      client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/photoslibrary.readonly',
      callback: (resp: any) => {
        if (resp.access_token) resolve(resp.access_token);
        else reject(new Error(resp.error || 'token request failed'));
      },
    });
    tokenClient.requestAccessToken({ prompt: '' });
  });
}

export async function listRecentPhotos(
  accessToken: string,
  pageSize = 50,
): Promise<GooglePhotoMediaItem[]> {
  const res = await fetch(
    `https://photoslibrary.googleapis.com/v1/mediaItems?pageSize=${pageSize}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok) throw new Error(`Google Photos API ${res.status}`);
  const body = (await res.json()) as { mediaItems?: GooglePhotoMediaItem[] };
  return (body.mediaItems ?? []).filter((m) => m.mimeType?.startsWith('image/'));
}

export interface GooglePhotoMediaItem {
  id: string;
  baseUrl: string;
  filename: string;
  mimeType: string;
  mediaMetadata?: { width?: string; height?: string };
}
```

### Picker 모달

- 진입 시 `requestPhotosAccessToken()` 호출 → 권한 팝업
- 토큰 받으면 `listRecentPhotos()` 호출 → 그리드 표시
- 사용자가 클릭으로 토글 선택 (체크 표시)
- 어드민이면 일괄 카테고리/태그 입력 가능
- [가져오기 N장] 버튼 → 백엔드 POST → 결과 표시
- 완료 후 onClose + 라이브러리 새로고침

### 진입 버튼

`LibraryPage`의 "내 이미지" 탭:
```
[+ 새 이미지 업로드]  [📷 Google 포토에서 가져오기]
```

`AdminUploadPage`:
- 드래그앤드롭 영역 위에 "Google 포토에서 가져오기" 버튼

---

## 8. 위험 / 한계

| 위험 | 영향 | 완화 |
|---|---|---|
| `photoslibrary.readonly` 스코프 거부 | 기능 사용 불가 | README에 명확한 GCP 셋업 가이드 + 에러 메시지에 안내 링크 |
| Access token 만료 (~1시간) | 재시도 필요 | 모달 재진입 시 자동 재발급 |
| Google Photos API rate limit | 짧은 시간 다량 import 실패 | 백엔드에서 순차 처리 + 부분 실패 허용 |
| 큰 이미지 (40MP+) → 10MB 초과 | 일부 실패 | `=w2000-h2000-c` 리사이즈 폴백 |
| baseUrl 만료 (~60분) | 가져오기 도중 실패 | 토큰처럼 모달 닫지 않으면 보통 유효; 실패 시 재시도 안내 |
| sha256 dedup으로 같은 사진 중복 import | 동일 sha256은 같은 파일 가리킴 (스토리지 재사용) | 의도된 동작 — DB row만 추가됨 |
| Google이 사진 메타데이터 변경 (예: 사진 삭제) | mediaItem 조회 실패 | 부분 실패로 reported |

---

## 9. 테스트 전략

- 백엔드 단위: tokeninfo 검증, mediaItem 응답 파싱, baseUrl 다운로드
- 통합: Google API 호출을 vi.fn 모킹 (fetch 인터셉트)
- E2E 수동: 실제 Google 계정 + 본인 GCP 프로젝트로 사용자가 확인

---

## 10. 보안

- accessToken은 백엔드에서 즉시 사용 후 폐기 (저장 X)
- 백엔드는 token의 scope를 확인해 photoslibrary가 있는지 검증 (다른 스코프 token으로 우회 방지)
- 사용자별 import는 본인의 user_id에 귀속 (요청자가 다른 사용자 사진을 자기 라이브러리에 넣을 수 없음 — Google이 토큰 소유자만 노출하므로)
- 자기 토큰으로 자기 photos만 가져옴 — 권한 escalation 없음

---

## 11. 향후 확장 (이번 스코프 외)

- 앨범별 import
- 검색 (제목/장소/연도)
- Google Photos에 직접 업로드 (양방향)
- Picker API 전환 (Library API 거부 시)
