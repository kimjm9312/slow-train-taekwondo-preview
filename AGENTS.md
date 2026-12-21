# Slow Train professional development policy

## 모든 작업에 먼저 적용할 추가 지침 (2026-12-16)

1. 저장소 루트 기준 [전체 마스터 원문](docs/MASTER-PROMPT.txt)을 작업 시작 전에 직접 끝까지 읽는다. 길면 나누어 읽고, 자동 문맥에 포함됐다고 가정하지 않는다. 이 파일은 짧은 진입점이다. 원문을 읽지 못하면 알리고 추측으로 대신하지 않는다.
2. 기존 프로젝트의 연속 작업이다. README.md, docs/REQUIREMENTS.md, docs/FEATURE-MATRIX.md, docs/DEVELOPER-HANDOFF.md, docs/OPERATIONS.md와 최신 검토 기록을 확인한다. 사용자 승인 기획·디자인·데이터·기술·Git 이력을 보존한다. 신규 착수·예시 폴더·결제·AI·스토어 절차는 실제 해당하고 승인된 범위에서만 적용한다.
3. 아래 기존 기준을 유지한다. **과거 자동 저장 위임은 검증한 별도 작업 브랜치의 커밋·푸시 및 검토용 PR까지다.** 아래 자동 main 병합 문장은 이전 위임 기록이며 현재 승인으로 쓰지 않는다. 기본 브랜치 반영과 배포(자동 배포 포함)는 각각 사전 명시 승인이 필수다. 배포 유발 여부가 불분명하면 확인하고 멈춘다. 기존 지침을 삭제·완화하거나 충돌을 해소해야 하면 먼저 이유·대안을 설명하고 승인받는다.
4. 변경 전 원격·브랜치·미저장 작업·권한과 영향을 확인한다. 진단 요청은 진단만 한다. 제안은 대상·이유·위험·우선순위·시험·복구를 제시하고 범위 밖 기능, 삭제, 재구성, DB/데이터, 서버 설정, 디자인, 유료 작업, 외부 공개는 승인 전에 실행하지 않는다. 다른 사람의 변경을 덮어쓰거나 이력을 재작성하지 않는다.
5. 기능별 독립 변경과 서버 권한 검증, 입력 검증, 접근성·실패/재시도·동시성·성능·호환성 시험을 적용한다. 실제 개인정보·인증자료는 소스, 예시, 로그, AI 입력, PR에 남기지 않는다. 테스트와 실서비스를 분리하고 외부 연동·비용·정책·법무 확인 및 장애 대응·복구까지 해당 범위에서 기록한다.
6. 변경과 함께 관련 명세, 상태표, 실행·운영·인계 문서, 변경 이력과 다음 작업을 갱신한다. 새 환경에서도 AI 없이 재현 가능해야 한다. 실제 구현/모의/부분/미검증을 분리하고 실행한 시험과 한계, 저장 경로, 원격 SHA·PR·배포 상태, 소유권·추가 승인 필요 사항을 보고한다. 전체 원문 중 해당하는 세부 요건은 이 요약으로 대체하지 않는다.

## 기존 내용 보존 (2026-12-21)

기획된 제목·멘트·설명·기능·화면을 기본으로 유지해 확장한다. 변경 전 기준 커밋과 변경 후 웹·모바일의 표시 문구, 동작, 진입 경로를 비교한다. 승인한 제거만 적용한다. 설정값에 따라 안내가 바뀌면 기본 설정에는 기존 표현을 유지한다. 정확성·보안과 충돌하면 대안과 차이를 먼저 설명한다. 기존 체험판과 서버 앱을 혼동하지 않는다.

## Original engineering standards

This policy applies to the entire repository. Treat Slow Train as a professional
full-stack application prototype, not as a static design mock or a single HTML
demo.

## Required implementation standard

- Implement every requested feature as real application code. Do not satisfy a
  request with a visual-only button, hard-coded operational data, or an
  in-memory placeholder unless the user explicitly requests a visual mock.
- For durable features, implement the complete vertical slice as applicable:
  database schema and migration, server-side business rule, API route,
  authorization, web UI, mobile UI, audit trail, and automated test.
- Keep create, read/list, update, and delete operations independently callable.
  Each operation must target one resource or record, validate its own input,
  enforce its own authorization, and return an explicit result.
- Keep additions, edits, deletions, approvals, rejections, grants, revocations,
  opening, and closing as separate actions when they have different business
  meanings. Do not hide multiple unrelated mutations behind one generic action.
- Administrators must be able to manage each supported resource individually.
  Parent accounts may access and change only records they own unless a specific
  rule grants additional access.
- Persist operational data in D1 through the repository layer. Source-embedded
  data is permitted only as clearly identified development seed data.
- Record important mutations in `audit_logs`, including actor, action, target,
  timestamp, and relevant before/after context when appropriate.
- Enforce booking capacity, duplicate prevention, deadlines, wait-list
  promotion, ticket consumption, and other invariants on the server. Never rely
  on a disabled UI button as the final safeguard.
- Use atomic database conditions or transactions for concurrency-sensitive
  operations so simultaneous requests cannot exceed capacity or duplicate a
  reservation.
- Clearly distinguish implemented behavior from external integrations. SMS,
  push delivery, store signing, and similar provider work must not be reported
  as complete until the real provider is connected and tested.
- Never commit credentials, access tokens, private keys, production personal
  data, or generated local database state.

## Change workflow

1. Inspect the current implementation and affected data model before editing.
2. Implement additions, modifications, and removals in the smallest coherent
   feature modules rather than accumulating unrelated logic in one file.
3. Update `docs/FEATURE-MATRIX.md` and developer handoff documentation whenever
   feature status, API behavior, permissions, or an external dependency changes.
4. Add or update tests for the changed business rules and failure paths.
5. Run web type checking, mobile type checking, API integration tests, and the
   production build in proportion to the change.
6. Do not call a feature complete while required server, persistence,
   authorization, or failure handling is missing.

## Git and GitHub history

- Create a feature branch from the latest `main` for each user-requested task.
- Split commits by functional responsibility. Examples include database,
  authentication, booking, admin CRUD, web UI, mobile UI, tests, and docs.
- Do not squash functionally separate commits when preserving development
  history. Use a normal merge so the feature commits remain visible on `main`.
- Stage only the files that belong to the current functional commit.
- After validation, push the branch to
  `kimjm9312/slow-train-taekwondo-preview`, open a pull request, and merge the
  completed work into `main` under the user's standing instruction to save
  Slow Train changes to GitHub automatically.
- Verify the remote `main` commit and changed file list after merging. Do not
  report GitHub completion based only on a local commit.

## Completion report

Report what is fully implemented, what was tested, what was saved to GitHub,
and what still requires an external service or store-release step. Avoid
describing a prototype as a production-ready release when those steps remain.
