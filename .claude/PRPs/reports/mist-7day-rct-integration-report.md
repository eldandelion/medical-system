# Implementation Report: MIST 7-Day Social Anxiety RCT Integration (Phase 6)

## Summary
Executed **Phase 6 — Pre-Trial 2-Account Dry Run E2E & Verification** of `mist-7day-rct-integration.plan.md` on branch `feat/mist-7day-rct-integration`. Phases 1–5 were already present as uncommitted WIP in the working tree and were not re-executed.

Phase 6 delivered:
- `e2e/run-trial-e2e.mjs` — automated 2-account (`MIST` + `CONTROL`) protocol dry run against the live backend over real HTTP (fresh students registered on demand; reserved demo students `S2023006`–`S2023010` never mutated; reports written to `e2e/trial-report.{json,md}`).
- `e2e/mock-mist-server.mjs` — deterministic local MIST HTTP stub (no `AXONHUB_API_KEY` required) and wiring in `scripts/run-e2e-full-stack.sh` so the script starts it when `MIST_BASE_URL` is unset, then runs the trial dry run as `[3/3]`.
- Fixes for issues surfaced by the E2E run: staff-role onboarding request guard in mobile `AssessmentsPage`, and a Spring CGLIB proxy crash on `TrialDailyPushService.runDailyPush()`.
- `NotificationSchemaMigration` extended to drop stale MySQL CHECK constraints on `notifications.action_type` and `psychometric_tests.test_type` in existing databases (previous version only handled `notifications.message_code`).
- Full cross-stack validation: unit/integration suites, builds, MD3 audit, `docker compose build`, and real MySQL 8 compose boot on the existing `medical_db` schema.

No commits were created (working tree keeps Phases 1–6 WIP).

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | XL | Phase 6: M; full branch (Phases 1–6): XL |
| Confidence | Not stated in plan (risk mitigations listed in Risks table) | High — all validation levels green |
| Files Changed | 100 entries (~112 files) across the full plan | Phase 6: 4 created + 7 updated (branch working tree: 62 modified + untracked new files/dirs across Phases 1–6) |

## Tasks Completed

| # | Task | Status | Notes |
|---|---|---|---|
| 6.1 | Implement `e2e/run-trial-e2e.mjs` (2-account protocol dry run) & wire into E2E script | [done] Complete | Added `e2e/mock-mist-server.mjs` stub, `MIST_BASE_URL` wiring, `[3/3]` step, `TRIAL_STRICT_DAY_LOCK=false` export, `e2e/.gitignore` entries, CI report upload paths. `./scripts/run-e2e-full-stack.sh` exits 0 with all 3 steps green. |
| 6.2 | Full cross-stack verification, Docker Compose build & JaCoCo gate | [done] Complete | MD3 audit clean; all test suites pass; mobile/frontend builds pass; all 4 images built; real MySQL 8 boot verified migration + schema on existing `medical_db` and clean-schema E2E verified Hibernate DDL from scratch. JaCoCo report generated (no `check` goal exists in `backend/pom.xml`). |
| 1.1–5.5 | Phases 1–5 | Pre-existing WIP | Present in working tree before this session; validated by the test/E2E suites run in Phase 6. |

## Validation Results

| Level | Status | Notes |
|---|---|---|
| Static Analysis | [done] Pass | `npm --prefix frontend run lint` pass; `npm --prefix mobile run lint` pass; MD3 native-tag audit: zero `<input>`/`<textarea>`/`<select>` matches in `mobile/src` and scoped `frontend` trial files (only two comment mentions in test files). |
| Unit Tests | [done] Pass | `mist`: 16 tests OK (1 skipped). `backend` full `./mvnw test`: **798 tests, 0 failures, 0 errors, 0 skipped**, BUILD SUCCESS (JaCoCo report generated; config is report-only). `mobile`: 39 files / 319 tests pass. `frontend`: 105 files / 815 tests pass. |
| Build | [done] Pass | `npm --prefix mobile run build` pass; `npm --prefix frontend run build` pass; `docker compose build` built backend, frontend, mobile, mist images; backend image rebuilt after migration change. |
| Integration | [done] Pass | Final `./scripts/run-e2e-full-stack.sh` exit 0: `[1/3]` browser role crawl 213 requests / 55 unique endpoints / 0 failures; `[2/3]` API E2E PASS 44 / FAIL 0 / SKIP 0; `[3/3]` 2-account trial dry run PASS 109 / FAIL 0 / SKIP 1 (arm-pairing fallback path exercised; the skipped check is the block arm-balance assertion, which only applies when no fallback is used). |
| Edge Cases | [done] Pass | Real MySQL 8 (`medical_db`, pre-existing data): backend logs show `Dropping stale MySQL CHECK constraint 'psychometric_tests_chk_1' on psychometric_tests: (\`test_type\` in (1..13))` (and earlier `notifications_chk_1` for `action_type` 0..11); 0 CHECK constraints remain on both tables; rolled-back inserts with `test_type` 14 (`LSAS_SR`) and 15 (`COMM_SELF_EFFICACY`) succeed; `notifications` rows preserved (49); all 7 trial tables plus `assessment_assignments.trial_timepoint` and new `practice_session_logs` / `daily_short_measures` columns present. Compose services healthy: backend, mist, mobile (`:3005` HTTP 200 + `/api` proxy 200); frontend image verified on temporary host port `13002` on `medical-system_app-network` (HTTP 200 + `/api` proxy 200). Clean schema is exercised on every E2E run via freshly recreated `medical_db_e2e`. |

## Files Changed

| File | Action | Lines |
|---|---|---|
| `e2e/mock-mist-server.mjs` | CREATED | +312 |
| `e2e/run-trial-e2e.mjs` | CREATED | +1154 |
| `mobile/src/pages/AssessmentsPage.staff.test.tsx` | CREATED | +49 |
| `backend/src/test/kotlin/com/medicalsystem/backend/config/NotificationSchemaMigrationTest.kt` | CREATED | +71 |
| `scripts/run-e2e-full-stack.sh` | UPDATED | branch diff +24 / -2 (MIST mock start, `E2E_MIST_PORT`, cleanup, step `[3/3]`) |
| `.github/workflows/deploy.yml` | UPDATED | +2 (upload `e2e/trial-report.md` & `.json`); branch diff +27 / -4 |
| `e2e/.gitignore` | UPDATED | +2 (`trial-report.json`, `trial-report.md`); branch diff +2 / -0 |
| `mobile/src/pages/AssessmentsPage.tsx` | UPDATED | staff-role guard on student-only onboarding status effect; branch diff +121 / -4 |
| `backend/src/main/kotlin/com/medicalsystem/backend/service/TrialDailyPushService.kt` | UPDATED | explicit no-arg `runDailyPush()` overload (+2); branch diff +109 / -35 |
| `backend/src/main/kotlin/com/medicalsystem/backend/config/NotificationSchemaMigration.kt` | UPDATED | rewritten (71 lines) to handle `notifications.message_code`, `notifications.action_type`, `psychometric_tests.test_type`; branch diff +43 / -26 |
| `backend/src/test/kotlin/com/medicalsystem/backend/integration/TrialDailyMeasureIntegrationTest.kt` | UPDATED | +1 daily-push proxy/HTTP test; branch diff +128 / -15 |

(For files that also contain Phases 1–5 WIP, "branch diff" is vs `HEAD`; Phase 6 touch is described in the Lines column.)

## Deviations from Plan

1. **Fallback-arm day-1 measure arm tracking (`e2e/run-trial-e2e.mjs`)** — WHAT: added `measureArm` on the local account record and assert the day-1 measure against `measureArm || trialArm`. WHY: when the deterministic arm-pairing fallback runs (`TrialAdmin` unenroll + enroll opposite arm with `immediateDayOne: true`), the existing day-1 measure row is not rewritten and keeps the arm assigned at randomization; export handles this by preferring active enrollment and resolving measures by `studyCode`.
2. **Explicit no-arg `runDailyPush()` overload (`TrialDailyPushService.kt`)** — WHAT: replaced Kotlin default argument `runDailyPush(clock: Clock = this.clock)` with a no-arg overload delegating to `runDailyPush(clock)`. WHY: Spring CGLIB proxying passes `null` for Kotlin default parameters, causing `NullPointerException: Parameter specified as non-null is null ... parameter clock` on every call from the controller/scheduler.
3. **Staff-role guard (`AssessmentsPage.tsx`)** — WHAT: `TEACHER`/`HEAD_COUNSELLOR` no longer request student-only `GET /api/trial/onboarding/status` and do not render the trial onboarding banner. WHY: browser role crawl hit 403 `TRIAL_ACCESS_DENIED` for staff tabs; added regression test `AssessmentsPage.staff.test.tsx`.
4. **`NotificationSchemaMigration` scope extended** — WHAT: now also drops stale CHECK constraints on `notifications.action_type` and `psychometric_tests.test_type`, using generic table-qualified `ALTER TABLE ... DROP CHECK`, with per-table failure isolation. WHY: real MySQL boot showed pre-existing `psychometric_tests_chk_1` (`test_type` 1..13) would reject the appended `LSAS_SR` (14) and `COMM_SELF_EFFICACY` (15) enum values persisted by `StudentHealthProfileMapper`; `ddl-auto=update` does not alter existing CHECK constraints.
5. **JaCoCo gate** — WHAT: ran `./mvnw test` with JaCoCo report generation only. WHY: `backend/pom.xml` configures `prepare-agent` + `report` executions and has no `check` goal / coverage threshold.
6. **Compose runtime prerequisites / port conflicts** — WHAT: backend started with an ephemeral inline `JWT_SECRET` (never printed) and `MIST_ALLOW_UNCONFIGURED_LLM=true`; frontend image validated on temporary host port `13002` attached to `medical-system_app-network`; mobile validated through compose on `:3005`. WHY: `jwt.secret=${JWT_SECRET:}` has no default and `JwtService` refuses to start without a ≥48-byte secret; `mist` needs `MIST_ALLOW_UNCONFIGURED_LLM=true` when `AXONHUB_API_KEY` is unset; unrelated containers occupy host ports 3000 (`oracle-10.9.0.80`) and 8080 (`www-10.9.0.5`), and the frontend nginx upstream `backend` requires the compose network.
7. **`TRIAL_STRICT_DAY_LOCK=false` exported by `scripts/run-e2e-full-stack.sh`** — needed so the dry run can exercise non-today dates deterministically.
8. **CI artifact upload** — added `e2e/trial-report.md` and `e2e/trial-report.json` to the existing E2E report upload step in `.github/workflows/deploy.yml`.

## Issues Encountered

1. **Browser role crawl 403 on staff login tabs** — `MOBILE_TEACHER:login` and `MOBILE_HC:login` requested student-only onboarding status. Fixed by guarding the effect with `isStaffRole` in `AssessmentsPage.tsx` and adding `AssessmentsPage.staff.test.tsx`. Role crawl re-run: 0 failures.
2. **Daily-push HTTP 500 (`NullPointerException` for `clock`) through Spring CGLIB proxy** — fixed with explicit no-arg overload in `TrialDailyPushService.kt` + regression test in `TrialDailyMeasureIntegrationTest.kt`; full suite 798 tests green.
3. **Stale MySQL CHECK constraint `psychometric_tests_chk_1` in existing `medical_db`** — Hibernate-created constraint only allowed `test_type` 1..13; a rolled-back probe insert with `test_type=14` failed with `ERROR 3819`. Fixed by extending `NotificationSchemaMigration` + unit tests; rebuilt image; redeployed; log confirms drop; probe inserts with `test_type=14/15` now succeed and roll back.
4. **Fallback path leaves day-1 measure arm as pre-fallback arm** — handled proactively with `measureArm` tracking (see Deviations #1).
5. **Standalone frontend container exited (`host not found in upstream "backend"`)** — nginx config proxies to compose service name; resolved by attaching the temporary validation container to `medical-system_app-network` (static 200, `/api` proxy 200).
6. **`docker compose up -d --no-build mobile` recreated backend without `JWT_SECRET`, causing a restart loop** — stopped the container, then recreated backend with the rebuilt image and required env vars after the build finished; backend healthy.

## Tests Written

| Test File | Tests | Coverage |
|---|---|---|
| `mobile/src/pages/AssessmentsPage.staff.test.tsx` | 2 tests | `TEACHER` and `HEAD_COUNSELLOR` render scales, never call `getOnboardingStatus`, and do not render the trial onboarding banner |
| `backend/src/test/kotlin/com/medicalsystem/backend/config/NotificationSchemaMigrationTest.kt` | 2 tests | Drops stale `action_type` / `message_code` / `test_type` CHECK constraints, keeps up-to-date and non-enum constraints, continues across tables when one `information_schema` query fails |
| `backend/src/test/kotlin/com/medicalsystem/backend/integration/TrialDailyMeasureIntegrationTest.kt` | +1 test (5 total) | No-arg `runDailyPush()` through Spring proxy and `POST /api/research/trial/daily-push` returns a summary with `failed = 0` |
| `e2e/run-trial-e2e.mjs` | 110 checks (109 pass / 0 fail / 1 skip) | 2-account protocol dry run: onboarding/consent/LSAS-SR/randomization, daily 4-item measures + conditional validation, MIST & Control training, crisis signal elevation, help request + audit, blind dual rating, anonymized CSV/JSON export, idempotency |

## Next Steps
- [ ] Review the Phases 1–6 working tree diff via `/code-review`
- [ ] Commit and open a PR via `/prp-pr` (nothing has been committed yet; on `feat/mist-7day-rct-integration`)
- [ ] For a full local compose stack: free host port 3000 (currently held by unrelated `oracle-10.9.0.80`), supply `JWT_SECRET` (≥48 bytes), and set `MIST_ALLOW_UNCONFIGURED_LLM=true` when no `AXONHUB_API_KEY` is available
- [ ] Compose services `backend`, `mist`, `mobile` started during verification are left running (healthy) alongside pre-existing `db` and `minio`; stop with `docker compose stop backend mist mobile` when no longer needed
