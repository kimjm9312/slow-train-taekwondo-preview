# 슬로우 트레인 태권도

정원 6명 수업의 고정회원·신규회원·보강회원 예약을 같은 DB로 관리하기 위한 **풀스택 프로토타입**입니다. 실제 회원 데이터는 넣지 마세요.

[비로그인 체험판](https://kimjm9312.github.io/slow-train-taekwondo-preview/)은 루트 `index.html`입니다. 데모 날짜와 기기별 저장을 사용하며 아래 서버 앱과 동기화되지 않습니다. GitHub Pages는 main 루트에서 배포되므로 병합 전 배포 승인도 필요합니다.

문서 순서: [작업 지침](AGENTS.md) → [요구사항](docs/REQUIREMENTS.md) → [49개 기능](docs/FEATURE-MATRIX.md) → [재검토·수정 우선순위](docs/REVIEW-2026-12-16.md) → [개발 인계](docs/DEVELOPER-HANDOFF.md) → [운영·복구](docs/OPERATIONS.md).

출결·보강 최신 변경: [운영 흐름과 검증 결과](docs/REVIEW-2026-12-21.md). 아래 서버 앱 기준이며 위 체험판에 반영된 내용이 아닙니다.

## 구성

- `app/`: 부모용·관리자용 설치형 웹앱(PWA)과 REST API
- `server/`: 인증, 예약, 대기 전환, 콘텐츠 CRUD, 감사 기록 도메인 로직
- `db/`: D1 데이터베이스 스키마
- `drizzle/`: 배포 시 적용되는 SQL 마이그레이션
- `mobile/`: Android·iOS용 Expo React Native 앱
- `tests/api.integration.mjs`: 로그인, CRUD, 정원 동시성, 대기 승급 통합 테스트

## 로컬 실행

Node ≥22.13, pnpm 워크스페이스. 새 로컬 환경에서만 실행합니다. 초기 스키마는 저장소에 있으므로 생성 명령은 스키마 변경 시에만 사용합니다. 통합 시험은 전용 로컬 서버가 떠 있어야 하며 데이터를 변경합니다.

```powershell
pnpm install --frozen-lockfile
node node_modules/wrangler/bin/wrangler.js d1 migrations apply site-creator-d1 --local
node node_modules/vinext/dist/cli.js dev
```

웹: `http://localhost:3000`

### 로컬 전용 계정

격리된 개발 DB에서만 `server/bootstrap.ts`의 시드와 `tests/api.integration.mjs`의 테스트 전제를 확인합니다. 공개된 예시 인증값은 실제 인증에 사용하지 마세요. 운영 전 계정 분리 및 기존 자격 증명 폐기가 필요합니다.

## 검증

회귀 시험은 Node 24 권장. 개발 서버를 멈추고 `pnpm lint`, `pnpm test`를 실행합니다. 아래 빌드까지 마친 뒤 로컬 서버를 다시 열어 통합 시험을 실행합니다.

```powershell
node node_modules/typescript/bin/tsc --noEmit
node mobile/node_modules/typescript/bin/tsc -p mobile/tsconfig.json --noEmit
node node_modules/vinext/dist/cli.js build
$env:TEST_BASE_URL = "http://localhost:3000"
node --test tests/rendered-html.test.mjs
node tests/api.integration.mjs
```

## 모바일 앱

`mobile/.env`에 `EXPO_PUBLIC_API_BASE_URL`을 설정하고(운영 문서 참고) Expo/EAS로 Android·iOS 빌드를 생성합니다. 모바일 인증 토큰은 `expo-secure-store`에 저장되며, 서버는 웹의 HttpOnly 쿠키와 모바일의 Bearer 토큰을 모두 지원합니다.

## 외부 서비스 연결 필요

- 휴대전화 인증번호 실제 문자 발송 업체
- 앱 푸시 알림(APNs/FCM 또는 Expo Push)
- Apple App Store·Google Play 개발자 계정과 심사

DB·회원인증·권한·예약·관리자 CRUD는 외부 업체 없이 현재 코드에 구현되어 있습니다.
