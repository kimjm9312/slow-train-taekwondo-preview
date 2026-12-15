# 49개 기능 검수표

2026-12-16 재검토: 아래 번호와 기존 상태는 **최초 개발 기록**이다. ‘구현’은 서버 경로가 있다는 뜻으로만 읽는다. 웹·네이티브·운영 환경 전체 통과나 Pages 동작을 뜻하지 않는다. 판정이 다르면 다음 표 및 [상세 근거](REVIEW-2026-12-16.md)를 우선한다.

| 번호 | 현재 정적 검토 결과 |
|---|---|
| 1–4, 7–12 | 서버 경로 있음. 가입은 인증 연동 전, 미디어 접근 정책·세션 만료·탈퇴 후 보존 검증 필요. 네이티브는 로그인 및 일부 프로필 위주 |
| 5–6, 13 | 인증 요청·확인과 알림 설정 저장 코드 있음. 실제 문자·푸시 미연결 |
| 14–24 | 조회·예약·취소·대기 SQL 있음. 23–24는 과거 1석 시험 기록. 실제 6+1 경쟁, 재신청 및 승급 알림 미검증 |
| 25–31 | 관리자 API 있음. 휴강 보상, 기존 예약과 정원·시각 변경 정합성 미완. 네이티브 관리 범위 제한 |
| 32–36 | 신청·승인·직접 변경 경로 있음. 반복 변경 제약 충돌, 요일 조합 및 미래 수업 우선 배정 보완 필요 |
| 37–43 | 결석·승인·보강권 경로 있음. 사유 선택·기한·권리 전환과 중복 사용 방지 부분 구현 |
| 44–48 | 개별 콘텐츠·체험 경로 있음. 실환경 저장·권한·파일 수명 주기 미검증 |
| 49 | 채팅·사용자 관리·감사 경로 있음. 전체 이벤트 기록과 실시간 알림은 입증되지 않음 |

## 최초 49개 항목 (서버 중심)

| # | 기능 | 실제 저장/처리 위치 | 상태 |
|---:|---|---|---|
| 1 | 아이디 로그인 | `POST /api/v1/auth/login`, `users`, `auth_sessions` | 구현 |
| 2 | 로그아웃 | `POST /api/v1/auth/logout` | 구현 |
| 3 | 회원가입 | `POST /api/v1/auth/signup` | 구현 |
| 4 | 아이디 중복확인 | `POST /api/v1/auth/check-id` | 구현 |
| 5 | 휴대전화 인증 요청 | `POST /api/v1/auth/phone/request` | 서버 구현·SMS 업체 연결 필요 |
| 6 | 휴대전화 인증 확인 | `POST /api/v1/auth/phone/confirm` | 구현 |
| 7 | 로그인 세션 확인 | `GET /api/v1/auth/session` | 구현 |
| 8 | 보호자 개인정보 수정 | `PATCH /api/v1/profile` | 구현 |
| 9 | 비밀번호 변경 | `PUT /api/v1/profile` | 구현 |
| 10 | 프로필 사진 업로드 | `POST /api/v1/media`, R2 | 구현 |
| 11 | 회원 탈퇴 | `DELETE /api/v1/profile` | 구현 |
| 12 | 자녀 추가·조회·수정·삭제 | `/api/v1/children` | 구현 |
| 13 | 알림 항목·방해금지 설정 | `/api/v1/notifications` | 설정 저장 구현·실제 푸시 연결 필요 |
| 14 | 기간별 수업 시간표 | `GET /api/v1/sessions` | 구현 |
| 15 | 참가 신청 | `POST /api/v1/reservations` | 구현 |
| 16 | 대기 1명 신청 | `reserve()` | 구현 |
| 17 | 만석 신청 차단 | `SESSION_FULL` | 구현 |
| 18 | 참가 완료·대기 상태 표시 | `myStatus`, `myReservationId` | 구현 |
| 19 | 신청 마감 1시간 | 서버 `booking_closes_minutes` | 구현 |
| 20 | 변경·취소 마감 3시간 | 서버 `change_closes_minutes` | 구현 |
| 21 | 예약 취소 | `DELETE /api/v1/reservations/:id` | 구현 |
| 22 | 동일 자녀·동일 시간 중복 방지 | DB 고유 인덱스+서버 검사 | 구현 |
| 23 | 동시 신청 정원 초과 방지 | 조건부 원자적 INSERT | 자동 테스트 통과 |
| 24 | 취소 시 대기자 자동 참가 전환 | `cancelReservation()` | 자동 테스트 통과 |
| 25 | 관리자 수업 추가 | `POST /api/v1/sessions` | 구현 |
| 26 | 관리자 수업 수정 | `PATCH /api/v1/sessions/:id` | 구현 |
| 27 | 관리자 수업 삭제 | `DELETE /api/v1/sessions/:id` | 구현 |
| 28 | 관리자 수업 열기·닫기·휴강 | 수업 `status` | 구현 |
| 29 | 신청·대기 명단 확인 | `GET /api/v1/sessions/:id/roster` | 구현 |
| 30 | 관리자의 명단 추가·제외 | `POST/DELETE .../roster` | 구현 |
| 31 | 특정 회원 신청 제한·해제 | `/api/v1/admin/restrictions` | 구현 |
| 32 | 주 2회·주 3회 고정수업 | `fixed_schedules` | 구현 |
| 33 | 부모 고정수업 변경 신청 | `POST /api/v1/fixed-schedule-requests` | 구현 |
| 34 | 관리자 고정수업 승인·반려 | `PATCH .../fixed-schedule-requests/:id` | 구현 |
| 35 | 관리자 고정수업 직접 변경 | `PUT /api/v1/fixed-schedules` | 구현 |
| 36 | 고정 타임 정원 확인 | `replaceFixedSchedule()` | 구현 |
| 37 | 결석 신청과 자리 공개 | `POST /api/v1/absences` | 구현 |
| 38 | 정해진 결석 사유 보강권 자동 지급 | `absences`, `makeup_tickets` | 구현 |
| 39 | 기타 사유 관리자 승인·반려 | `PATCH /api/v1/absences/:id` | 구현 |
| 40 | 보강권 조회·유효기간 | `GET /api/v1/makeup-tickets` | 구현 |
| 41 | 보강권으로 수업 신청 | 예약 `bookingType=makeup` | 구현 |
| 42 | 마감 전 보강 취소 시 반환 | `cancelReservation()` | 구현 |
| 43 | 관리자 보강권 지급·차감 | `/api/v1/makeup-tickets` | 구현 |
| 44 | 공지사항 개별 추가·수정·삭제 | `/api/v1/content/notices` | 구현 |
| 45 | FAQ 개별 추가·수정·삭제 | `/api/v1/content/faqs` | 구현 |
| 46 | 프로그램·지도진·시설 개별 CRUD | `/api/v1/content/*` | 구현 |
| 47 | 센터 소개 문구 개별 CRUD | `/api/v1/center` | 구현 |
| 48 | 상담·체험 신청 접수·상태·삭제 | `/api/v1/trials` | 구현 |
| 49 | 슬로우톡·관리자 권한·모든 변경기록 | `/api/v1/chat`, `/admin/users`, `/audit-logs` | 구현 |

기존 일괄 완료 평가는 위 재검토로 정정한다. 원래 판정은 Git 기준점 `5a1714c`에서 확인할 수 있다.
