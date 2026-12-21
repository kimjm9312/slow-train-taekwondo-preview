# 개발자 인수인계

2026-12-16 기준. [실행 절차](../README.md) · [운영·복구](OPERATIONS.md) · [미완성 항목 및 검증](REVIEW-2026-12-16.md). 루트 index.html은 독립된 정적 공개 데모이고, 이 문서는 아래 서버·앱 소스를 설명한다.

## 변경할 위치와 데이터 흐름

- 웹: app/page.tsx → SlowTrainApp.tsx → features/{home,auth,schedule,admin,profile,center,chat}.tsx → lib/api.ts. 화면 타입은 app/types.ts. manifest.ts 및 public/sw.js는 웹 설치·캐시용이며 API 오프라인 동기화를 하지 않는다.
- 모바일: mobile/App.tsx → src/screens/* → src/api/client.ts(SecureStore, Bearer). 별도 src/types.ts를 사용한다. 웹을 수정해도 자동 반영되지 않는다.
- 공통: app/api/v1/**/route.ts → server/{auth,booking,content-crud,database,audit,http,ids}.ts + 일부 라우트의 직접 SQL. db/schema.ts의 Drizzle 정의와 drizzle/*.sql 및 직접 SQL을 함께 대조한다. 저장소 계층으로 완전히 분리된 것은 아니다.
- 런타임: vite.config.ts, worker/index.ts, build/sites-vite-plugin.ts, wrangler.jsonc, .openai/hosting.json. ASSETS는 정적 자산, DB는 D1, MEDIA는 R2다. DB 덤프·스토어 서명·서비스 계정은 Git에 포함하지 않는다.

## API 지도 (기준점 5a1714c, 37개 route.ts)

접두어 /api/v1. :id는 개별 레코드, *key는 객체 키다. JSON 요청·응답 중심이며 media POST는 multipart, GET은 파일이다. 실패는 주로 {error, code}와 HTTP 상태(400 입력, 401 인증, 403 권한, 404 없음, 409 충돌 등), 일부 삭제는 204. 요청 필드는 해당 route.ts와 호출 화면에서 확인한다.

| 영역 | 상대 경로와 메서드 | 데이터 및 권한 검토 지점 |
|---|---|---|
| 인증 | auth/{login,logout,check-id,signup,phone/request,phone/confirm} POST; auth/session GET | users, auth_sessions, phone_verifications. 초기화 및 세션 수명 |
| 가족 | profile GET/PATCH/PUT/DELETE; children GET/POST, children/:id PATCH/DELETE; notifications GET/PUT | users → children, notification_settings. 본인·보호자 소유권 및 관리자 예외 |
| 시간표 | sessions GET/POST, sessions/:id PATCH/DELETE, sessions/:id/roster GET/POST/PATCH/DELETE | class_sessions → reservations ← children. 운영진 수업·명단 편집 |
| 예약 | reservations GET/POST, reservations/:id DELETE; absences GET/POST, absences/:id PATCH; makeup-tickets GET/POST, makeup-tickets/:id PATCH/DELETE | reservations → absences, makeup_tickets → 사용 예약. 보호자 신청·운영진 판정 |
| 반복 | fixed-schedules GET/PUT; fixed-schedule-requests GET/POST, fixed-schedule-requests/:id PATCH/DELETE | children → fixed_schedules, fixed_schedule_requests. 신청과 승인·직접변경 분리 |
| 공개 자료 | center GET/PUT/DELETE; content/:resource GET/POST, content/:resource/:id PATCH/DELETE; media POST, media/*key GET | center_content, notices, faqs, programs, staff, facilities 및 R2. 공개 자료와 개인 사진 구분 필요 |
| 상담 | trials GET/POST, trials/:id PATCH/DELETE; chat/threads GET, chat/threads/:id/messages GET/POST | trial_applications, chat_threads → chat_messages. 상담 접수와 가족별 대화 구분 |
| 관리 | admin/users GET/POST, admin/users/:id PATCH/DELETE; admin/settings GET/PUT/DELETE; admin/restrictions GET/POST/DELETE; admin/audit-logs GET | users, app_settings, restrictions, audit_logs. 관리자 권한 필요 |

예약 예: sessions의 from/to/childId 조회 → reservations에 sessionId, childId, bookingType 및 필요 시 makeupTicketId 제출 → 반환 상태 확인 → 다시 조회. 목록 조회도 고정 예약 생성을 수행하므로 운영 점검용으로 무심코 호출하지 않는다.

## 기존 시제품과 달라진 점

기존 HTML 시제품의 `localStorage`와 소스 내 고정 데이터는 운영 데이터로 사용하지 않습니다. 현재 첫 화면은 `app/page.tsx`에서 실제 React 앱을 렌더링하고, 모든 운영 데이터는 `/api/v1/*`를 통해 D1 데이터베이스에서 읽고 씁니다. 기존 `public/prototype`은 사진 등 원본 자산 보관용이며 앱 실행을 담당하지 않습니다.

## 서버 구조

- 인증: PBKDF2-SHA256 비밀번호 해시, 256비트 임의 세션, 서버 DB에는 세션 토큰 해시만 저장
- 권한: `requireUser`, `requireAdmin`, `ownsChild`를 API마다 적용
- 데이터: 23개 관계형 테이블, 외래키와 중복 방지 인덱스
- 예약: 한 SQL 문장 안에서 마지막 정원을 재확인하여 참가/대기 처리
- 미디어: R2 객체 저장소, JPG·PNG·WEBP와 8MB 제한
- 기록: 주요 변경은 `audit_logs`에 기록. 전체 경로 적용 여부는 재검토 문서 참조.

## 일반 신청의 조건부 삽입 (복합 업무의 원자성은 별도 검증)

`server/booking.ts`의 `reserve()`는 화면에 보인 숫자를 신뢰하지 않습니다. 서버가 `INSERT ... SELECT ... WHERE confirmed_count < capacity`로 다시 확인합니다. 동시에 요청해도 한 명만 참가로 들어가며 다음 요청은 대기, 참가와 대기가 모두 차면 409 `SESSION_FULL`을 반환합니다.

## 배포 데이터

`.openai/hosting.json`의 `DB`와 `MEDIA` 바인딩을 사용합니다. `drizzle/0000_spicy_nuke.sql`은 23개 테이블과 인덱스를 생성합니다. 첫 인증 요청에서 `server/bootstrap.ts`가 테스트 계정, 센터 콘텐츠, 6개 시간대 수업을 한 번만 초기화합니다.

## 운영 전 점검

1. 테스트 계정 비밀번호 변경 또는 제거
2. 실제 SMS 발송 어댑터 연결 후 `developmentCode` 반환 제거
3. 푸시 발송 작업(APNs/FCM/Expo Push) 연결
4. 개인정보 처리방침·이용약관 확정
5. 실제 센터 회원 데이터 이관
6. 관리자 2단계 인증 도입 검토

## 자동 검증 결과

`tests/api.integration.mjs`가 실제 로컬 D1을 상대로 다음을 확인합니다.

- 부모·관리자 인증 및 자녀 소유권
- 예약과 취소
- 정원 1명 수업에 두 요청을 동시에 보냈을 때 참가 1명·대기 1명
- 세 번째 신청자의 만석 거절
- 참가 취소 시 대기자 자동 승급
- 공지사항 생성·수정·삭제
- 감사 목록이 비어 있지 않은지 확인(모든 변경과의 일대일 대조는 아님)

## 2026-12-21 후속 인계 — 출결과 보강

- 웹 app/features/attendance.tsx → shared/attendance.ts ← mobile/src/screens/AdminScreen.tsx. 관리자는 날짜 → 회차 → 원생, 또는 원생 탭 → 전체/월별 메모. 모바일 수업 설정에는 기존 주간 개폐 목록도 유지한다.
- /api/v1/sessions/:id/roster GET 명단, POST 추가, DELETE 제외, PATCH {reservationId,action,targetSessionId?}. action=present/absent/pending/schedule/undo. schedule은 목표 회차 필수. pending은 운영진이 보강을 인정하고 날짜만 미정인 상태로, 보호자 기타 사유 승인 대기와 다르다.
- /api/v1/sessions/:id/notes PUT {reservationId,version,body}, DELETE {reservationId,version}. 최초 0, 수정은 읽은 버전 사용. 다른 변경과 충돌 시 409, 명단 재조회. /api/v1/children/:id/notes GET은 관리자만. 생년은 children.birth_year. 텍스트는 lesson_notes에만 두고 감사 기록에는 식별자와 행위만 남긴다.
- server/attendance.ts → reservations → absences → makeup_tickets.source_id → used_reservation_id → reservations.attended_at. 휴강 출처는 원예약 ID. 원결석에는 예약 여부, 보강 회차에는 출석 여부를 별도로 표시한다. server/seats.ts와 atomic.ts에서 좌석과 보강권 선점을 같은 D1 batch로 처리하고 write_guards 제약 위반 시 롤백한다. server/session-settings.ts에서 일정 충돌과 축소·휴강을 검사한다.
- 이전 문서의 구현 시점과 차이는 [후속 검토](REVIEW-2026-12-21.md) 참조.
