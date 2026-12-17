# Plan: MIST 7-Day Social Anxiety RCT Integration

## Summary
Integrate the `mist/` FastAPI multi-agent roleplay engine into the Medical System monorepo to execute the Dec 7, 2026 7-day Social Anxiety Randomized Controlled Trial (RCT) protocol end-to-end across containerized MIST service (`mist/`), Spring Boot/Kotlin backend (`backend/`), Student mobile intake & training PWA (`mobile/`), and Researcher/Clinician/Blind-Rater desktop console (`frontend/`). This adds LSAS-SR & Communication Self-Efficacy clinical scales, consent/screening/variable-block 1:1 randomization, 4-item protocol daily short measures (`PROTOCOL_20261207_v1`), live MIST proxy + Control scripted training workspaces, blinded Day 1 vs Day 7 behavioral task scoring, student help escalation + MIST feedback auditing, anonymized CSV/JSON research exports, and a 2-account pre-trial dry-run E2E suite.

## User Story
As a clinical researcher, student participant, and blind behavioral rater in the MIST 7-day social anxiety RCT,
I want an integrated, single-login trial workflow connecting screening/randomization, MIST/Control training sessions, daily 4-item mood/avoidance check-ins, crisis detection, blinded scenario scoring, and anonymized statistical export,
So that the full 7-day trial protocol runs deterministically in production Docker containers with zero PII leakage in research outputs and full clinical safety escalation.

## Problem → Solution
- **Current state**: `mist/` runs only as a standalone local CLI (`127.0.0.1:8765`) with 25 general scenarios and untracked `.mist/` artifacts; `backend/` has partial scaffolding (`TrialEnrollmentEntity`, legacy 5-item `A2a_v1` `DailyShortMeasureEntity`, `PracticeSessionLogEntity`, `SupportContactLogEntity`, `ExternalRiskEventService`, `ResearchSubjectService`) disconnected from `mist/`; `mobile/` has assessment/referral/profile tabs with no student notifications or trial training UI; `frontend/` has no trial cohort, randomization, blind rating, MIST audit, or export views.
- **Desired state**: Containerized `mist` service wired on `app-network` with 28 scenes (25 + 3 frozen RCT scenarios) and crisis metadata screening; Spring Boot backend orchestrating consent/LSAS-SR screening/1:1 variable-block randomization, MIST HTTP proxy + Control script engine, blinded Day 1/Day 7 behavioral evaluation, 4-item `PROTOCOL_20261207_v1` daily measures, help/audit tracking, and anonymized CSV/JSON export; `mobile/` serving exclusively all student trial workflows; `frontend/` serving exclusively researcher/admin/HC/blind-rater workflows; CI/CD & E2E covering the 2-account dry-run flow.

## Metadata
- **Complexity**: XL
- **Source PRD**: N/A (Dec 7, 2026 RCT HTML Protocol + User-Confirmed Scope & Decisions)
- **PRD Phase**: N/A (6-Phase Multiphase Implementation Plan)
- **Estimated Files**: 100 entries (~112 files across `mist/`, `backend/`, `mobile/`, `frontend/`, `e2e/`, `scripts/`, `.github/workflows/`, `docker-compose.yml`)

---

## UX Design

### Before

#### Student Mobile (`mobile/`)
```
┌──────────────────────────────────────────────┐
│ Header: 中南大学 · 心理普查 | [Theme Toggle]   │
├──────────────────────────────────────────────┤
│ AssessmentsPage:                             │
│  [全部] [未完成] [已完成]                     │
│  └─ comprehensive_student_intake_survey      │
│  (No trial onboarding, no MIST/Control       │
│   training, no notifications tab, no         │
│   4-item daily short measure UI)             │
├──────────────────────────────────────────────┤
│ Bottom Nav (3 tabs):                         │
│ [问卷测评]      [就医转诊]      [个人中心]    │
└──────────────────────────────────────────────┘
```

#### Researcher / Trial Admin / Blind Rater Web (`frontend/`)
```
┌───────┬──────────────────────────────────────┐
│ CSU   │ Header: Search | Profile             │
├───────┼──────────────────────────────────────┤
│ 控制  │ TrialAdminPage:                      │
│ 通知  │  控制面板 / 通知中心 / 人员管理 /    │
│ 人员  │  转诊管理 (No cohort funnel, no      │
│ 转诊  │  1:1 randomization, no progress/help │
│       │  resolution, no blind rater queue,   │
│       │  no MIST audit, no CSV/JSON export)  │
└───────┴──────────────────────────────────────┘
```

### After

#### Student Mobile (`mobile/`) — Exclusive Student Trial Home
```
┌───────────────────────────────────────────────────────────┐
│ Header: 中南大学 · 自主训练 (or 心理普查/消息/转诊/档案)  │
├───────────────────────────────────────────────────────────┤
│ Tab 0 问卷测评: Standard scales + LSAS-SR / 沟通效能      │
│   └─ TrialOnboardingWizard banner/entry (Consent ->       │
│      LSAS-SR >= 38 gate -> Covariates -> Day 1 2-turn     │
│      Behavioral Task -> 1:1 Randomization Arm Reveal)     │
│                                                           │
│ Tab 1 自主训练 (TrialHubPage):                            │
│   ├─ 7-Day Protocol Roadmap (Day 1..7 + Daily Check-in)   │
│   ├─ DailyShortMeasureSheet (4-item PROTOCOL_20261207_v1) │
│   │   q1 心情 0-10 | q2 有无交往机会 -> conditional q3/q4 │
│   ├─ MIST Arm: MistTrainingWorkspace (Day 2/4/6 scenarios │
│   │   Dialogue + Coaching chips + Report + Re-practice +  │
│   │   Active/Tech-Wait Timer + Pause/Skip/Abandon +       │
│   │   Separate "人工求助" Dialog -> TrialHelpRequest)     │
│   └─ Control Arm: ControlTrainingWorkspace (Fixed script  │
│       + Preset reply + Checklist + Re-practice + Help)    │
│                                                           │
│ Tab 2 消息通知 (NotificationsPage) [unread badge]:        │
│   ├─ DAILY_LOG_REMINDER -> tap opens DailyShortMeasureSheet│
│   └─ Assessment / Referral notifications + mark-read      │
├───────────────────────────────────────────────────────────┤
│ Bottom Nav (5 tabs for STUDENT; 4 tabs preserved TEACHER):│
│ [问卷测评] [自主训练] [消息通知●] [就医转诊] [个人中心]   │
└───────────────────────────────────────────────────────────┘
```

#### Researcher / Admin Web (`frontend/`)
```
┌───────┬───────────────────────────────────────────────────┐
│ CSU   │ Header: Search | Profile                          │
├───────┼───────────────────────────────────────────────────┤
│ 控制  │ TrialAdminPage / HeadCouncillorPage New Tabs:     │
│ 通知  │  ├─ 试验入组与随机 (TrialCohortView):             │
│       │  │   Funnel stats (Screened/Consented/Eligible/   │
│ 试验  │  │   Randomized/Dropped), Deferral/Dropout modal, │
│ 入组  │  │   1:1 Variable-Block Randomizer, Audited       │
│       │  │   /resolve/{studyCode} Modal (TA & HC only)    │
│ 试验  │  ├─ 试验进度与支持 (TrialProgressAndSupportView): │
│ 进度  │  │   7-Day Matrix (studyCode/aliasDisplay only),  │
│       │  │   Manual Practice Log, Help Escalation Queue   │
│ 盲法  │  ├─ 盲法评分队列 (BlindBehavioralRatingView):     │
│ 评分  │  │   Blinded Day 1 vs Day 7 2-turn transcripts    │
│       │  │   (arm/timepoint hidden) + 0-2 x 2 scoring     │
│ 审计  │  └─ MIST审计与导出 (MistFeedbackAuditAndExport):  │
│ 导出  │      MIST transcript vs coaching/report audit +   │
│       │      4-item daily log + CSV/JSON anonymized export│
└───────┴───────────────────────────────────────────────────┘
```

#### Blind Rater Web (`frontend/` — `TrialAdminPage`, `HeadCouncillorPage`, `DoctorPage`)
```
┌───────────────────────────────────────────────────────────┐
│ 盲法行为任务评分队列 (Zero studyCode / trialArm / Day #)  │
├───────────────────────────────────────────────────────────┤
│ Queue Item #blindToken (Rater 1 / Rater 2 status)         │
│  ├─ Scenario Prompt (New Situation Transfer Task)         │
│  ├─ Turn 1 User Utterance -> Fixed NPC Reply -> Turn 2    │
│  └─ Rubric Sliders/Chips:                                 │
│      • Criterion 1: 明确表达与开口清晰度 (0 / 1 / 2)      │
│      • Criterion 2: 边界/需求陈述与推进 (0 / 1 / 2)       │
│      • Total Auto: 0..4 + Optional Rating Note -> Submit    │
└───────────────────────────────────────────────────────────┘
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| `mobile/` Bottom Nav (`STUDENT`) | 3 tabs (`问卷测评`, `就医转诊`, `个人中心`) | 5 tabs (`问卷测评`, `自主训练`, `消息通知`, `就医转诊`, `个人中心`) | Teacher (`TEACHER` / `HEAD_COUNSELLOR`) keeps 4 tabs (`问卷测评`, `发放问卷`, `转诊进度`, `个人中心`) so `teachertab.test.tsx` remains intact. |
| `mobile/` Notifications | No notifications UI | `NotificationsPage` + unread `show-badge`/`badge-value` + `OPEN_DAILY_MEASURE` deep-link | Tapping `DAILY_LOG_REMINDER` opens `DailyShortMeasureSheet` directly. |
| Daily Short Measure | 5-item `A2a_v1` (backend only, no student UI) | 4-item `PROTOCOL_20261207_v1` (`q1` 0..10, `q2` Boolean, conditional `q3` Boolean + `q4` 0..10) | Legacy `q2_anhedonia`..`q5_avoided_exchanges` kept nullable in DB for `ddl-auto=update`. |
| MIST Chat & Control Arm | CLI-only `mist/mist_service.py` | Integrated `TrialSessionController` proxy + `ControlTrainingWorkspace` + separate Help Modal | Chat input never doubles as study help desk; crisis metadata bridges to `ExternalRiskEventService`. |
| `frontend/` Trial Ops | Only `TrialAdminPage` referrals & `MedicalStaffManagementView` | Dedicated `TrialCohortView`, `TrialProgressAndSupportView`, `BlindBehavioralRatingView`, `MistFeedbackAuditAndExportView` (with `BlindBehavioralRatingView` exposed to `TrialAdminPage`, `HeadCouncillorPage`, and `DoctorPage` for Rater 2) | All student trial pages excluded from `frontend/`; researcher metrics keyed strictly by `studyCode` / `aliasDisplay`. |

---

## Mandatory Reading

Files that MUST be read before implementing each area:

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 (critical) | `mist/build_mist.py` | 18, 85-112 | `SCENARIO_LIMIT = 25` slices `data.py`; must raise limit or remove slice when adding 3 trial scenarios. |
| P0 (critical) | `mist/mist_service.py` | 38-128, 256-383 | `AxonHub`, `axonhub_tls_context()`, `create_app`, `/v1/chat-messages` output metadata & `main()` CLI flags. |
| P0 (critical) | `mist/test_mist.py` | 142-190 | Hardcoded `len(source_scenes), 25` and `blog/` historical test failing when `blog/` is absent. |
| P0 (critical) | `mist/test_mist_service.py` | 295-312 | Hardcoded `{"status": "ok", "scenarios": 25}` assertion. |
| P0 (critical) | `backend/src/main/kotlin/com/medicalsystem/backend/model/DailyShortMeasureContent.kt` | 1-83 | Replace `A2a_v1` 5-item set with `PROTOCOL_20261207_v1` 4-item schema. |
| P0 (critical) | `backend/src/main/kotlin/com/medicalsystem/backend/entity/DailyShortMeasureEntity.kt` | 22-88 | Nullable legacy column preservation + new `q2_had_opportunity`, `q3_avoided`, `q4_tension_score`. |
| P0 (critical) | `backend/src/main/kotlin/com/medicalsystem/backend/service/TrialDailyPushService.kt` | 43-295 | Push logic, `submitDailyLog` validation, `getTrialResults`, notification payload. |
| P0 (critical) | `backend/src/main/kotlin/com/medicalsystem/backend/model/PsychometricTestType.kt` & `converter/EnumConverters.kt` | 1-17; 7-15, 83-87 | 1-based ordinal converter (`id - 1`): MUST append new enum constants at the END only. |
| P0 (critical) | `backend/src/main/kotlin/com/medicalsystem/backend/config/AssessmentCatalogLoader.kt` & `repository/AssessmentScaleRepositoryAdapter.kt` | 76-82, 208-283, 376-387; 10-41 | `AssessmentService` queries `AssessmentScaleRepositoryAdapter` (`scaleDetailsMap`), NOT `standaloneSurveysMap`! |
| P0 (critical) | `backend/src/main/kotlin/com/medicalsystem/backend/service/ThreeTierScreeningEvaluator.kt` & `resources/alert-rules.yml` | 102-195; 1-35 | Risk rules evaluate across ALL submitted answers; new scales must avoid `ghq_*`/`phq9_*`/`gad7_*`/`nssi_*`/`G31`/`adhd_*` codes. |
| P0 (critical) | `backend/src/main/kotlin/com/medicalsystem/backend/config/NotificationSchemaMigration.kt` | 17-54 | Drops stale MySQL `CHECK` constraints on `notifications` (`message_code` + expand to `action_type`). |
| P0 (critical) | `backend/src/main/kotlin/com/medicalsystem/backend/service/ExternalRiskEventService.kt` & `service/ResearchSubjectService.kt` | 35-258; 37-240 | Idempotent risk escalation & audited `studyCode <-> studentId` isolation (`TRIAL_ADMIN`, `HEAD_COUNSELLOR` only). |
| P1 (important) | `backend/src/main/kotlin/com/medicalsystem/backend/service/TrialPracticeLogService.kt` & `entity/PracticeSessionLogEntity.kt` | 35-240; 18-136 | Existing upsert semantics & invariants (`practiceNumber 1..3`, `hadTechnicalIssue`/`issueSeconds` exclusivity). |
| P1 (important) | `backend/src/main/kotlin/com/medicalsystem/backend/controller/TrialDailyMeasureController.kt`, `TrialResearchController.kt`, `TrialPracticeLogController.kt` | all | Exact role guard & URL conventions (`/api/trial/**` vs `/api/research/**`). |
| P1 (important) | `mobile/src/StudentApp.tsx`, `mobile/src/types/material-web.d.ts`, `mobile/src/api/intakeApi.ts` | all | Tab bar wiring, Lit attribute types (`show-badge`/`badge-value`), token fetch wrapper. |
| P1 (important) | `frontend/src/pages/TrialAdminPage.tsx`, `HeadCouncillorPage.tsx`, `utils/notificationText.ts`, `mocks/handlers.ts` | 33-366; 44-414; 20-111; 158-225 | Admin/HC layouts, notification strings, MSW non-4xx-swallowing bypass pattern. |
| P2 (reference) | `docker-compose.yml`, `.github/workflows/deploy.yml`, `.github/workflows/rollback.yml`, `mobile/nginx.conf`, `frontend/nginx.conf`, `scripts/run-e2e-full-stack.sh` | all | Container network, CI matrix, proxy timeouts, E2E runner harness. |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| `@material/web` `md-navigation-tab` badges | Installed `mobile/node_modules/@material/web/labs/navigationtab/internal/navigation-tab.d.ts:26-27` | Uses Lit attributes `show-badge` (boolean) and `badge-value` (string, e.g., `"3"` or `"99+"`), NOT `badge`. Add both to `mobile/src/types/material-web.d.ts`. |
| JDK 17 `java.net.http.HttpClient` + Spring `SseEmitter` / `RestClient` | JDK 17 standard lib + Spring Boot 4.1 (`spring-boot-starter-web`) | No new Maven dependencies needed. Use `java.net.http.HttpClient.newBuilder().connectTimeout(...)` with `HttpRequest.newBuilder().timeout(Duration.ofSeconds(900))` for long-running multi-LLM MIST dialogue/coaching/report turns; keep `RestClient` or `HttpClient` out of `@Transactional` DB connections to prevent HikariCP pool exhaustion! |
| Hibernate `spring.jpa.hibernate.ddl-auto=update` on MySQL 8 | MySQL 8 + Hibernate 6/7 behavior verified in `NotificationSchemaMigration.kt:12-16` | `ddl-auto=update` NEVER drops obsolete `NOT NULL` or `CHECK` constraints automatically. Never drop existing columns (`q2_anhedonia`, etc.) while legacy queries/tests might touch schema; make new fields nullable or defaulted, keep legacy fields nullable, and extend `NotificationSchemaMigration` for both `message_code` and `action_type`. |

---

## Patterns to Mirror

### NAMING_CONVENTION
```kotlin
// SOURCE: backend/src/main/kotlin/com/medicalsystem/backend/entity/DailyShortMeasureEntity.kt:22-37
@Entity
@Table(
    name = "daily_short_measures",
    uniqueConstraints = [UniqueConstraint(name = "uk_daily_measure_student_date", columnNames = ["student_id", "log_date"])],
    indexes = [
        Index(name = "idx_daily_measure_enrollment", columnList = "enrollment_id"),
        Index(name = "idx_daily_measure_date", columnList = "log_date")
    ]
)
class DailyShortMeasureEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    @Column(name = "student_id", nullable = false)
    val studentId: Long,
```
- Classes/Components: `PascalCase`; methods/properties: `camelCase`; DB tables/columns: plural `snake_case`; enums: `SCREAMING_SNAKE_CASE`; backend error codes: `SCREAMING_SNAKE_CASE` constants (no localized UI sentences in backend DTOs).

### ERROR_HANDLING
```kotlin
// SOURCE: backend/src/main/kotlin/com/medicalsystem/backend/exception/GlobalExceptionHandler.kt:12-42,74-85
    @ExceptionHandler(NotFoundException::class)
    fun handleNotFound(e: NotFoundException): ResponseEntity<Map<String, String>> {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
            .body(mapOf("error" to (e.message ?: "Resource not found")))
    }

    @ExceptionHandler(ForbiddenException::class)
    fun handleForbidden(e: ForbiddenException): ResponseEntity<Map<String, String>> {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
            .body(mapOf("error" to (e.message ?: "Forbidden")))
    }

    @ExceptionHandler(ConflictException::class)
    fun handleConflict(e: ConflictException): ResponseEntity<Map<String, String>> {
        return ResponseEntity.status(HttpStatus.CONFLICT)
            .body(mapOf("error" to (e.message ?: "Conflict")))
    }

    @ExceptionHandler(ValidationException::class)
    fun handleValidation(e: ValidationException): ResponseEntity<Map<String, String>> {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
            .body(mapOf("error" to (e.message ?: "Bad request")))
    }
```

### LOGGING_PATTERN
```kotlin
// SOURCE: backend/src/main/kotlin/com/medicalsystem/backend/service/TrialDailyPushService.kt:53,167-170,198
    private val logger = LoggerFactory.getLogger(TrialDailyPushService::class.java)
    // ...
                logger.error(
                    "Trial push failed: student={} enrollment={} date={}",
                    enrollment.studentId, enrollment.id, today, ex
                )
    // ...
        logger.info("Trial short measure dispatched: student={} day={} date={}", enrollment.studentId, trialDay, logDate)
```
- Never log raw student PII (names, phone numbers, ID cards, or chat transcripts) at `INFO`/`WARN`/`ERROR`; log `studyCode`, `enrollmentId`, `trialDay`, `status`, or exception class name.

### REPOSITORY_PATTERN
```kotlin
// SOURCE: backend/src/main/kotlin/com/medicalsystem/backend/repository/TrialEnrollmentJpaRepository.kt:6-11
interface TrialEnrollmentJpaRepository : JpaRepository<TrialEnrollmentEntity, Long> {
    fun findAllByActiveTrue(): List<TrialEnrollmentEntity>
    fun findByStudyCode(studyCode: String): List<TrialEnrollmentEntity>
    fun findByStudentId(studentId: Long): List<TrialEnrollmentEntity>
    fun existsByStudentIdAndActiveTrue(studentId: Long): Boolean
}
```

### SERVICE_PATTERN
```kotlin
// SOURCE: backend/src/main/kotlin/com/medicalsystem/backend/service/TrialPracticeLogService.kt:37-46,205-217
@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class TrialPracticeLogService(
    private val practiceLogRepository: PracticeSessionLogJpaRepository,
    private val supportLogRepository: SupportContactLogJpaRepository,
    private val researchSubjectRepository: ResearchSubjectRepository,
    transactionManager: PlatformTransactionManager
) {
    private val upsertTransaction = TransactionTemplate(transactionManager).apply {
        propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW
    }
    // ...
    private fun normalizeAndValidateStudyCode(raw: String): String {
        val normalized = raw.trim().uppercase()
        if (normalized.isEmpty() || normalized.length > MAX_STUDY_CODE_LENGTH) {
            throw ValidationException(ERROR_INVALID_STUDY_CODE)
        }
        return normalized
    }
```
- IMPORTANT: Never hold a DB transaction open across outbound HTTP calls to `mist`! Fetch/lock state in short transaction -> execute HTTP call -> persist reply/turn in second transaction (matching `ExternalRiskEventService.kt:106-119`).

### CONTROLLER_ROLE_PATTERN
```kotlin
// SOURCE: backend/src/main/kotlin/com/medicalsystem/backend/controller/TrialDailyMeasureController.kt:25-62
@RestController
@RequestMapping("/api/trial/daily-measure")
class TrialDailyMeasureController(
    private val trialDailyPushService: TrialDailyPushService
) {
    companion object {
        val DEFINITION_ALLOWED_ROLES = setOf(
            UserRole.STUDENT,
            UserRole.TRIAL_ADMIN,
            UserRole.SYSTEM_ADMIN
        )
        val LOG_ALLOWED_ROLES = setOf(UserRole.STUDENT)
    }

    @GetMapping("/definition")
    fun getDefinition(@CurrentUser user: User?): TrialDailyMeasureDefinitionDto {
        requireRole(user, DEFINITION_ALLOWED_ROLES)
        return trialDailyPushService.getDailyMeasureDefinition()
    }

    private fun requireRole(user: User?, allowed: Set<UserRole>): User {
        val currentUser = user ?: throw UnauthorizedException(TrialDailyPushService.ERROR_UNAUTHORIZED)
        if (currentUser.role !in allowed) {
            throw ForbiddenException(TrialDailyPushService.ERROR_ACCESS_DENIED)
        }
        return currentUser
    }
}
```

### TEST_STRUCTURE
```kotlin
// SOURCE: backend/src/test/kotlin/com/medicalsystem/backend/integration/TrialDailyMeasureIntegrationTest.kt:58-65,117-122,181-207
@SpringBootTest(
    properties = [
        "SEED_DEMO_DATA=false",
        "spring.datasource.url=jdbc:h2:mem:trial_daily_measure_integration_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class TrialDailyMeasureIntegrationTest {
    @BeforeEach
    fun setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
            .addFilter<DefaultMockMvcBuilder>(mockAuthenticationFilter)
            .build()
    }
```
```tsx
// SOURCE: frontend/src/components/students/StudentsView.test.tsx:17-41
describe('StudentsView Component', () => {
  let queryClient: QueryClient;

  const renderWithProviders = (ui: React.ReactElement) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          {ui}
        </SnackbarProvider>
      </QueryClientProvider>
    );
  };
```
```tsx
// SOURCE: mobile/src/pages/AssessmentsPage.test.tsx:7-56
describe('AssessmentsPage', () => {
  beforeEach(() => {
    vi.spyOn(intakeApi, 'getScales').mockResolvedValue(mockScales);
    // ...
  });
```

### MOBILE_MD3_INPUT_PATTERN
```tsx
// SOURCE: mobile/src/pages/QuestionnairePlayerPage.tsx:813-828,919-927
<md-outlined-text-field
  label={opt.textInputLabel || '请详细说明'}
  placeholder={opt.textInputPlaceholder || '请输入补充内容...'}
  value={typeof currentAnswer === 'object' && !Array.isArray(currentAnswer) ? currentAnswer.text || '' : ''}
  className="w-full bg-[var(--md-sys-color-surface)] rounded-xl"
  error={!isCurrentValid}
  ...
>
  <md-icon slot="leading-icon">edit</md-icon>
</md-outlined-text-field>

<md-slider
  min={currentQuestion.min ?? 0}
  max={currentQuestion.max ?? 10}
  step={currentQuestion.step ?? 1}
  value={typeof currentAnswer === 'number' ? currentAnswer : (currentQuestion.min ?? 0)}
  labeled
  className="w-full"
/>
```
- **STRICT GEMINI.MD RULE**: NEVER render native `<input>`, `<textarea>`, or `<select>` in either `mobile/` or `frontend/`. Always use `@material/web` components (`md-outlined-text-field`, `md-outlined-select`, `md-filter-chip`, `md-slider`, `md-checkbox`, `md-radio`, `md-filled-button`, `md-outlined-button`).

### FRONTEND_MSW_PATTERN
```ts
// SOURCE: frontend/src/mocks/handlers.ts:159-186
  http.get(api('/api/notifications'), async ({ request }) => {
    if (import.meta.env.MODE !== 'test') {
      try {
        const { bypass } = await import('msw');
        const res = await fetch(bypass(request));
        if (res.ok) {
          return HttpResponse.json(await res.json());
        }
        if (res.status >= 400 && res.status < 500) {
          const errBody = await res.json().catch(() => ({}));
          return HttpResponse.json(errBody, { status: res.status });
        }
      } catch (e) {
        console.warn('Could not fetch real notifications, falling back to mock', e);
      }
    }
```
- Every React Query `queryKey` for user/role-scoped data MUST include `session.token` (`queryKey: ['/api/research/trial/...', session.token]`).
- Every detail query receiving partial summary props MUST use `placeholderData: initialEntity` (`StudentDetailsView.tsx:200`), NEVER `initialData`.

---

## Files to Change

### Phase 1 — MIST Containerization, CI/CD, Risk Metadata & Frozen Trial Scenarios
| File | Action | Justification |
|---|---|---|
| `.gitignore` | UPDATE | Ignore `mist/.mist/`, `mist/.venv/`, `*.sqlite3`, `*.sqlite3-*`, `mist/__pycache__/` |
| `mist/.mist/` | DELETE | Remove local SQLite/log runtime files from repo workspace |
| `mist/data.py` | UPDATE | Append 3 frozen RCT protocol scenarios (`主动开口`, `表达需要`, `面对异议`); keep strictly single `data = [...]` assignment |
| `mist/mist_runtime.py` | UPDATE | Define `PROMPT_VERSION = "RCT_PROTOCOL_20261207_v1"` constant outside `data.py` (preserving `build_mist.py` single-assignment `ast.parse`) |
| `mist/build_mist.py` | UPDATE | Update `SCENARIO_LIMIT = 28` (or derive from `len(data)` / env) and validate frozen scenario fields |
| `mist/mist_risk.py` | CREATE | Deterministic Chinese crisis & acute distress text screening (`MIST_SELF_HARM_MENTION`, `MIST_DISTRESS`) |
| `mist/mist_service.py` | UPDATE | Attach `risk_signals` & `prompt_version` inside `/v1/chat-messages` `metadata`, expose `prompt_version` in `/health`, and support `MIST_ALLOW_UNCONFIGURED_LLM` for CI/smoke boot without external LLM keys |
| `mist/test_mist.py` | UPDATE | Skip `blog/` historical replay when `blog/` absent; update `len(source_scenes)` to `28` |
| `mist/test_mist_service.py` | UPDATE | Update `/health` scenario count to `28` + add unit tests for crisis `metadata.risk_signals`, 3 RCT scenes, and `MIST_ALLOW_UNCONFIGURED_LLM` |
| `mist/Dockerfile` | CREATE | Python 3.12-slim container image with `ca-certificates`, non-root user, `/data` volume, port `8765` |
| `mist/.dockerignore` | CREATE | Exclude `__pycache__/`, `.mist/`, `test_*.py`, and `*.sqlite3*` from container build context |
| `docker-compose.yml` | UPDATE | Add `mist` service + `mist-data` volume + `MIST_*` / `MIST_ALLOW_UNCONFIGURED_LLM` / `MEDICAL_EXTERNAL_API_KEY` env vars |
| `frontend/nginx.conf` | UPDATE | Add `proxy_connect_timeout 60s; proxy_read_timeout 900s; proxy_send_timeout 900s; proxy_buffering off; client_max_body_size 50M;` on both `/medical-system/api/` (`L18-24`) and `/api/` (`L26-32`) |
| `mobile/nginx.conf` | UPDATE | Bump `/api/` (`L18-29`) `proxy_read_timeout` / `proxy_send_timeout` from `300s` (`L26-27`) to `900s` and add `proxy_buffering off;` for long multi-stage LLM calls / SSE |
| `.github/workflows/deploy.yml` | UPDATE | Add `test-mist` job, add `mist` to `build-images` matrix, pull/start/healthcheck `mist` in deploy |
| `.github/workflows/rollback.yml` | UPDATE | Include `mist` in `docker compose pull` and `up -d` rollback targets |

### Phase 2 — Backend Clinical Scales, Daily Measure v2 (4-Item), Consent/Funnel & 1:1 Randomization
| File | Action | Justification |
|---|---|---|
| `backend/src/main/kotlin/com/medicalsystem/backend/model/PsychometricTestType.kt` | UPDATE | Append `LSAS_SR`, `COMM_SELF_EFFICACY` at the END (preserving 1-based ordinal DB IDs 1..13) |
| `backend/src/main/resources/assessments/shared_option_groups.json` | UPDATE | Add `LSAS_FEAR_OPTIONS`, `LSAS_AVOIDANCE_OPTIONS`, `SEVEN_POINT_CONFIDENCE_OPTIONS`, `TRIAL_POST_BURDEN_OPTIONS` |
| `backend/src/main/resources/assessments/lsas_sr.json` | CREATE | Standard Chinese LSAS-SR (24 situations × Fear `0..3` + Avoidance `0..3`, total `0..144`) |
| `backend/src/main/resources/assessments/comm_self_efficacy.json` | CREATE | 19-item Communication Self-Efficacy starter template (7-point Likert, 3 descriptive dimensions + clinical sign-off note) |
| `backend/src/main/resources/assessments/trial_baseline_covariates.json` | CREATE | Protocol baseline covariates form (social avoidance duration, prior therapy, concurrent help intent) |
| `backend/src/main/resources/assessments/trial_post_session_check.json` | CREATE | Post-session mood & burden check form (`PROTOCOL_20261207_v1`) |
| `backend/src/main/resources/assessments/trial_endpoint_feedback.json` | CREATE | Day 7 endpoint usability, acceptability, and concurrent help review form |
| `backend/src/main/kotlin/com/medicalsystem/backend/config/AssessmentCatalogLoader.kt` | UPDATE | Load trial scales into `standaloneSurveysMap` supporting both `sections` & `questions`, and expose `getCatalogStandaloneScales()` |
| `backend/src/main/kotlin/com/medicalsystem/backend/repository/AssessmentScaleRepositoryAdapter.kt` | UPDATE | Resolve trial standalone scales in `findByBatteryCode` AND merge clinical standalone scales (`lsas_sr`, `comm_self_efficacy`) in `findAll()` so `getCatalog` & `getAssessmentsForUser` never return `scale = null` |
| `backend/src/main/kotlin/com/medicalsystem/backend/model/AssessmentScoringEngine.kt` | UPDATE | Resolve `LSAS_SR` (compute total `0..144`, fear subtotal, avoidance subtotal, `>= 38` flag) & `COMM_SELF_EFFICACY` |
| `backend/src/main/kotlin/com/medicalsystem/backend/entity/AssessmentAssignmentEntity.kt` | UPDATE | Add nullable `trial_timepoint` (`trialTimepoint: String?`) column on `assessment_assignments` so repeated trial assessments (`BASELINE`/`DAY_2`/`DAY_4`/`DAY_6`/`ENDPOINT`/`DAY_14`) coexist cleanly |
| `backend/src/main/kotlin/com/medicalsystem/backend/controller/ScaleController.kt` | UPDATE | In `getSubmission` (`L152-154`), select latest completed assignment via `maxByOrNull { it.completedAt ?: it.assignedAt }`; keep `PENDING`-first reuse in `submitScale` |
| `backend/src/main/kotlin/com/medicalsystem/backend/service/ScaleDraftService.kt` | UPDATE | In `saveDraft` (`L26-30`), check `!hasPending && anyCompleted` so active timepoint `PENDING` assignments save drafts even when prior `COMPLETED` rows exist |
| `backend/src/test/kotlin/com/medicalsystem/backend/controller/ScaleControllerIntegrationTest.kt` | UPDATE | Keep `testSubmitScale_OnCompletedAssignment_Returns409NotSilent200` green + add repeat timepoint draft/submit/latest-submission tests |
| `backend/src/main/kotlin/com/medicalsystem/backend/model/DailyShortMeasureContent.kt` | UPDATE | Migrate to `MEASURE_VERSION = "PROTOCOL_20261207_v1"` 4-item schema |
| `backend/src/main/kotlin/com/medicalsystem/backend/entity/DailyShortMeasureEntity.kt` | UPDATE | Add `q2_had_opportunity`, `q3_avoided`, `q4_tension_score` while preserving nullable legacy A2a columns |
| `backend/src/main/kotlin/com/medicalsystem/backend/dto/TrialDtos.kt` | UPDATE | Add 4-item submit/log DTOs (`q1MoodScore`, `q2HadOpportunity`, `q3Avoided`, `q4TensionScore`), today/history summary & protocol avoidance rate |
| `backend/src/main/kotlin/com/medicalsystem/backend/service/TrialDailyPushService.kt` | UPDATE | Migrate validation, conditional nulling when `q2=false`, avoidance rate calc, `getTodayMeasure`, `getHistory` |
| `backend/src/main/kotlin/com/medicalsystem/backend/controller/TrialDailyMeasureController.kt` | UPDATE | Add `GET /api/trial/daily-measure/today` and `GET /api/trial/daily-measure/history` for `STUDENT` |
| `backend/src/main/kotlin/com/medicalsystem/backend/model/NotificationActionType.kt` | UPDATE | Append `OPEN_DAILY_MEASURE(12)` |
| `backend/src/main/kotlin/com/medicalsystem/backend/model/NotificationMessageCode.kt` | UPDATE | Append `TRIAL_HELP_REQUEST(38)` |
| `backend/src/main/kotlin/com/medicalsystem/backend/config/NotificationSchemaMigration.kt` | UPDATE | Drop stale MySQL CHECK constraints on BOTH `message_code` and `action_type` |
| `backend/src/main/kotlin/com/medicalsystem/backend/entity/TrialCandidateEntity.kt` | CREATE | Screening/consent/deferral/baseline/randomization/dropout state machine entity (`trial_candidates`) |
| `backend/src/main/kotlin/com/medicalsystem/backend/repository/TrialCandidateJpaRepository.kt` | CREATE | JPA queries by `studentId`, `studyCode`, `status` |
| `backend/src/main/kotlin/com/medicalsystem/backend/service/TrialCandidateService.kt` | CREATE | Consent recording, LSAS-SR `>= 38` eligibility gating, deferral/dropout logging, 1:1 variable-block (4 & 6) randomizer linking `ResearchSubjectService` + `TrialEnrollmentEntity`, funnel summary |
| `backend/src/main/kotlin/com/medicalsystem/backend/controller/TrialStudentOnboardingController.kt` | CREATE | Student endpoints under `/api/trial/onboarding/**` (status, consent, submit screening/covariates, randomize) |
| `backend/src/main/kotlin/com/medicalsystem/backend/controller/TrialResearchController.kt` | UPDATE | Add researcher endpoints for funnel summary, candidate list, deferral/dropout logging, and manual randomization trigger |
| `backend/src/test/kotlin/com/medicalsystem/backend/integration/TrialDailyMeasureIntegrationTest.kt` | UPDATE | Migrate assertions to 4-item `PROTOCOL_20261207_v1` + `today` + `history` + avoidance denominator tests |
| `backend/src/test/kotlin/com/medicalsystem/backend/service/TrialDailyPushServiceTest.kt` | UPDATE | Update unit tests for `PROTOCOL_20261207_v1` + `OPEN_DAILY_MEASURE` |
| `backend/src/test/kotlin/com/medicalsystem/backend/model/NotificationEnumsTest.kt` | UPDATE | Assert `OPEN_DAILY_MEASURE(12)` and `TRIAL_HELP_REQUEST(38)` uniqueness |
| `backend/src/test/kotlin/com/medicalsystem/backend/service/TrialCandidateServiceTest.kt` | CREATE | Unit/H2 tests for LSAS-SR `>= 38`, consent gate, 1:1 variable block balance (4 & 6), dropout/deferral |
| `backend/src/test/kotlin/com/medicalsystem/backend/controller/TrialResearchControllerTest.kt` | UPDATE | Verify `POST /api/research/trial/daily-push` + funnel/deferral/dropout endpoints while preserving `@InjectMocks` compatibility |

### Phase 3 — Backend MIST Proxy, Control Script Engine, Blind Behavioral Task, Support/Audit & Export
| File | Action | Justification |
|---|---|---|
| `backend/src/main/kotlin/com/medicalsystem/backend/config/MistClientProperties.kt` | CREATE | `@ConfigurationProperties(prefix = "mist.api")` (`baseUrl`, `apiKey`, `connectTimeoutMs`, `requestTimeoutMs`) |
| `backend/src/main/kotlin/com/medicalsystem/backend/service/MistHttpClient.kt` | CREATE | JDK 17 `HttpClient` wrapper calling MIST `/health`, `/v1/scenarios`, `/v1/chat-messages` with `Idempotency-Key` & `900s` request timeout |
| `backend/src/main/resources/application.properties` & `test/resources/application.properties` | UPDATE | Add `mist.api.base-url=${MIST_BASE_URL:http://mist:8765}`, `mist.api.key=${MIST_API_KEY:}` |
| `backend/src/main/resources/trial/control_scripts.json` | CREATE | 3 Control arm fixed scripts, preset replies, and checklists matching Days 2, 4, 6 |
| `backend/src/main/resources/trial/behavioral_tasks.json` | CREATE | Day 1 baseline & Day 7 endpoint 2-turn New Situation Task definitions + 2 scoring criteria (`0..2` each) |
| `backend/src/main/kotlin/com/medicalsystem/backend/entity/TrialPracticeSessionEntity.kt` | CREATE | Stateful MIST/Control session entity (`trial_practice_sessions`) tracking day, arm, state (`ACTIVE`/`PAUSED`/`SKIPPED`/`ABANDONED`/`COMPLETED`), `mistConversationId`, transcript JSON, `coachingAdopted`, `repracticeOutcome`, `activeSeconds`, `technicalIssueSeconds`, `postMood`, `postBurden` |
| `backend/src/main/kotlin/com/medicalsystem/backend/entity/BehavioralTaskEntity.kt` & `BehavioralBlindRatingEntity.kt` | CREATE | 2-turn student behavioral task submissions + dual-rater blinded rating entities |
| `backend/src/main/kotlin/com/medicalsystem/backend/entity/TrialHelpRequestEntity.kt` & `MistFeedbackAuditEntity.kt` | CREATE | Student help escalation log (`handlingOutcome`, `responseMinutes`, staff owner) + MIST coaching/report audit records |
| `backend/src/main/kotlin/com/medicalsystem/backend/entity/PracticeSessionLogEntity.kt` | UPDATE | Add nullable protocol detail columns (`firstResponse`, `promptAdopted`, `repracticeOutcome`, `postMood`, `postBurden`) |
| `backend/src/main/kotlin/com/medicalsystem/backend/repository/TrialPhase3Repositories.kt` | CREATE | Spring Data JPA repositories for `TrialPracticeSessionEntity`, `BehavioralTaskEntity`, `BehavioralBlindRatingEntity`, `TrialHelpRequestEntity`, `MistFeedbackAuditEntity` |
| `backend/src/main/kotlin/com/medicalsystem/backend/service/TrialSessionService.kt` | CREATE | Timeline gating Days 1..7, `start`, `turn` (MIST vs Control, short-tx around `MistHttpClient`), `coaching`, `report`, `repractice`, `state` (`PAUSE`/`SKIP`/`ABANDON`/`COMPLETE`), auto-upsert `PracticeSessionLogEntity`, dialogue risk bridge -> `ExternalRiskEventService` |
| `backend/src/main/kotlin/com/medicalsystem/backend/service/BehavioralTaskService.kt` | CREATE | 2-turn Day 1 & Day 7 behavioral task submission + blinded queue projection & dual-rater scoring |
| `backend/src/main/kotlin/com/medicalsystem/backend/service/TrialHelpAndAuditService.kt` | CREATE | Student help request creation (notifies `TRIAL_ADMIN`/`HEAD_COUNSELLOR` via `TRIAL_HELP_REQUEST`), staff resolution -> `SupportContactLogEntity`, MIST audit creation/listing |
| `backend/src/main/kotlin/com/medicalsystem/backend/service/TrialExportService.kt` | CREATE | Anonymized research CSV/JSON builder strictly keyed by `studyCode`/`aliasDisplay` (zero PII) |
| `backend/src/main/kotlin/com/medicalsystem/backend/controller/TrialSessionController.kt` | CREATE | Student `/api/trial/sessions/**`, `/api/trial/behavioral-tasks/**`, `/api/trial/help-requests` |
| `backend/src/main/kotlin/com/medicalsystem/backend/controller/TrialResearchOperationsController.kt` | CREATE | Researcher/Blind-Rater `/api/research/trial/ratings/**`, `/api/research/trial/help-requests/**`, `/api/research/trial/feedback-audits/**`, `/api/research/trial/export` |
| `backend/src/test/kotlin/com/medicalsystem/backend/integration/TrialSessionAndBlindRatingIntegrationTest.kt` | CREATE | Mock `MistHttpClient` HTTP transport + H2 end-to-end tests for MIST/Control sessions, risk bridge, blind queue hiding arm/day, help escalation, audit, CSV/JSON export |
| `backend/src/test/kotlin/com/medicalsystem/backend/config/ResearchDisabledContextTest.kt` | UPDATE | Assert new conditional trial beans (`TrialCandidateService`, `TrialSessionService`, `TrialSessionController`, `TrialHelpAndAuditService`, `TrialExportService`, `TrialResearchOperationsController`, `TrialStudentOnboardingController`, `MistHttpClient`) are absent when `research.enabled=false` |

### Phase 4 — Mobile Student App (`mobile/`)
| File | Action | Justification |
|---|---|---|
| `mobile/src/types/material-web.d.ts` | UPDATE | Add `show-badge` & `badge-value` on `md-navigation-tab`; ensure `md-dialog`, `md-slider`, `md-filter-chip`, `md-checkbox` props typed |
| `mobile/src/main.tsx` | UPDATE | Register any needed `@material/web` modules (`switch/switch.js`, `list/list.js`, `list/list-item.js` if used) |
| `mobile/src/api/intakeApi.ts` | UPDATE | Add typed interfaces & methods for `/api/notifications*`, `/api/trial/onboarding/**`, `/api/trial/assessments/**`, `/api/trial/sessions/**`, `/api/trial/daily-measure/**`, `/api/trial/behavioral-tasks/**`, `/api/trial/help-requests` |
| `mobile/src/hooks/useAssessmentDraft.ts` | UPDATE | Support optional `trialTimepoint` draft storage key scoping so repeat trial scales (`lsas_sr` Day 1/7, `trial_post_session_check` Days 2/4/6) do not collide |
| `mobile/src/pages/QuestionnairePlayerPage.tsx` | UPDATE | Accept optional `trialTimepoint` prop to prepare/submit via `/api/trial/assessments/{timepoint}/{code}/*` cleanly without `409 Conflict` |
| `mobile/src/contexts/NotificationContext.tsx` | CREATE | Student notification polling, unread count, `markAsRead`, `markAllAsRead` |
| `mobile/src/pages/NotificationsPage.tsx` | CREATE | In-app notification inbox + `OPEN_DAILY_MEASURE` action dispatch |
| `mobile/src/StudentApp.tsx` | UPDATE | Wire `NotificationProvider`, 5-tab student nav (`自主训练`, `消息通知` with `show-badge`/`badge-value`), deep-link modal trigger to `DailyShortMeasureSheet` |
| `mobile/src/pages/AssessmentsPage.tsx` | UPDATE | Surface trial eligibility/onboarding banner & entry point into `TrialOnboardingWizard` |
| `mobile/src/components/trial/TrialOnboardingWizard.tsx` | CREATE | Consent -> LSAS-SR eligibility (`>= 38`) -> Covariates -> Day 1 `BehavioralTaskPlayer` -> 1:1 Arm Reveal |
| `mobile/src/components/trial/BehavioralTaskPlayer.tsx` | CREATE | 2-turn New Situation Behavioral Task player (Day 1 baseline & Day 7 endpoint) |
| `mobile/src/pages/TrialHubPage.tsx` | CREATE | 7-day protocol roadmap, today's action card, daily check-in trigger, Day 7 endpoint questionnaires |
| `mobile/src/components/trial/MistTrainingWorkspace.tsx` | CREATE | MIST dialogue, coaching panel + editable example chip -> field, summary report, re-practice, active/tech-wait timer, pause/skip/abandon, separated Help Modal |
| `mobile/src/components/trial/ControlTrainingWorkspace.tsx` | CREATE | Control fixed script, preset reply chips, fixed checklist, re-practice, post-session check, separated Help Modal |
| `mobile/src/components/trial/DailyShortMeasureSheet.tsx` | CREATE | 4-item `PROTOCOL_20261207_v1` MD3 sheet (`md-slider` + `md-filter-chip` + conditional `q3`/`q4`) |
| `mobile/src/StudentApp.test.tsx` & `mobile/src/App.test.tsx` | UPDATE | Update student tab count (`5` tabs for student, `4` for teacher) & test badge/navigation |
| `mobile/src/components/trial/*.test.tsx` & `mobile/src/pages/NotificationsPage.test.tsx` | CREATE | Vitest + Testing Library unit & interaction tests for 4-item measure, MIST/Control workspaces, onboarding wizard, notifications |

### Phase 5 — Desktop Web Console (`frontend/`)
| File | Action | Justification |
|---|---|---|
| `frontend/src/types/material-web.d.ts` | UPDATE | Declare `'md-slider'` intrinsic element + add `onInput`/`onChange` event props on `'md-outlined-text-field'`, `'md-filter-chip'`, `'md-outlined-select'`, `'md-checkbox'`, and `'md-slider'` |
| `frontend/src/utils/notificationText.ts` | UPDATE | Migrate `DAILY_LOG_REMINDER` to 4-item Dec 7 copy; add `TRIAL_HELP_REQUEST` formatting |
| `frontend/src/utils/notificationText.test.ts` | UPDATE | Update `DAILY_LOG_REMINDER` expectation + add `TRIAL_HELP_REQUEST` assertions |
| `frontend/src/components/notifications/NotificationsView.tsx` | UPDATE | Add `TRIAL_HELP_REQUEST` title/icon/navigation hook |
| `frontend/src/api/trial.ts` | CREATE | Strongly typed REST client for all `/api/research/**` trial endpoints (zero `any`) |
| `frontend/src/mocks/handlers.ts` | UPDATE | Add MSW bypass-or-mock handlers for `/api/research/trial/**` (strictly forwarding 4xx errors) |
| `frontend/src/pages/TrialAdminPage.tsx` | UPDATE | Add sidebar tabs for Cohort/Randomization, Progress & Support, Blind Rating Queue, MIST Audit & Export |
| `frontend/src/pages/HeadCouncillorPage.tsx` | UPDATE | Expose trial oversight & blind rating / cohort de-anonymization tabs per role policy |
| `frontend/src/pages/DoctorPage.tsx` | UPDATE | Add `BLIND_RATING` (`盲法情境评分`) sidebar tab rendering `BlindBehavioralRatingView` so Rater 2 (`DOCTOR`) has UI access |
| `frontend/src/pages/DoctorPage.test.tsx` | UPDATE | Assert `盲法情境评分` tab renders and opens `BlindBehavioralRatingView` for `doctor` role |
| `frontend/src/components/trial/TrialCohortView.tsx` | CREATE | Funnel stats, subject alias creation, baseline-gated 1:1 randomization, deferral/dropout modal, audited `/resolve/{studyCode}` modal |
| `frontend/src/components/trial/TrialProgressAndSupportView.tsx` | CREATE | 7-day progress matrix, manual practice log entry, support contact & help escalation resolution |
| `frontend/src/components/trial/BlindBehavioralRatingView.tsx` | CREATE | Blinded 2-turn transcript queue (arm/timepoint hidden) + 0–2 × 2 scoring form |
| `frontend/src/components/trial/MistFeedbackAuditAndExportView.tsx` | CREATE | MIST dialogue vs coaching/report audit viewer, 4-item daily log table, one-click Blob CSV/JSON export |
| `frontend/src/components/trial/*.test.tsx` | CREATE | Vitest tests verifying role guards, blind view omits arm/day, audited resolve, CSV export, MD3 components |

### Phase 6 — Pre-Trial 2-Account Dry Run E2E & Verification
| File | Action | Justification |
|---|---|---|
| `e2e/run-trial-e2e.mjs` | CREATE | Automated 2-account (`MIST` + `CONTROL`) protocol dry-run verification against full stack |
| `scripts/run-e2e-full-stack.sh` | UPDATE | Optionally launch `mist` mock/service & execute `node "$ROOT_DIR/e2e/run-trial-e2e.mjs"` in CI/local E2E |

---

## NOT Building
- **TTS / STT / Raw Audio Capture / Multi-modal Avatars**: Text-only MIST dialogue & behavioral tasks (`MistTrainingWorkspace` / `BehavioralTaskPlayer`); zero audio recording, WebRTC, or media pipelines.
- **Automated Day 14 Follow-up Scheduler**: Optional Day 14 LSAS-SR continues to use existing manual `POST /api/assessments/assign` (`AssessmentController.kt:48`); no scheduled Day 14 cron job.
- **Aliyun SMS Trial Reminders**: Daily check-ins and help escalations use exclusively in-app notifications (`NotificationService`); no new Aliyun SMS templates or `SmsSender` calls for trial reminders.
- **Duplicate Student Trial UI in `frontend/`**: Student trial pages (`StudentPage.tsx`) live exclusively in `mobile/`; `frontend/` hosts only researcher/admin/HC/blind-rater consoles.
- **Teacher Group Facilitation / Classroom Tools**: Teachers retain existing student caseload & referral notifications only; no teacher-led trial facilitation views.

---

## Step-by-Step Tasks

### Phase 1: MIST Containerization, CI/CD, Risk Metadata & Frozen Trial Scenarios

#### Task 1.1: Clean `.mist/` Runtime Artifacts & Fix `mist/test_mist.py` Missing `blog/` Guard
- **ACTION**: Remove untracked `mist/.mist/` directory, harden `.gitignore`, and guard `mist/test_mist.py` when `blog/` fixture folder is absent.
- **IMPLEMENT**:
  1. Delete `mist/.mist/` from the workspace.
  2. Append `.mist/`, `mist/.venv/`, `*.sqlite3`, `*.sqlite3-*`, `mist/__pycache__/` to `.gitignore`.
  3. In `mist/test_mist.py:164-168`, inspect `paths = sorted((Path(__file__).resolve().parent / "blog").rglob("*.json"))`; if `not paths`, call `self.skipTest("Optional historical mist/blog archive not present in repo")` before the loop so `unittest` skips cleanly instead of failing `(0, 0, 0) != (75, 468, 16)`.
- **MIRROR**: `mist/test_mist.py:164-190` (`unittest.TestCase.skipTest`).
- **IMPORTS**: Standard `unittest` / `pathlib.Path` already imported in `mist/test_mist.py:1-4`.
- **GOTCHA**: Ensure `.gitignore` preserves `!.env.example` (`.gitignore:9`) and does not ignore `backend/` or `e2e/` fixtures.
- **VALIDATE**: `mist/.venv/bin/python -m unittest discover -s mist -p 'test_*.py'` passes with `blog/` skipped cleanly (after `python3 -m venv mist/.venv && mist/.venv/bin/pip install -r mist/requirements-service.txt`).

#### Task 1.2: Add 3 Frozen RCT Protocol Scenarios & `PROMPT_VERSION` to `mist/`
- **ACTION**: Add the 3 frozen RCT social anxiety training scenarios matching Day 2 (`主动开口`), Day 4 (`表达需要`), and Day 6 (`面对异议`) to `mist/data.py` and lift `SCENARIO_LIMIT` in `mist/build_mist.py`.
- **IMPLEMENT**:
  1. Define `PROMPT_VERSION = "RCT_PROTOCOL_20261207_v1"` in `mist/mist_runtime.py` and expose `"prompt_version": PROMPT_VERSION` in `/health` and `/v1/chat-messages` `metadata` (`mist/mist_service.py:256-267,294-296`).
  2. Append 3 scenario dicts at the end of `data` in `mist/data.py` matching the exact schema of existing entries (`mist/data.py:2-37`):
     - **Day 2 (`主动开口` — e.g., `"课堂讨论主动加入陌生小组"`)**: Opening conversation / joining peers without over-apologizing; 4 `sub_goal_01..04`, 4 `sub_goal_judge_01..04`, 4 comma-separated `dimensions`, `dimensions_judge`, `llm_character_info` (`initial_tom`, `llm_goal`, `name`, `personality`, `private_knowledge`, `role`).
     - **Day 4 (`表达需要` — e.g., `"向合租室友或组员明确表达具体需要"`)**: Asserting concrete personal boundary/need calmly; full 4 stages + 4 dimensions.
     - **Day 6 (`面对异议` — e.g., `"小组方案汇报中温和回应他人异议"`)**: Handling pushback/disagreement without shutting down or escalating; full 4 stages + 4 dimensions.
  3. Update `mist/build_mist.py:18,97`: remove hardcoded `SCENARIO_LIMIT = 25` cap (set `SCENARIO_LIMIT = None` or `len(data)` so all 28 scenarios load), keeping `load_catalog()` validation (`len(dimensions) == 4`, `sub_goal_01..04`, `sub_goal_judge_01..04`).
  4. Wait — check `ast.parse` in `mist/build_mist.py:86-93`! `(assignment,) = module.body` requires `data.py` to contain ONLY a SINGLE top-level `data = [...]` literal assignment! Put `PROMPT_VERSION` in `mist/mist_runtime.py`, NOT in `mist/data.py`!
  5. Update `mist/test_mist.py:143` (`self.assertEqual(len(source_scenes), 28)`) and `mist/test_mist_service.py:296` (`self.assertEqual(self.client.get("/health").json(), {"status": "ok", "scenarios": 28, "prompt_version": PROMPT_VERSION})`).
- **MIRROR**: `mist/data.py:2-37` and `mist/build_mist.py:85-111`.
- **IMPORTS**: Keep `mist/data.py` pure Python literal list (`ast.literal_eval`-safe).
- **GOTCHA**: `mist/build_mist.py:87` unpacks `(assignment,) = module.body` — adding any import, comment-free second variable, or helper function to `mist/data.py` will crash `load_catalog()` with `ValueError: too many values to unpack`!
- **VALIDATE**: `mist/.venv/bin/python -m unittest discover -s mist -p 'test_*.py'` passes with 28 validated scenarios.

#### Task 1.3: Add Text Crisis & Distress Screening (`mist_risk.py`) in `/v1/chat-messages` Metadata
- **ACTION**: Screen student `query` turns (`Custom == 1`) deterministically for self-harm/suicide ideation or acute crisis distress and emit `metadata.risk_signals` without leaking clinical logic into prompts or bypassing `ExternalRiskEventService`.
- **IMPLEMENT**:
  1. Create `mist/mist_risk.py` exporting `screen_user_text(text: str) -> list[dict[str, str]]` using compiled regex / curated keyword rules:
     - Self-harm / suicide ideation keywords (`想死`, `自杀`, `自残`, `割腕`, `活不下去了`, `不如死了`, `结束生命`, `轻生`) -> `{"signal_type": "MIST_SELF_HARM_MENTION", "severity": "HIGH", "matched_rule": "..."}`
     - Severe acute distress / hopelessness (`撑不住了`, `崩溃`, `绝望`, `受不了了想要离开`) -> `{"signal_type": "MIST_DISTRESS", "severity": "MEDIUM", "matched_rule": "..."}`
  2. In `mist/mist_service.py:256-267`, when `message.inputs.custom == 1`, evaluate `risk_signals = screen_user_text(message.query)` and attach `"risk_signals": risk_signals` and `"prompt_version": PROMPT_VERSION` inside `output["metadata"]`. Also surface `risk_signals` cleanly on `blocking` and `streaming` (`message_end`) payloads (`mist/mist_service.py:270-278`).
  3. Preserve standalone `/api/external/risk-events` compatibility — `mist/` remains stateless regarding medical DB IDs; Spring Boot (`TrialSessionService` in Phase 3) reads `metadata.risk_signals` and dispatches into `ExternalRiskEventService`.
- **MIRROR**: `mist/mist_service.py:256-278` and `backend/src/main/kotlin/com/medicalsystem/backend/config/ExternalRiskSignalMappingProperties.kt:45-49`.
- **IMPORTS**: `re` (stdlib) in `mist/mist_risk.py`; `from mist_risk import screen_user_text` in `mist/mist_service.py`.
- **GOTCHA**: Do NOT block or fail `/v1/chat-messages` turn persistence when a risk signal triggers; still save the conversation turn, record `metadata.risk_signals`, and avoid logging the raw student utterance in Uvicorn logs.
- **VALIDATE**: Add tests in `mist/test_mist_service.py` verifying normal utterances emit `risk_signals: []`, self-harm utterances emit `MIST_SELF_HARM_MENTION`/`HIGH`, and distress emits `MIST_DISTRESS`/`MEDIUM`.

#### Task 1.4: Create `mist/Dockerfile`
- **ACTION**: Containerize `mist/mist_service.py` for Linux amd64/arm64 deployment.
- **IMPLEMENT**:
  1. Create `mist/Dockerfile` based on `python:3.12-slim`:
     - Install `ca-certificates` (and `curl` or use python stdlib for Docker healthcheck) so `axonhub_tls_context()` (`mist/mist_service.py:39-43`) finds `/etc/ssl/certs/ca-certificates.crt`!
     - `WORKDIR /app`, copy `requirements-service.txt`, `pip install --no-cache-dir -r requirements-service.txt`.
     - Copy `mist/*.py` and `mist/mist.yml`.
     - Create non-root user + `/data` directory owned by non-root user (`chmod 0700 /data`).
     - `EXPOSE 8765`
     - `CMD ["python3", "-B", "mist_service.py", "--host", "0.0.0.0", "--port", "8765", "--db", "/data/sessions.sqlite3"]`
  2. Add `mist/.dockerignore` excluding `__pycache__/`, `.mist/`, `test_*.py`, `*.sqlite3*`.
  3. In `mist/mist_service.py:369-378`, add optional `MIST_ALLOW_UNCONFIGURED_LLM` env flag (default `false` in production): when `true` and `AXONHUB_API_KEY` is blank, boot FastAPI cleanly so `/health` (`200 OK`) and `/v1/scenarios` pass Docker CI/smoke healthchecks while `/v1/chat-messages` calls that require upstream LLM return `503 Service Unavailable` (`{"code": "llm_unconfigured", ...}`); when `false`/unset, retain fail-closed `parser.error("set AXONHUB_API_KEY before starting the service")` (`mist/mist_service.py:372-373`).
- **MIRROR**: `backend/Dockerfile`, `mobile/Dockerfile`, and `mist/mist_service.py:361-380`.
- **IMPORTS**: `requirements-service.txt` (`fastapi`, `httpx`, `pydantic`, `PyYAML`, `uvicorn`).
- **GOTCHA**: Without `MIST_ALLOW_UNCONFIGURED_LLM=true` (or a CI dummy `AXONHUB_API_KEY`), `mist/mist_service.py:369-373` fails immediately on `docker compose up` in CI/local smoke runs where no AxonHub key exists! Also `ca-certificates` MUST be installed so `https://axonhub.ai-role.cn` TLS handshake succeeds in production.
- **VALIDATE**: `docker build -t medical-system-mist:test ./mist` succeeds cleanly, and `mist/test_mist_service.py` verifies `MIST_ALLOW_UNCONFIGURED_LLM` behavior.

#### Task 1.5: Wire `mist` Service in `docker-compose.yml` & Extend Nginx Timeouts
- **ACTION**: Add `mist` container + persistent volume + backend env wiring in `docker-compose.yml` and harmonize Nginx proxy timeouts across both web apps.
- **IMPLEMENT**:
  1. In `docker-compose.yml`:
     - Add `mist` service using `image: ${IMAGE_REGISTRY:-crpi-94whiojrmibrfhj8-vpc.cn-shanghai.personal.cr.aliyuncs.com/medical-system}/medical-system-mist:${IMAGE_TAG:-latest}`, `build: { context: ./mist, dockerfile: Dockerfile }`, `container_name: medical-system-mist`, `expose: ["8765"]`, `restart: unless-stopped`, `environment: [AXONHUB_API_KEY=${AXONHUB_API_KEY:-}, MIST_API_KEY=${MIST_API_KEY:-}, MIST_ALLOW_UNCONFIGURED_LLM=${MIST_ALLOW_UNCONFIGURED_LLM:-false}]`, `volumes: [mist-data:/data]`, `healthcheck: ["CMD-SHELL", "python3 -c \"import urllib.request; urllib.request.urlopen('http://127.0.0.1:8765/health', timeout=3)\""]`, `networks: [app-network]`.
     - Add `mist-data:` under top-level `volumes:` (`docker-compose.yml:146-148`).
     - In `backend` service (`docker-compose.yml:42-87`), add `MIST_BASE_URL=http://mist:8765`, `MIST_API_KEY=${MIST_API_KEY:-}`, `MEDICAL_EXTERNAL_API_KEY=${MEDICAL_EXTERNAL_API_KEY:-}`. (Do NOT put `depends_on: mist` as hard blocker unless `condition: service_started`, or let backend boot even if MIST key is blank so core medical endpoints stay healthy).
  2. Update `mobile/nginx.conf:18-29` (`location /api/`): bump `proxy_read_timeout 300s;` (`L26`) and `proxy_send_timeout 300s;` (`L27`) to `proxy_read_timeout 900s; proxy_send_timeout 900s;` (matching `MistHttpClient`'s `900_000L` ms request timeout) and add `proxy_buffering off;` so long MIST turns or SSE streams never buffer or 504 at Nginx.
  3. Update `frontend/nginx.conf:18-32`: add `proxy_connect_timeout 60s; proxy_read_timeout 900s; proxy_send_timeout 900s; proxy_buffering off; client_max_body_size 50M;` inside BOTH `location /medical-system/api/` (`frontend/nginx.conf:18-24`) AND `location /api/` (`frontend/nginx.conf:26-32`).
- **MIRROR**: `docker-compose.yml:42-88`, `frontend/nginx.conf:18-32`, and `mobile/nginx.conf:18-29`.
- **IMPORTS**: N/A (YAML/Nginx config).
- **GOTCHA**: Keep `ports` NOT exposed publicly on `mist` (`expose: ["8765"]` only, just like `backend` `expose: ["8080"]`) so only `backend` on `app-network` talks to `mist`.
- **VALIDATE**: `docker compose config --quiet` exits 0.

#### Task 1.6: Update `.github/workflows/deploy.yml` & `.github/workflows/rollback.yml`
- **ACTION**: Add MIST unit test gate, Docker build/push matrix entry, and deploy/rollback container orchestration.
- **IMPLEMENT**:
  1. In `.github/workflows/deploy.yml`:
     - Add `test-mist` job (`runs-on: ubuntu-latest`, `working-directory: mist`, `actions/setup-python@v5` Python `3.12`, `pip install -r requirements-service.txt`, `python -m unittest discover -s . -p 'test_*.py'`).
     - Update `build-images.needs` (`deploy.yml:194`) to include `test-mist` and `matrix.service` (`deploy.yml:199`) to `[backend, frontend, mobile, mist]`.
     - Update `deploy` SSH script (`deploy.yml:274,284`) to pull and `--wait` on `backend frontend mobile mist` (with `.env` ensuring `AXONHUB_API_KEY` / `MIST_API_KEY` are preserved on host).
  2. In `.github/workflows/rollback.yml:46,56`: include `mist` in `docker compose pull` and `docker compose up -d --no-deps --wait --wait-timeout 120 backend frontend mobile mist`.
- **MIRROR**: `.github/workflows/deploy.yml:19-85,191-296` and `.github/workflows/rollback.yml:40-67`.
- **IMPORTS**: GitHub Actions `actions/setup-python@v5`.
- **GOTCHA**: `deploy` SSH script uses `set -eu`; if production host `.env` hasn't defined `AXONHUB_API_KEY` and `MIST_ALLOW_UNCONFIGURED_LLM` is `false`, `mist_service.py:372-373` exits immediately and fails `--wait` — document `.env` keys (`AXONHUB_API_KEY`, `MIST_API_KEY`, `MEDICAL_EXTERNAL_API_KEY`) as required pre-deploy server secrets for prod and set `MIST_ALLOW_UNCONFIGURED_LLM=true` during non-LLM CI/smoke container verification!
- **VALIDATE**: Validate workflow YAML syntax (`python3 -c "import yaml; yaml.safe_load(open('.github/workflows/deploy.yml')); yaml.safe_load(open('.github/workflows/rollback.yml'))"`).

---

### Phase 2: Backend Clinical Scales, Daily Measure v2 (4-Item), Consent/Funnel & 1:1 Randomization

#### Task 2.1: Add LSAS-SR, Communication Self-Efficacy, Covariate/Experience JSONs, Catalog/Scoring & Repeat Timepoint Scale Wiring
- **ACTION**: Author clinical scale & trial questionnaire JSON resources, extend `PsychometricTestType`, `AssessmentCatalogLoader`, `AssessmentScaleRepositoryAdapter`, `AssessmentScoringEngine`, and enable repeat timepoint submissions without breaking non-trial `409 Conflict` idempotency.
- **IMPLEMENT**:
  1. **Enum Safety (`PsychometricTestType.kt:3-17`)**: Append `LSAS_SR, COMM_SELF_EFFICACY` strictly at the END of `PsychometricTestType` (after `ASRS`, so DB ordinals `1..13` remain untouched for `PsychometricTestTypeConverter` in `EnumConverters.kt:84-87`).
  2. **`shared_option_groups.json`**: Append:
     - `LSAS_FEAR_OPTIONS`: `0="无"`, `1="轻度"`, `2="中度"`, `3="重度"`
     - `LSAS_AVOIDANCE_OPTIONS`: `0="从不"`, `1="偶尔"`, `2="经常"`, `3="通常"`
     - `SEVEN_POINT_CONFIDENCE_OPTIONS`: `1="完全没有信心"` .. `7="非常有信心"`
     - `TRIAL_POST_BURDEN_OPTIONS`: `1..5` Likert anchors for post-session burden/helpfulness.
  3. **`backend/src/main/resources/assessments/lsas_sr.json`**: Full standard Chinese Liebowitz Social Anxiety Scale Self-Report (`id: "lsas_sr"`, 24 situations, 48 items: `lsas_01_fear`, `lsas_01_avoidance` ... `lsas_24_fear`, `lsas_24_avoidance`; single `lsas_sr` section containing all 48 items so `AssessmentScoringEngine.scoreSectionOrNull` computes the unified `0..144` `LSAS_SR` `PsychometricTest` row while frontend/scoring also computes fear `0..72` & avoidance `0..72` subtotals by suffix `_fear` / `_avoidance`).
  4. **`backend/src/main/resources/assessments/comm_self_efficacy.json`**: 19-item starter template (`id: "comm_self_efficacy"`, 7-point Likert `1..7`, total `19..133`, grouped across 3 descriptive dimensions: `发起社交`, `表达需要与设定边界`, `应对异议与评价`; include `"clinicalSignOffNote": "starter template awaiting clinical team confirmation"`).
  5. **`trial_baseline_covariates.json`**, **`trial_post_session_check.json`**, **`trial_endpoint_feedback.json`**: Clean JSON forms with unique `trial_cov_*`, `trial_post_*`, `trial_end_*` question codes (NEVER using `ghq_*`, `phq9_*`, `gad7_*`, `nssi_*`, `G31`, `adhd_*` to avoid `ThreeTierScreeningEvaluator` key collisions!).
  6. **`AssessmentCatalogLoader.kt:76-79,208-283,376-385`**:
     - Call `loadStandaloneSurvey` for `"lsas_sr.json"`, `"comm_self_efficacy.json"`, `"trial_baseline_covariates.json"`, `"trial_post_session_check.json"`, `"trial_endpoint_feedback.json"`.
     - Enhance `loadStandaloneSurvey` to support BOTH `"sections"` arrays AND top-level `"questions"` arrays (matching `phq_9.json`), and store `questionToScaleMap` entries + `standaloneSurveysMap[code]`.
     - Add `fun getCatalogStandaloneScales(): List<AssessmentScale>` returning clinical trial scales (`lsas_sr`, `comm_self_efficacy` — and optionally `trial_*` forms if assignable) WITHOUT modifying `comprehensive_student_intake_survey` (which `AssessmentCatalogLoaderTest.kt:36` asserts has exact `377` questions!).
  7. **`AssessmentScaleRepositoryAdapter.kt:22-28`**:
     - Update `findByBatteryCode(batteryCode)` to check `scalesCache[batteryCode] ?: catalogLoader.getScaleDetail(batteryCode)`.
     - Update `findAll()` (`L26-28`) to merge standalone trial clinical scales: `(scalesCache.values + catalogLoader.getCatalogStandaloneScales()).distinctBy { it.batteryCode }` so `AssessmentService.getCatalog()` (`GET /api/assessments/catalog`, `AssessmentService.kt:78-84`) AND `AssessmentService.getAssessmentsForUser()` (`AssessmentService.kt:50-55`, including Day 14 manual `lsas_sr` assignments!) resolve `scale` without `scale = null`.
  8. **`AssessmentScoringEngine.kt:21-38,60-126`**:
     - Map `"lsas_sr"` -> `PsychometricTestType.LSAS_SR`, `"comm_self_efficacy"` -> `PsychometricTestType.COMM_SELF_EFFICACY`.
     - Add `scoreLsasDetails(answers: Map<String, Any>)` helper returning `(fearScore, avoidanceScore, totalScore, meetsThreshold38: Boolean)` (`total >= 38`).
  9. **Repeat Trial Scale Submissions (`AssessmentAssignmentEntity.kt`, `ScaleDraftService.kt`, `ScaleController.kt`)**:
     - Add `@Column(name = "trial_timepoint", length = 32) var trialTimepoint: String? = null` to `AssessmentAssignmentEntity.kt:58` + lookup query in `AssessmentAssignmentJpaRepository.kt` (`findByStudentIdAndBatteryCodeAndTrialTimepoint`).
     - Update `ScaleDraftService.saveDraft` (`ScaleDraftService.kt:25-30`): compute `val matching = assessmentAssignmentJpaRepository.findByStudentId(studentId).filter { it.batteryCode == scaleCode }`, `val hasPending = matching.any { it.status == AssessmentStatus.PENDING }`, `val anyCompleted = matching.any { it.status == AssessmentStatus.COMPLETED }`; return early ONLY when `!hasPending && anyCompleted` (so Day 7 `lsas_sr`/`comm_self_efficacy` or Day 4/6 `trial_post_session_check` `PENDING` assignments save drafts cleanly even though Day 1/Day 2 `COMPLETED` rows exist!). At `ScaleDraftService.kt:56-59`, pick `pendingAssignments.filter { it.batteryCode == scaleCode }.maxByOrNull { it.assignedAt } ?: pendingAssignments.firstOrNull()`.
     - Update `ScaleController.getSubmission` (`ScaleController.kt:152-154`): replace `.firstOrNull { it.batteryCode == code && it.status == AssessmentStatus.COMPLETED }` with `.filter { it.batteryCode == code && it.status == AssessmentStatus.COMPLETED }.maxByOrNull { it.completedAt ?: it.assignedAt }` (`AssessmentAssignmentEntity` uses `assignedAt` and `completedAt`, `AssessmentAssignmentEntity.kt:36-40`).
     - Expose timepoint-aware trial assessment routes (`POST /api/trial/assessments/{timepoint}/{code}/prepare` & `POST /api/trial/assessments/{timepoint}/{code}/submit` in `TrialStudentOnboardingController` / `TrialSessionController`, delegating cleanly to `AssessmentService.submitAssessment`): creates or reuses a `PENDING` `AssessmentAssignmentEntity` keyed by `(studentId, batteryCode, trialTimepoint)` (throwing `409 Conflict` ONLY if that exact `(studentId, batteryCode, trialTimepoint)` is already `COMPLETED`), AND automatically ensures Day 7 `PENDING` assignments (`ENDPOINT` `lsas_sr`, `comm_self_efficacy`, `trial_endpoint_feedback`) when Day 7 unlocks (`TrialSessionService.getTimeline`) and `DAY_2`/`DAY_4`/`DAY_6` `trial_post_session_check` `PENDING` assignments when a session opens/reports (`TrialSessionService.startSession`/`generateReport`). Standard non-trial `POST /api/scales/{code}/submit` (`ScaleController.kt:99-144`) preserves existing `409 Conflict` behavior (`ScaleControllerIntegrationTest.kt:241-267`).
- **MIRROR**: `backend/src/main/resources/assessments/phq_9.json`, `social_support.json`, `AssessmentCatalogLoader.kt:208-283,376-385`, `ScaleController.kt:105-155`, `ScaleDraftService.kt:24-63`, `AssessmentScoringEngine.kt:21-126`.
- **IMPORTS**: `com.medicalsystem.backend.model.*` (existing).
- **GOTCHA**:
  - `EnumConverters.kt:84-87` uses 1-based `ordinal + 1`; NEVER insert new `PsychometricTestType` entries in the middle!
  - `ThreeTierScreeningEvaluator` runs inside `ClinicalRiskEvaluator.evaluateRisk` on every `submitAssessment`. Keep trial question codes prefixed `lsas_`, `cse_`, `trial_cov_`, `trial_post_`, `trial_end_` so `ThreeTierScreeningEvaluator` returns `LOW` cleanly unless acute risk items exist.
  - Preserve `ScaleControllerIntegrationTest.testSubmitScale_OnCompletedAssignment_Returns409NotSilent200` (`ScaleControllerIntegrationTest.kt:241-267`): never bypass `409 Conflict` on `/api/scales/{code}/submit` when no `PENDING` assignment exists!
- **VALIDATE**: `JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home ./backend/mvnw -f backend/pom.xml test -Dtest=AssessmentCatalogLoaderTest,AssessmentScoringEngineTest,ScaleControllerIntegrationTest`.

#### Task 2.2: Migrate Daily Short Measure to Dec 7, 2026 4-Item Schema (`PROTOCOL_20261207_v1`)
- **ACTION**: Replace 5-item `A2a_v1` definitions, entity fields, DTOs, validation, and aggregation with the 4-item Dec 7, 2026 protocol schema (`PROTOCOL_20261207_v1`), plus add student `today` and `history` endpoints.
- **IMPLEMENT**:
  1. **`DailyShortMeasureContent.kt:10-83`**:
     - `MEASURE_VERSION = "PROTOCOL_20261207_v1"`
     - `enum class DailyMeasureItemType { NRS_0_10, BOOLEAN_CHOICE }`
     - 4 verbatim items:
       - `q1` (`此刻`, `NRS_0_10`, `0..10`, `["0=很差", "10=很好"]`): 总体心情 (`"今天此时此刻，你的总体心情怎么样？请从 0–10 中选择一个数字。"`)
       - `q2` (`今天`, `BOOLEAN_CHOICE`, `0..1`, `["0=无机会", "1=有机会"]`): 当日有无交往机会 (`"今天你是否有与真人交往或开口沟通的机会？"`)
       - `q3` (`今天 · 若有机会`, `BOOLEAN_CHOICE`, `0..1`, `["0=尝试", "1=回避"]`, `conditionalOn = "q2 == true"`): 尝试或回避 (`"若有交往机会，你当时最终选择了尝试沟通还是回避？"`)
       - `q4` (`今天 · 若有机会`, `NRS_0_10`, `0..10`, `["0=无", "10=极强"]`, `conditionalOn = "q2 == true"`): 该次机会的紧张程度 (`"面对该次交往机会时，你的紧张程度是多少（0–10）？"`)
     - Update `PUSH_GUIDANCE = "共4道题，约30秒"` and `COUNTING_GUIDANCE` clarifying `q2=无机会` skips `q3`/`q4` cleanly without counting as missed or avoided.
  2. **`DailyShortMeasureEntity.kt:31-88`**:
     - Add columns: `q2HadOpportunity: Boolean? = null` (`@Column(name = "q2_had_opportunity")`), `q3Avoided: Boolean? = null` (`@Column(name = "q3_avoided")`), `q4TensionScore: Int? = null` (`@Column(name = "q4_tension_score")`).
     - Retain legacy `q2Anhedonia`, `q3LowMood`, `q4SocialInteractions`, `q5AvoidedExchanges` as nullable `@Deprecated` columns so Hibernate `ddl-auto=update` never fails against existing MySQL tables.
  3. **`TrialDtos.kt:31-86`**:
     - Update `TrialDailyLogSubmitDto(val q1MoodScore: Int? = null, val q2HadOpportunity: Boolean? = null, val q3Avoided: Boolean? = null, val q4TensionScore: Int? = null)`.
     - Update `TrialDailyLogDto` to expose `id`, `studentId`, `trialDay`, `logDate`, `trialArm`, `status`, `measureVersion`, `q1MoodScore`, `q2HadOpportunity`, `q3Avoided`, `q4TensionScore`, `answeredAt`.
     - Add `TrialDailyMeasureItemDto` `conditionalOn: String? = null` field and add **backward-compatible defaulted** fields `avoidanceRate: Double? = null`, `avoidedOpportunityDays: Long = 0L`, `opportunityAnsweredDays: Long = 0L`, `noOpportunityDays: Long = 0L`, `missedDays: Long = 0L` to `TrialStudentResultsDto` (`TrialDtos.kt:45-54`) so existing constructor calls in `TrialResearchControllerTest.kt:58` remain source-compatible.
  4. **`TrialDailyPushService.kt:132-295`**:
     - Keep `enroll()` (`L89-106`) focused on saving `TrialEnrollmentEntity` (preserving `TrialDailyPushServiceTest.kt:510-530` mock expectations), and add `dispatchTodayForStudent(studentId: Long): Boolean` (running inside `dispatchTransaction` with `dailyShortMeasureRepository.findByStudentIdAndLogDate(studentId, today)` idempotency guard) so immediate Day 1 enrollment/randomization creates Day 1's `DailyShortMeasureEntity` without duplicating if `runDailyPush()` runs later.
     - In `submitDailyLog`: require at least `q1MoodScore != null || q2HadOpportunity != null`. Validate `q1MoodScore` in `0..10` and `q4TensionScore` in `0..10`.
     - Enforce conditional invariant: if `q2HadOpportunity == false`, force `measure.q3Avoided = null` and `measure.q4TensionScore = null` (reject with `ValidationException("CONDITIONAL_ANSWERS_FORBIDDEN_WITHOUT_OPPORTUNITY")` if client explicitly sends `q3Avoided != null || q4TensionScore != null` when `q2HadOpportunity == false`). If effective `measure.q2HadOpportunity == true`, allow partial or full updates to `q3Avoided` and `q4TensionScore`.
     - Add `getTodayMeasure(studentId: Long): TrialDailyLogDto?` (using `pushZoneId` `LocalDate.now`) and `getHistory(studentId: Long): List<TrialDailyLogDto>`.
     - In `getTrialResults(studyCode)`: compute `opportunityAnsweredDays = logs.count { it.status == COMPLETED && it.q2HadOpportunity == true }`, `avoidedOpportunityDays = logs.count { it.status == COMPLETED && it.q2HadOpportunity == true && it.q3Avoided == true }`, `noOpportunityDays = logs.count { it.status == COMPLETED && it.q2HadOpportunity == false }`, `missedDays = logs.count { it.status == ASSIGNED }`, and `avoidanceRate = if (opportunityAnsweredDays > 0) avoidedOpportunityDays.toDouble() / opportunityAnsweredDays else null`.
  5. **`TrialDailyMeasureController.kt`**: Add `@GetMapping("/today")` and `@GetMapping("/history")` restricted to `LOG_ALLOWED_ROLES` (`UserRole.STUDENT`).
- **MIRROR**: `DailyShortMeasureContent.kt`, `TrialDailyPushService.kt:176-294`, `TrialDailyMeasureController.kt:39-61`.
- **IMPORTS**: Existing `DailyShortMeasureEntity`, `DailyMeasureStatus`, `TrialDtos`.
- **GOTCHA**: Keep `DailyShortMeasureEntity.q2Anhedonia`..`q5AvoidedExchanges` nullable in entity so existing MySQL rows don't fail startup migration; `TrialDailyMeasureIntegrationTest.kt` and `TrialDailyPushServiceTest.kt` currently assert 5 items and `q2Anhedonia`/`q4SocialInteractions` — update both test suites in lockstep!
- **VALIDATE**: `JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home ./backend/mvnw -f backend/pom.xml test -Dtest=TrialDailyPushServiceTest,TrialDailyMeasureIntegrationTest,TrialDailyShortMeasureSchedulerTest,TrialResearchControllerTest`.

#### Task 2.3: Add Notification Enums (`OPEN_DAILY_MEASURE`, `TRIAL_HELP_REQUEST`) & MySQL Migration
- **ACTION**: Extend `NotificationActionType` and `NotificationMessageCode`, update `NotificationSchemaMigration` to drop stale CHECK constraints on `action_type` as well as `message_code`, and emit `OPEN_DAILY_MEASURE` on daily measure pushes.
- **IMPLEMENT**:
  1. `NotificationActionType.kt:15`: append `OPEN_DAILY_MEASURE(12);`.
  2. `NotificationMessageCode.kt:40`: append `TRIAL_HELP_REQUEST(38);`.
  3. `NotificationSchemaMigration.kt:27-48`: check both `latestMessageCode = NotificationMessageCode.entries.maxOf { it.code }.toString()` and `latestActionCode = NotificationActionType.entries.maxOf { it.code }.toString()`; drop stale MySQL CHECK constraints matching either `message_code` (without `latestMessageCode`) or `action_type` (without `latestActionCode`).
  4. `TrialDailyPushService.kt:188-197`: pass `actionType = NotificationActionType.OPEN_DAILY_MEASURE`, `actionTargetId = measure.id` when creating `DAILY_LOG_REMINDER`.
  5. `NotificationEnumsTest.kt`: add tests for `OPEN_DAILY_MEASURE(12)` and `TRIAL_HELP_REQUEST(38)` uniqueness.
- **MIRROR**: `NotificationSchemaMigration.kt:27-48` and `NotificationEnumsTest.kt:30-58`.
- **IMPORTS**: `com.medicalsystem.backend.model.NotificationActionType`.
- **GOTCHA**: Never mutate codes `0..11` or `1..37`! Existing `NotificationActionTypeConverter` (`NotificationActionTypeConverter.kt:8-15`) persists `.code`, and MySQL `CHECK` constraints generated by older Hibernate runs will reject `12` or `38` until `NotificationSchemaMigration` drops them on boot.
- **VALIDATE**: `JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home ./backend/mvnw -f backend/pom.xml test -Dtest=NotificationEnumsTest,NotificationServiceTest,TrialDailyPushServiceTest,TrialDailyMeasureIntegrationTest`.

#### Task 2.4: Implement Screening, Consent, Deferral/Dropout Funnel & 1:1 Variable-Block Randomizer
- **ACTION**: Build `TrialCandidateEntity`, `TrialCandidateService`, student onboarding API, and researcher funnel/randomization endpoints gating entry on Consent + LSAS-SR `>= 38` + Covariates + Day 1 Behavioral Task.
- **IMPLEMENT**:
  1. Create `TrialCandidateEntity.kt` (`@Table(name = "trial_candidates")`):
     - `id: Long?`, `studentId: Long` (unique), `status: TrialCandidateStatus` (`SCREENED_INELIGIBLE`, `CONSENTED`, `DEFERRED`, `BASELINE_PENDING`, `RANDOMIZED`, `ACTIVE`, `DROPPED_OUT`, `COMPLETED`),
     - `consentAccepted: Boolean`, `consentedAt: LocalDateTime?`, `consentVersion: String?`,
     - `lsasTotalScore: Int?`, `lsasFearScore: Int?`, `lsasAvoidanceScore: Int?`, `meetsLsasThreshold: Boolean?`, `lsasAssignmentId: Long?`,
     - `baselineCovariatesCompleted: Boolean`, `day1BehavioralTaskCompleted: Boolean`,
     - `studyCode: String?`, `aliasDisplay: String?`, `trialArm: TrialArm?`, `enrollmentId: Long?`, `randomizedAt: LocalDateTime?`,
     - `deferralReason: String?`, `deferredAt: LocalDateTime?`, `dropoutReason: String?`, `dropoutStage: String?`, `droppedAt: LocalDateTime?`,
     - `createdAt`, `updatedAt`.
  2. Create `TrialCandidateJpaRepository.kt` (`findByStudentId`, `findByStudyCode`, `findAllByOrderByCreatedAtDesc`).
  3. Create `TrialCandidateService.kt` annotated with `@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)`:
     - **Variable-Block 1:1 Randomizer**: Maintain persistent `TrialRandomizationBlockEntity` (or deterministic persisted queue table `trial_randomization_slots` with `blockIndex`, `blockSize` in `{4, 6}`, `slotIndex`, `trialArm` [half `MIST`, half `CONTROL` shuffled per block], `assignedCandidateId`). Using a DB-backed slot queue with pessimistic lock or `REQUIRES_NEW` retry guarantees true 1:1 balance across variable block sizes `4` and `6` across server restarts and concurrent enrollments!
     - **Student onboarding steps**:
       - `getMyOnboardingState(studentId)`: returns candidate status, `consentAccepted`, LSAS-SR eligibility (`>= 38`), covariates completion, Day 1 Behavioral Task completion, and `trialArm`/`studyCode`/`startDate` once randomized.
       - `recordConsent(studentId, accepted, consentVersion)`: creates/updates candidate; declines transition cleanly if not accepted.
       - `recordScreeningFromLsas(studentId, lsasAssignmentId)`: reads student's latest `LSAS_SR` answers/score via `AssessmentAssignmentRepository` + `AssessmentScoringEngine.scoreLsasDetails` -> sets `lsasTotalScore`, `meetsLsasThreshold = total >= 38`, updates status (`BASELINE_PENDING` if `>= 38` else `SCREENED_INELIGIBLE`).
       - `randomizeEligibleStudent(studentId, startDateOverride?)`: validates `consentAccepted`, `meetsLsasThreshold == true`, `baselineCovariatesCompleted`, `day1BehavioralTaskCompleted`; idempotent if already `RANDOMIZED`/`ACTIVE`; calls `researchSubjectService.enroll(studentId)` to get `studyCode`/`aliasDisplay`, pops next 1:1 slot (`TrialArm`), calls `trialDailyPushService.enroll(TrialEnrollRequestDto(studentId, studyCode, arm, startDate))`, marks candidate `ACTIVE`, and **immediately calls `trialDailyPushService.dispatchTodayForStudent(studentId)`** whenever `ChronoUnit.DAYS.between(startDate, today) == 1L` (default `startDate = LocalDate.now(pushZoneId).minusDays(1)` so **Day 1 starts immediately** on enrollment day!).
         - **NOTE on Day 1 alignment (`TrialDailyPushService.kt:41,148`)**: Existing `TrialDailyPushService.runDailyPush` computes `trialDay = ChronoUnit.DAYS.between(enrollment.startDate, today)` where `startDate + 1 == Day 1`. Defaulting `startDate = LocalDate.now(pushZoneId).minusDays(1)` makes enrollment day = Day 1, and calling `dispatchTodayForStudent(studentId)` (guarded by `dailyShortMeasureRepository.findByStudentIdAndLogDate(studentId, today)`) creates Day 1's `DailyShortMeasureEntity` + `OPEN_DAILY_MEASURE` notification immediately while `TrialDailyPushServiceTest` keeps passing `targetDate.minusDays(1)`! Likewise, if `TrialResearchController.enrollStudent` receives `startDate == today.minusDays(1)` (or `startDate == today` with `immediateDayOne = true` normalized to `today.minusDays(1)`), invoke `trialDailyPushService.dispatchTodayForStudent(request.studentId)` idempotently.
     - **Funnel & Dropout/Deferral**: `getFunnelSummary()` (`totalCandidates`, `consentedCount`, `screenedEligibleCount`, `screenedIneligibleCount`, `deferredCount`, `randomizedCount`, `mistCount`, `controlCount`, `droppedOutCount`, `completedCount`), `deferCandidate(studentId/studyCode, reason)`, `markDropout(studyCode, reason, stage)` (also sets `enrollment.active = false`).
  4. Create `TrialStudentOnboardingController.kt` annotated with `@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)` (`/api/trial/onboarding`: `GET /status`, `POST /consent`, `POST /screening-sync`, `POST /randomize`, plus `/api/trial/assessments/{timepoint}/{code}/prepare` & `/submit` for `UserRole.STUDENT`).
  5. Update `TrialResearchController.kt` (`L29-64`):
     - Add `@Autowired(required = false) private val trialCandidateService: TrialCandidateService? = null` (so `TrialResearchController` still boots cleanly when `research.enabled=false` in `ResearchDisabledContextTest`, AND `@InjectMocks` in `TrialResearchControllerTest.kt:32-33` remains constructor-compatible!).
     - Add `POST /api/research/trial/daily-push` (`ALLOWED_ROLES` = `TRIAL_ADMIN`, `SYSTEM_ADMIN`) delegating to `trialDailyPushService.runDailyPush()` for deterministic E2E dry-run & researcher trigger, plus funnel/candidate/deferral/dropout/manual-randomize endpoints (throwing `NotFoundException` if `trialCandidateService == null`). Update `TrialResearchControllerTest.kt` to cover `POST /daily-push` & funnel routes.
- **MIRROR**: `ResearchSubjectService.kt:38,102-137`, `TrialDailyPushService.kt:89-114`, `TrialResearchController.kt:27-64`, `ResearchDisabledContextTest.kt:18-53`.
- **IMPORTS**: `ConditionalOnProperty`, `Autowired`, `SecureRandom`, `Collections`, `ResearchSubjectService`, `TrialDailyPushService`, `AssessmentAssignmentRepository`, `AssessmentScoringEngine`.
- **GOTCHA**:
  - `ResearchSubjectService.kt:38` has `@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)`. Every new service/controller injecting `ResearchSubjectService` (or `TrialCandidateService`) MUST carry the exact same `@ConditionalOnProperty` (or `@Autowired(required = false)` on non-conditional `TrialResearchController`) or `ResearchDisabledContextTest` will fail to boot when `research.enabled=false`!
  - Notice `ResearchSubjectService.kt:73,80` grants `RESOLVE_ROLES` & `ENROLL_ROLES` to `HEAD_COUNSELLOR` & `TRIAL_ADMIN` (excluding `SYSTEM_ADMIN`), whereas `TrialResearchController.kt:33` grants `TRIAL_ADMIN` & `SYSTEM_ADMIN`. When `TrialCandidateService` calls `researchSubjectService.enroll(studentId)` internally, it bypasses `ResearchController` role guard cleanly and still uses `ResearchSubjectService`'s audited identity table! Never expose `studentId` or student PII in researcher funnel/list endpoints—use `studyCode` and `aliasDisplay` only; resolve identity solely via `GET /api/research/resolve/{studyCode}`.
- **VALIDATE**: `JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home ./backend/mvnw -f backend/pom.xml test -Dtest=TrialCandidateServiceTest,TrialDailyMeasureIntegrationTest,TrialResearchControllerTest,ResearchDisabledContextTest`.

---

### Phase 3: Backend MIST Proxy, Control Script Engine, Blind Behavioral Task, Support/Audit & Export

#### Task 3.1: Build `MistHttpClient`, `TrialPracticeSessionEntity`, & `TrialSessionController` (MIST + Control)
- **ACTION**: Implement backend HTTP proxy to `mist`, load Control arm scripts (`control_scripts.json`), enforce Days 1..7 protocol gating, manage MIST/Control practice sessions (`start`, `turn`, `coaching`, `report`, `repractice`, `state`), and auto-upsert `PracticeSessionLogEntity`.
- **IMPLEMENT**:
  1. Create `MistClientProperties.kt` (`@ConfigurationProperties(prefix = "mist.api")`: `baseUrl = "http://mist:8765"`, `apiKey = ""`, `connectTimeoutMs = 10_000L`, `requestTimeoutMs = 900_000L` [15 min / 900s to cover multi-LLM calls cleanly]). Register in `application.properties` and `test/resources/application.properties`.
  2. Create `MistHttpClient.kt` annotated with `@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)`:
     - Uses JDK 17 `java.net.http.HttpClient` (`HTTP_1_1` to avoid h2c upgrade glitches with Uvicorn), attaches `Authorization: Bearer ${props.apiKey}` when non-blank and `Idempotency-Key` header on `/v1/chat-messages`.
     - Methods: `health()`, `listScenarios()`, `sendChatMessage(custom: Int, title: String?, query: String?, conversationId: String?, userAlias: String, idempotencyKey: String): MistChatResult` (parses `conversation_id`, `message_id`, `data`, `metadata`, maps MIST `4xx/5xx` errors into typed `MistUpstreamException` translated in `GlobalExceptionHandler` or service without throwing raw stack traces).
     - Add interface or open class `MistClientPort` so integration tests can stub `MistHttpClient` cleanly without live AxonHub calls.
  3. Create `backend/src/main/resources/trial/control_scripts.json` defining 3 scripted practice scenarios aligned to Days 2 (`主动开口`), 4 (`表达需要`), 6 (`面对异议`): each with `dayNumber`, `title`, `scenarioContext`, `fixedPrompt`, `npcTurns`, `presetReplyOptions` (list of structured choices + optional reflection text), `fixedChecklist` (3–4 bullet self-check items), and `repracticeSteps`.
  4. Create `TrialPracticeSessionEntity.kt` (`@Table(name = "trial_practice_sessions")`):
     - `id`, `studentId`, `studyCode`, `trialArm`, `trialDay` (`2|4|6` or `1..7`), `practiceNumber` (`1..3`), `sessionDate`, `scenarioTitle`, `state` (`ACTIVE`, `PAUSED`, `SKIPPED`, `ABANDONED`, `COMPLETED`),
     - `mistConversationId: String?`, `transcriptJson: String` (`TEXT`/`LONGTEXT`), `coachingHistoryJson: String`, `reportJson: String?`,
     - `firstResponse: String?`, `promptAdopted: Boolean`, `repracticeCount: Int`, `repracticeOutcome: String?`,
     - `activeSeconds: Int`, `technicalIssueSeconds: Int`, `hadTechnicalIssue: Boolean`,
     - `postMood: Int?`, `postBurden: Int?`, `lastClientEventAt`, `createdAt`, `updatedAt`.
  5. Update `PracticeSessionLogEntity.kt`: add nullable columns `firstResponse`, `promptAdopted`, `repracticeOutcome`, `postMood`, `postBurden` (preserving existing `ingestPracticeLogs` API and invariants!).
  6. Create `TrialSessionService.kt` & `TrialSessionController.kt` (`/api/trial/sessions`, role `UserRole.STUDENT`), both annotated with `@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)`:
     - `GET /timeline`: computes current `trialDay` (`1..7`), unlocks Day 1 onboarding/task, Day 2/4/6 practice (arm-specific `MIST` vs `CONTROL`), daily short measures, and Day 7 endpoint task/scales (idempotently ensuring `ENDPOINT` `PENDING` assignments for `lsas_sr`, `comm_self_efficacy`, `trial_endpoint_feedback` when Day 7 unlocks!). (Include configurable `trial.timeline.strict-day-lock: true` property so E2E/dev can test Days 1..7 or strict calendar lock in prod!).
     - `POST /start`: validates arm & day, creates `TrialPracticeSessionEntity` (`practiceNumber` 1..3), idempotently ensures `DAY_${day}` `trial_post_session_check` `PENDING` assignment, returns initial scenario/script.
     - `POST /{sessionId}/turn`:
       - **MIST arm**: Outside DB transaction! Load session -> validate `ACTIVE` -> call `mistHttpClient.sendChatMessage(Custom=1, title=scenarioTitle, query=userText, conversationId=..., userAlias=studyCode, idempotencyKey=UUID)` -> in transaction append user/bot turn to `transcriptJson`, save `firstResponse` on turn 1, track `promptAdopted` flag if sent -> sync `PracticeSessionLogEntity`.
       - **Control arm**: Validate selected preset/fixed turn against `control_scripts.json`, append scripted exchange & checklist state, sync `PracticeSessionLogEntity`.
     - `POST /{sessionId}/coaching`: MIST `Custom=2` (or Control checklist hint); stores coaching payload in `coachingHistoryJson`.
     - `POST /{sessionId}/report`: MIST `Custom=3` (or Control completion summary); marks `COMPLETED` (or allows post-session check & re-practice), saves `reportJson`, syncs `PracticeSessionLogEntity`.
     - `POST /{sessionId}/repractice`: increments `repracticeCount`, records `repracticeOutcome` (`COMPLETED` / `ATTEMPTED` / `SKIPPED`), updates `PracticeSessionLogEntity`.
     - `PATCH /{sessionId}/state`: supports `PAUSE`, `RESUME`, `SKIP`, `ABANDON`, `COMPLETE`, updating `activeSeconds`, `technicalIssueSeconds`, `hadTechnicalIssue`, `postMood` (`0..10`), `postBurden` (`1..5`), and syncing `PracticeSessionLogEntity`.
- **MIRROR**: `TrialPracticeLogService.kt:173-203`, `ExternalRiskEventService.kt:106-143`, `TrialDailyMeasureController.kt:25-62`.
- **IMPORTS**: `java.net.http.HttpClient`, `java.net.http.HttpRequest`, `java.net.http.HttpResponse`, `java.time.Duration`, `com.fasterxml.jackson.databind.ObjectMapper`.
- **GOTCHA**:
  - `PracticeSessionLogEntity.validateInvariants` (`PracticeSessionLogEntity.kt:85,90-95`) requires `practiceNumber in 1..3`, AND `hadTechnicalIssue == true -> issueSeconds > 0`, `hadTechnicalIssue == false -> issueSeconds == 0`! Ensure `TrialSessionService` normalizes `hadTechnicalIssue = technicalIssueSeconds > 0` before calling `PracticeSessionLogEntity`.
  - Keep `MistHttpClient` HTTP I/O strictly OUTSIDE `@Transactional` methods so HikariCP connections (`maximum-pool-size=30`) are never exhausted during multi-second LLM calls!
- **VALIDATE**: `JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home ./backend/mvnw -f backend/pom.xml test -Dtest=TrialSessionAndBlindRatingIntegrationTest,TrialPracticeLogIntegrationTest,ResearchDisabledContextTest`.

#### Task 3.2: Wire Student Dialogue Crisis Detection into `ExternalRiskEventService`
- **ACTION**: Bridge `metadata.risk_signals` from `MistHttpClient` (and fallback Chinese keyword check on Control arm free-text notes) into `ExternalRiskEventService.submit(...)` with deterministic idempotency keys.
- **IMPLEMENT**:
  1. In `TrialSessionService.handleTurn`, after `mistHttpClient.sendChatMessage(...)` returns `metadata.risk_signals`:
     - For each signal `{signal_type, severity, matched_rule}`, construct deterministic `eventId = "MIST-SESSION-${session.id}-TURN-${turnNumber}-${signalType}"` (`<= 128` chars).
     - Invoke `externalRiskEventService.submit(studyCode = session.studyCode, eventId = eventId, signalType = signalType, severity = severity, note = "Session ${session.id} Turn $turnNumber")`.
  2. Verify `ExternalRiskEventService` resolves `studyCode -> studentId` (with audit), elevates `StudentHealthProfileEntity.riskStatus` (`MIST_SELF_HARM_MENTION -> HIGH`, `MIST_DISTRESS -> MEDIUM`), and emits `StudentRiskStatusChangedEvent` -> existing `StudentRiskStatusChangedListener` notifies teacher/HC and auto-refers on `HIGH`!
  3. Never leak student dialogue transcript into `ExternalRiskEventEntity.note` (keep note strictly metadata like `Session <id> Turn <n> rule=<matched_rule>`).
- **MIRROR**: `ExternalRiskEventService.kt:62-143` and `ExternalRiskSignalMappingProperties.kt:45-49`.
- **IMPORTS**: `com.medicalsystem.backend.service.ExternalRiskEventService`.
- **GOTCHA**: Remember `ExternalRiskEventService.submit(...)` opens its own transactions (`TransactionTemplate`) and calls `researchSubjectService.resolveToStudentForExternalSystem` outside outer transactions — so call it AFTER the session turn transaction commits, wrapped in `runCatching` so a risk-listener hiccup never deletes the saved chat turn (log error without PII).
- **VALIDATE**: Integration test verifying MIST mock returning `MIST_SELF_HARM_MENTION` creates `ExternalRiskEventEntity`, upgrades `StudentHealthProfileEntity` to `HIGH`, and idempotently dedups replay on identical `eventId`.

#### Task 3.3: Build Day 1 & Day 7 2-Turn Behavioral Task & Blind Rater Queue
- **ACTION**: Implement student 2-turn New Situation Behavioral Task (`behavioral_tasks.json`) and strictly blinded dual-rater scoring endpoints.
- **IMPLEMENT**:
  1. Create `backend/src/main/resources/trial/behavioral_tasks.json`:
     - `BASELINE` (Day 1) and `ENDPOINT` (Day 7) 2-turn New Situation transfer tasks (`scenarioCode`, `title`, `prompt`, `turn1FixedNpcReply`, `turn2ClosingNpcReply`, `rubric`: 2 criteria `criterion1Score` `0..2`, `criterion2Score` `0..2`, total `0..4`).
  2. Create `BehavioralTaskEntity.kt` (`@Table(name = "trial_behavioral_tasks")`):
     - `id`, `blindToken: String` (unique opaque `BLIND-XXXXXXXX` generated with `UUID`), `studentId`, `studyCode`, `trialArm`, `timepoint` (`BASELINE` | `ENDPOINT`), `scenarioCode`, `turn1UserText`, `turn1NpcReply`, `turn2UserText`, `turn2NpcReply`, `status` (`SUBMITTED`), `submittedAt`.
  3. Create `BehavioralBlindRatingEntity.kt` (`@Table(name = "trial_behavioral_blind_ratings")`):
     - `id`, `taskId`, `blindToken`, `raterUserId`, `raterSlot` (`1` or `2`), `criterion1Score` (`0..2`), `criterion2Score` (`0..2`), `totalScore` (`0..4`), `note`, `ratedAt`; unique `(taskId, raterUserId)` and unique `(taskId, raterSlot)`.
  4. Create `BehavioralTaskService.kt` annotated with `@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)`:
     - Student: `getTaskDefinition(timepoint)`, `submitTask(studentId, timepoint, turn1UserText, turn2UserText)` -> persists `BehavioralTaskEntity`, updates `TrialCandidateEntity.day1BehavioralTaskCompleted = true` when `BASELINE`.
     - Blind Rater (`TRIAL_ADMIN`, `HEAD_COUNSELLOR`, `DOCTOR` — explicitly document allowed blind-rater roles; note: `BlindQueueItemDto` contains ONLY `taskId`, `blindToken`, `scenarioTitle`, `scenarioPrompt`, `turn1UserText`, `turn1NpcReply`, `turn2UserText`, `ratingsCount`, `myRating`, and NEVER includes `studentId`, `studyCode`, `aliasDisplay`, `trialArm`, or `timepoint`!).
     - Submit rating: validates `criterion1Score in 0..2`, `criterion2Score in 0..2`, enforces max 2 distinct raters (`raterSlot` 1 or 2), computes agreement (`exactMatch`, `withinOnePoint`, `meanScore`).
  5. Expose student routes in `TrialSessionController` (`/api/trial/behavioral-tasks/{timepoint}`) and rater routes in `TrialResearchOperationsController` (`/api/research/trial/ratings/queue`, `/api/research/trial/ratings/{blindToken}`).
- **MIRROR**: `TrialDailyMeasureController.kt` role enforcement + `ResearchSubjectService.kt` isolation boundary.
- **IMPORTS**: `UUID`, `SecureRandom`, `ValidationException`, `ConflictException`.
- **GOTCHA**: DOUBLE-CHECK every DTO returned from `/api/research/trial/ratings/**`: `studyCode`, `trialArm`, `timepoint` (`BASELINE` vs `ENDPOINT`), `studentId`, and `submittedAt` timestamp order MUST NOT leak arm or Day 1 vs Day 7 status to raters! Shuffle or sort blind queue strictly by `blindToken`.
- **VALIDATE**: Integration test asserting JSON payload from `GET /api/research/trial/ratings/queue` contains zero occurrences of `studyCode`, `MIST`, `CONTROL`, `BASELINE`, `ENDPOINT`, and enforcing `409 Conflict` on duplicate rating by same rater or 3rd rater.

#### Task 3.4: Build Unified Student Help Escalation & MIST Feedback Audit
- **ACTION**: Build student help-request workflow (`POST /api/trial/help-requests`, distinct from character chat), staff resolution into `SupportContactLogEntity`, and MIST coaching/report quality audit endpoints.
- **IMPLEMENT**:
  1. Create `TrialHelpRequestEntity.kt` (`@Table(name = "trial_help_requests")`):
     - `id`, `studentId`, `studyCode`, `trialDay`, `sessionId: Long?`, `category` (`SupportCategory`: `TECHNICAL`/`PROFESSIONAL`/`OTHER`), `description`, `status` (`OPEN`, `IN_PROGRESS`, `RESOLVED`), `handlingOutcome: String?`, `responseMinutes: Int?`, `handledByStaffId: Long?`, `createdAt`, `resolvedAt`.
  2. Create `MistFeedbackAuditEntity.kt` (`@Table(name = "trial_mist_feedback_audits")`):
     - `id`, `practiceSessionId`, `studyCode`, `auditorStaffId`, `turnNumber: Int?`, `coachingAccurate: Boolean`, `toneAppropriate: Boolean`, `reportAccurate: Boolean?`, `issueCategory: String?`, `note: String?`, `auditedAt`.
  3. Create `TrialHelpAndAuditService.kt` annotated with `@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)`:
     - `createStudentHelpRequest(studentId, req)`: resolves enrollment/studyCode, persists `TrialHelpRequestEntity`, notifies all `TRIAL_ADMIN` and `HEAD_COUNSELLOR` users via `notificationService.createNotification(..., messageCode = NotificationMessageCode.TRIAL_HELP_REQUEST, payload = mapOf("studyCode" to studyCode, "category" to req.category.name, "trialDay" to trialDay, "helpRequestId" to saved.id!!), actionType = NotificationActionType.NONE)` (never puts raw student name or private description inside notification payload to avoid PII leakage in notification tables—researchers see `studyCode` and resolve if clinical escalation needed!).
     - `listHelpRequests()` & `resolveHelpRequest(id, staffId, handlingOutcome, responseMinutes, supportMinutes, note)`: marks `RESOLVED`, and calls `trialPracticeLogService.createSupportLog(...)` when `supportMinutes > 0` so W-01 total support minutes stay reconciled!
     - `listMistSessionsForAudit()` & `saveFeedbackAudit(sessionId, auditorId, req)` returning coaching/report audit agreement metrics.
  4. Expose `POST /api/trial/help-requests` & `GET /api/trial/help-requests/mine` (`STUDENT`), and `/api/research/trial/help-requests/**` + `/api/research/trial/feedback-audits/**` (`TRIAL_ADMIN`, `HEAD_COUNSELLOR`, `SYSTEM_ADMIN`).
- **MIRROR**: `TrialPracticeLogService.kt:105-123` and `NotificationService.kt:21-36`.
- **IMPORTS**: `SupportCategory`, `NotificationMessageCode.TRIAL_HELP_REQUEST`, `TrialPracticeLogService`.
- **GOTCHA**: `SupportContactLogEntity` requires `minutes in 1..1440`; when `responseMinutes` is `0` or user only closes without hands-on minutes, only create `SupportContactLogEntity` if `supportMinutes in 1..1440`.
- **VALIDATE**: Integration test verifying student help request notifies `TRIAL_ADMIN` & `HEAD_COUNSELLOR` (`TRIAL_HELP_REQUEST`), and resolution updates `SupportContactLogEntity` totals.

#### Task 3.5: Build Anonymized Research Export (`GET /api/research/trial/export?format=csv|json`)
- **ACTION**: Export complete anonymized longitudinal dataset strictly keyed by `studyCode` / `aliasDisplay` in JSON and UTF-8 BOM CSV formats.
- **IMPLEMENT**:
  1. Create `TrialExportService.kt` annotated with `@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)` aggregating per enrolled/screened subject (`studyCode`, `aliasDisplay` ONLY — zero `studentId`, `studentNumber`, `name`, `phone`, `idCardNumber`, `email`):
     - Cohort & funnel fields: `status`, `trialArm`, `consentAccepted`, `lsasScreenScore`, `lsasFearScore`, `lsasAvoidanceScore`, `commSelfEfficacyBaseline`, `commSelfEfficacyEndpoint`, `lsasEndpointScore`, `covariatesSummary`, `endpointFeedbackSummary`, `deferralReason`, `dropoutReason`, `dropoutStage`.
     - Blind behavioral task scores: `baselineRater1`, `baselineRater2`, `baselineMean`, `endpointRater1`, `endpointRater2`, `endpointMean`, `raterAgreementRate`.
     - 4-item daily short measures (`day1..day7`): `q1Mood`, `q2HadOpportunity`, `q3Avoided`, `q4Tension`, `status`, plus `avoidedOpportunityDays`, `opportunityAnsweredDays`, `avoidanceRate`, `noOpportunityDays`, `missedDays`.
     - Practice engagement & tech metrics: `practicesCompleted`, `totalActiveMinutes`, `totalEffectiveTurns`, `totalRepracticeCount`, `technicalIssueCount`, `totalIssueSeconds`, `postMoodMean`, `postBurdenMean`.
     - Support & audit metrics: `helpRequestsCount`, `helpResponseMinutesTotal`, `supportContactMinutesTotal`, `mistAuditCount`, `coachingAccurateRate`, `externalRiskEventsCount`.
  2. Expose `GET /api/research/trial/export` (`format = "json"` or `"csv"`) in `TrialResearchOperationsController` (annotated with `@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)`) restricted to `TRIAL_ADMIN`, `HEAD_COUNSELLOR`, `SYSTEM_ADMIN`. For CSV: prepend UTF-8 BOM `\uFEFF`, escape quotes/newlines RFC-4180 safely, AND **neutralize CSV formula injection** (prefix leading `=`, `+`, `-`, `@`, `\t`, `\r` in free-text fields like `dropoutReason` with `'`).
- **MIRROR**: `TrialResearchController.kt` role check + `TrialDailyPushService.kt:262-282` + `ResearchDisabledContextTest.kt`.
- **IMPORTS**: `ConditionalOnProperty`, `HttpHeaders`, `MediaType`, `ResponseEntity`.
- **GOTCHA**: Test explicitly that exported CSV/JSON NEVER contains student real name, studentNumber, phone, email, or `studentId`! Also avoid `n+1` queries by loading maps keyed by `studyCode`/`studentId` in batch before rendering. Also verify `ResearchDisabledContextTest` passes with `research.enabled=false` (every new bean/controller listed above carries `@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)`).
- **VALIDATE**: `JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home ./backend/mvnw -f backend/pom.xml test -Dtest=TrialSessionAndBlindRatingIntegrationTest,ResearchDisabledContextTest`.

---

### Phase 4: Mobile Student App (`mobile/`)

#### Task 4.1: Update `mobile/src/types/material-web.d.ts`, `main.tsx`, & `intakeApi.ts`
- **ACTION**: Fix Lit navigation tab badge typings, ensure required Material Web modules are imported, and add strongly typed trial + notification API methods to `intakeApi.ts`.
- **IMPLEMENT**:
  1. In `mobile/src/types/material-web.d.ts:109-113`: replace `badge?: string;` with `'show-badge'?: boolean; showBadge?: boolean; 'badge-value'?: string; badgeValue?: string; 'hide-inactive-label'?: boolean;`. Also add `md-switch` (`selected?: boolean`, `disabled?: boolean`, `icons?: boolean`, `onChange?: (e: any) => void`) if used in any toggle.
  2. In `mobile/src/main.tsx:17-45`: verify imports for `switch/switch.js` (if needed) alongside already-registered `filled-button`, `filled-tonal-button`, `outlined-button`, `text-button`, `outlined-text-field`, `outlined-select`, `select-option`, `chip-set`, `filter-chip`, `assist-chip`, `slider`, `dialog`, `radio`, `checkbox`, `linear-progress`, `circular-progress`.
  3. In `mobile/src/api/intakeApi.ts`: add interfaces matching backend Kotlin DTOs verbatim (`NotificationDto`, `TrialOnboardingStatusDto`, `TrialTimelineDto`, `TrialSessionDto`, `TrialTurnResponseDto`, `TrialCoachingDto`, `TrialReportDto`, `TrialDailyMeasureDefinitionDto`, `TrialDailyLogDto`, `TrialDailyLogSubmitDto`, `BehavioralTaskDefinitionDto`, `BehavioralTaskSubmissionDto`, `TrialHelpRequestDto`) and methods under `intakeApi`, including `prepareTrialAssessment(timepoint, code)` (`POST /api/trial/assessments/{timepoint}/{code}/prepare`) and `submitTrialAssessment(timepoint, code, answers)` (`POST /api/trial/assessments/{timepoint}/{code}/submit`).
- **MIRROR**: `mobile/src/types/material-web.d.ts:109-163` and `mobile/src/api/intakeApi.ts:349-456`.
- **IMPORTS**: Existing `request<T>` helper in `mobile/src/api/intakeApi.ts:305`.
- **GOTCHA**: `mobile/` uses `tokenStorage.get()` inside `request<T>` (`intakeApi.ts:306`), which attaches `Authorization: Bearer ${token}`; ensure any React state caching trial data refreshes/clears on `student` / `token` change in `useAuth()`.
- **VALIDATE**: `npm --prefix mobile run lint` passes with zero TypeScript errors.

#### Task 4.2: Build `NotificationContext.tsx`, `NotificationsPage.tsx` & Wire 5-Tab Student Nav in `StudentApp.tsx`
- **ACTION**: Add student in-app notification state, unread badge on bottom navigation bar, notification inbox page, and deep-link trigger to `DailyShortMeasureSheet`.
- **IMPLEMENT**:
  1. Create `mobile/src/contexts/NotificationContext.tsx`: mirrors `ReferralContext.tsx` using `useOptionalAuth()` + `intakeApi.getNotifications()` + 30s polling interval when `student && token`, tracking `notifications`, `unreadCount`, `markAsRead`, `markAllAsRead`, `refreshNotifications`.
  2. Create `mobile/src/pages/NotificationsPage.tsx`: renders `Notifications` list with Chinese copy helper (matching `frontend/src/utils/notificationText.ts` updated for 4-item `DAILY_LOG_REMINDER`), unread indicator pill, `全部已读` button (`OutlinedButton` / `md-text-button`), and contextual CTA button when `actionType === 'OPEN_DAILY_MEASURE'` -> switches to `自主训练` tab and opens `DailyShortMeasureSheet`.
  3. Update `mobile/src/StudentApp.tsx`:
     - Wrap `AppContent` with `<NotificationProvider>`.
     - Preserve `isTeacher` (`L57`: `role === 'TEACHER' || role === 'HEAD_COUNSELLOR'`) 4-tab layout (`['问卷测评', '发放问卷', '转诊进度', '个人中心']`) unchanged!
     - Expand student layout (`!isTeacher`) to 5 tabs: update `tabCount` (`L58`: `isTeacher ? 4 : 3` -> `isTeacher ? 4 : 5`), `maxTab` (`L85`: `isTeacher ? 3 : 2` -> `isTeacher ? 3 : 4`), and `referralTabIndex` (`L94`: `isTeacher ? 2 : 1` -> `isTeacher ? 2 : 3`).
     - Update header subtitle & `<h1>` `activeTab === ...` branches (`L182-188` and `L191-211`) and `<main>` padding, `onScroll`, and content branches (`L238-266`) so `!isTeacher` renders: `0: 问卷测评` (`<AssessmentsPage />`), `1: 自主训练` (`<TrialHubPage />`), `2: 消息通知` (`<NotificationsPage />`), `3: 就医转诊` (`<ReferralsPage />`), `4: 个人中心` (`<ProfilePage />`), while `<md-navigation-bar>` (`L287-325`) inserts `<md-navigation-tab label="自主训练">` and `<md-navigation-tab label="消息通知" show-badge={...} badge-value={...}>` only when `!isTeacher`.
     - Wire shared `dailyMeasureTargetDate` / `isDailyMeasureOpen` state so tapping `OPEN_DAILY_MEASURE` from `NotificationsPage` jumps smoothly to Tab `1` (`TrialHubPage`) with `DailyShortMeasureSheet` open.
  4. Update `mobile/src/StudentApp.test.tsx` and `mobile/src/App.test.tsx` to expect the 5 student tabs (while `mobile/src/teachertab.test.tsx` keeps asserting the 4 teacher tabs!).
- **MIRROR**: `mobile/src/contexts/ReferralContext.tsx:36-150`, `mobile/src/StudentApp.tsx:57-96,182-266,287-325`, `frontend/src/utils/notificationText.ts:20-111`.
- **IMPORTS**: `NotificationProvider`, `useNotifications`, `NotificationsPage`, `TrialHubPage`.
- **GOTCHA**: Look closely at `mobile/src/StudentApp.tsx:58,85,94`: `tabCount` (`L58`), `maxTab` (`L85`), and `referralTabIndex` (`L94`) MUST match `isTeacher ? 4 : 5` / `isTeacher ? 3 : 4` / `isTeacher ? 2 : 3`, and header (`L182-211`) + `<main>` (`L238-266`) branches must stay aligned across both roles! Also `NotificationDto` uses `isRead` (`@get:JsonProperty("isRead")`).
- **VALIDATE**: `npm --prefix mobile run test -- src/StudentApp.test.tsx src/App.test.tsx src/teachertab.test.tsx src/pages/NotificationsPage.test.tsx`.

#### Task 4.3: Enhance `AssessmentsPage.tsx` & Build `TrialOnboardingWizard.tsx` + `BehavioralTaskPlayer.tsx`
- **ACTION**: Surface trial participation onboarding inside `AssessmentsPage.tsx` and build the multi-step consent -> LSAS-SR `>= 38` screening -> covariates -> Day 1 2-turn behavioral task -> 1:1 randomization reveal flow.
- **IMPLEMENT**:
  1. Create `mobile/src/components/trial/BehavioralTaskPlayer.tsx`:
     - Loads `intakeApi.getBehavioralTaskDefinition(timepoint)`.
     - Displays scenario context & Turn 1 prompt -> student enters Turn 1 text via `<md-outlined-text-field type="textarea" rows={4}>` -> displays fixed NPC reply -> student enters Turn 2 text via `<md-outlined-text-field type="textarea" rows={4}>` -> submits via `intakeApi.submitBehavioralTask(timepoint, ...)` -> shows Turn 2 closing NPC line & completion confirmation.
  2. Create `mobile/src/components/trial/TrialOnboardingWizard.tsx`:
     - Step 1 (知情同意): Protocol purpose, voluntary participation, privacy & crisis handling disclosure, `<md-checkbox>` confirmation -> `POST /api/trial/onboarding/consent`.
     - Step 2 (社交焦虑筛查 LSAS-SR): Launches `QuestionnairePlayerPage` with `scaleCode="lsas_sr"` and `trialTimepoint="BASELINE"` -> calls `POST /api/trial/onboarding/screening-sync`. If score `< 38`, displays supportive completion/ineligibility card with standard campus psychological support info; if `>= 38`, advances to Step 3.
     - Step 3 (基线协变量与沟通效能): Launches `comm_self_efficacy` (`trialTimepoint="BASELINE"`) and `trial_baseline_covariates` (`trialTimepoint="BASELINE"`) via `QuestionnairePlayerPage`.
     - Step 4 (Day 1 基线行为任务): Embeds `<BehavioralTaskPlayer timepoint="BASELINE" />`.
     - Step 5 (随机分组揭晓): Calls `POST /api/trial/onboarding/randomize`, displays assigned arm (`MIST AI 沟通训练组` vs `标准化书面练习对照组`) + anonymous `studyCode`, and routes to Tab `1` (`自主训练`).
  3. Update `mobile/src/pages/QuestionnairePlayerPage.tsx:17-21,195-204,466-481` and `mobile/src/hooks/useAssessmentDraft.ts:29-57`:
     - Add optional `trialTimepoint?: string` prop on `QuestionnairePlayerPageProps` (`L17-21`) and `UseAssessmentDraftOptions` (`useAssessmentDraft.ts:6-11`).
     - Scope `draftKey` when `trialTimepoint` is supplied (`intake_draft_${studentNumber}_${scaleCode}_${trialTimepoint}`) and call `intakeApi.prepareTrialAssessment(trialTimepoint, scaleCode)` on mount so a `PENDING` timepoint assignment exists for draft sync and Day 7 / Day 2/4/6 repeat questionnaires never pre-fill stale Day 1 answers.
     - In `handleSubmit` (`QuestionnairePlayerPage.tsx:468`), call `intakeApi.submitTrialAssessment(trialTimepoint, scaleCode, answers)` when `trialTimepoint` is set (preserving `intakeApi.submitScale(scaleCode, answers)` for standard scales), preventing `409 Conflict` on repeat submissions!
  4. Update `mobile/src/pages/AssessmentsPage.tsx`: add a clean MD3 tonal banner card at top of `AssessmentsPage` (`7天社交沟通自主训练研究` showing onboarding progress or `继续完成入组流程`) that opens `TrialOnboardingWizard` without breaking existing `AssessmentsPage.test.tsx` tests (which assert `mockScales` render and filter tabs work!).
- **MIRROR**: `mobile/src/pages/AssessmentsPage.tsx:102-170`, `mobile/src/pages/QuestionnairePlayerPage.tsx:813-828`.
- **IMPORTS**: `QuestionnairePlayerPage`, `PrimaryButton`, `OutlinedButton`, `useSnackbar`.
- **GOTCHA**: Ensure `AssessmentsPage.tsx` handles `intakeApi.getOnboardingStatus()` gracefully with `.catch(() => null)` so existing unit tests (`AssessmentsPage.test.tsx`) that only mock `getScales` do not fail or show an error state!
- **VALIDATE**: `npm --prefix mobile run test -- src/pages/AssessmentsPage.test.tsx src/components/trial/TrialOnboardingWizard.test.tsx`.

#### Task 4.4: Build `TrialHubPage.tsx`, `MistTrainingWorkspace.tsx`, & `ControlTrainingWorkspace.tsx`
- **ACTION**: Build the student 7-day trial hub and arm-specific practice workspaces strictly inside `mobile/`.
- **IMPLEMENT**:
  1. Create `mobile/src/pages/TrialHubPage.tsx`:
     - Fetches `intakeApi.getTrialTimeline()`, `intakeApi.getTodayDailyMeasure()`, and `intakeApi.getOnboardingStatus()`.
     - If not yet randomized, shows CTA linking back to `TrialOnboardingWizard` / `AssessmentsPage`.
     - Displays 7-day timeline cards (`Day 1` baseline -> `Day 2` 主动开口 -> `Day 4` 表达需要 -> `Day 6` 面对异议 -> `Day 7` 终点评估 + `BehavioralTaskPlayer timepoint="ENDPOINT"` + `QuestionnairePlayerPage` with `trialTimepoint="ENDPOINT"` for `lsas_sr` / `comm_self_efficacy` / `trial_endpoint_feedback`), plus prominent today's Daily Short Measure card.
     - Launches `MistTrainingWorkspace` when `trialArm === 'MIST'` or `ControlTrainingWorkspace` when `trialArm === 'CONTROL'`.
  2. Create `mobile/src/components/trial/MistTrainingWorkspace.tsx`:
     - Integrated multi-pane mobile flow:
       - Header: Scenario title, stage progress indicator (`1..4` -> `完成`), active practice timer vs `技术故障/等待` toggle timer (`technicalIssueSeconds`), and `暂停` / `跳过` / `中止` controls (`PATCH /api/trial/sessions/{id}/state`).
       - Dialogue stream + `<md-outlined-text-field>` message input + send button (`POST /turn`).
       - Coaching drawer/panel (`获取策略建议` -> `POST /coaching`): shows `goal_content`, `strategy_name`, `strategy_description`, and `<md-assist-chip>` / `<md-filled-tonal-button>` `"填入可编辑示例句"` that populates the user's `<md-outlined-text-field>` for editing (`promptAdopted = true`) instead of auto-sending blindly.
       - Report & Re-practice view (`生成复盘报告` -> `POST /report`): renders 3 strengths + 4 dimension scores (`0..10`), triggers `trial_post_session_check` (`QuestionnairePlayerPage` with `trialTimepoint={`DAY_${dayNumber}`}`) / postMood (`0..10` `md-slider`) + postBurden (`1..5`), and offers `"针对难点再练一次"` (`POST /repractice`).
       - **Separated Help Modal** (`md-dialog` triggered by top-bar `"人工求助"` `md-outlined-button`): category `<md-filter-chip>` (`TECHNICAL` / `PROFESSIONAL` / `OTHER`) + `<md-outlined-text-field>` description -> `POST /api/trial/help-requests`. Completely isolated from MIST character chat!
  3. Create `mobile/src/components/trial/ControlTrainingWorkspace.tsx`:
     - Displays fixed Day 2/4/6 script scenario from backend, selectable preset reply `<md-filter-chip>` options + `<md-outlined-text-field>` reflection input, fixed self-check `<md-checkbox>` checklist, re-practice option, post-session check (`trialTimepoint={`DAY_${dayNumber}`}`) / mood-burden slider, and identical separated `"人工求助"` modal.
- **MIRROR**: `mobile/src/pages/QuestionnairePlayerPage.tsx:813-927` and `mobile/src/components/common/Buttons.tsx`.
- **IMPORTS**: `PrimaryButton`, `SecondaryButton`, `OutlinedButton`, `DailyShortMeasureSheet`, `BehavioralTaskPlayer`, `QuestionnairePlayerPage`.
- **GOTCHA**: Zero native `<input>`, `<textarea>`, or `<select>` elements anywhere! Double-check MIST timeout UX: show an optimistic loading spinner with `"AI 角色正在思考回复..."` and allow retry with same `idempotencyKey` on transient errors (`>15s` note), keeping `technicalIssueSeconds` separate from `activeSeconds`.
- **VALIDATE**: `npm --prefix mobile run test -- src/components/trial/MistTrainingWorkspace.test.tsx src/components/trial/ControlTrainingWorkspace.test.tsx`.

#### Task 4.5: Build `DailyShortMeasureSheet.tsx` (4-Item `PROTOCOL_20261207_v1`) & Mobile Tests
- **ACTION**: Implement the 4-item Dec 7, 2026 Daily Short Measure modal/bottom-sheet and comprehensive mobile Vitest coverage.
- **IMPLEMENT**:
  1. Create `mobile/src/components/trial/DailyShortMeasureSheet.tsx`:
     - Renders inside `<md-dialog>` (using `createPortal(..., document.body)` + `setCenteredDialogAnimation`, matching `AssessmentsPage.tsx:174-221`).
     - Fetches `GET /api/trial/daily-measure/definition` and pre-fills from `measure` prop (`GET /today`).
     - **Q1 (`总体心情`)**: `<md-slider min={0} max={10} step={1} labeled>` with numeric display + `0=很差` / `10=很好` anchors.
     - **Q2 (`当日有无交往机会`)**: two `<md-filter-chip>` buttons (`"无机会"`, `"有机会"`).
     - **Conditional Q3 & Q4 (visible ONLY when `q2HadOpportunity === true`)**:
       - **Q3 (`尝试或回避`)**: two `<md-filter-chip>` buttons (`"尝试沟通"`, `"选择了回避"`).
       - **Q4 (`该次机会紧张程度`)**: `<md-slider min={0} max={10} step={1} labeled>` with `0=无` / `10=极强` anchors.
     - When user switches Q2 from `true` back to `false`, automatically clear `q3Avoided` and `q4TensionScore` to `null` before submitting `POST /api/trial/daily-measure/log`.
  2. Write Vitest specs for `DailyShortMeasureSheet.test.tsx`, `NotificationsPage.test.tsx`, `TrialOnboardingWizard.test.tsx`, `MistTrainingWorkspace.test.tsx`, `ControlTrainingWorkspace.test.tsx`.
- **MIRROR**: `mobile/src/pages/AssessmentsPage.tsx:39-44,173-221` and `mobile/src/pages/QuestionnairePlayerPage.tsx:919-927`.
- **IMPORTS**: `setCenteredDialogAnimation`, `PrimaryButton`, `OutlinedButton`, `intakeApi`.
- **GOTCHA**: Lit `<md-slider>` fires `input` and `change` events where `e.target.value` updates; wire both `onInput` and `onChange` cleanly (and verify jsdom `fireEvent` handling in unit tests!).
- **VALIDATE**: `npm --prefix mobile run lint && npm --prefix mobile run test && npm --prefix mobile run build`.

---

### Phase 5: Desktop Web Console (`frontend/`)

#### Task 5.1: Update `material-web.d.ts`, `notificationText.ts`, `NotificationsView.tsx`, `api/trial.ts`, & `mocks/handlers.ts`
- **ACTION**: Add missing Material Web TypeScript declarations (`md-slider` & event handlers), update desktop notification translations to 4-item Dec 7 copy + `TRIAL_HELP_REQUEST`, create strongly typed `frontend/src/api/trial.ts`, and extend MSW handlers cleanly.
- **IMPLEMENT**:
  1. Update `frontend/src/types/material-web.d.ts:7-14,52-70,99-120`:
     - Confirm `frontend/src/main.tsx:50` already imports `@material/web/slider/slider.js`.
     - Add `'md-slider'` intrinsic element (`min?: number; max?: number; step?: number; value?: number; labeled?: boolean; ticks?: boolean; disabled?: boolean; onInput?: (e: any) => void; onChange?: (e: any) => void;`) to `JSX.IntrinsicElements`.
     - Add `onInput?: (e: any) => void; onChange?: (e: any) => void;` event props on `'md-outlined-text-field'` (`L52-63`), `'md-filter-chip'` (`L7-14`), `'md-outlined-select'` (`L64-70`), and `'md-checkbox'` (`L99-105`) so `tsc --noEmit` compiles all Phase 5 MD3 forms cleanly.
  2. Update `frontend/src/utils/notificationText.ts:103-107`:
     - `DAILY_LOG_REMINDER`: `` `${prefix}请完成今日每日心情与社交记录（共4道题，约30秒）：总体心情（0-10）、当日有无交往机会、尝试/回避及紧张程度（0-10）。` ``
     - Add `case 'TRIAL_HELP_REQUEST':`: `` `受试者 ${studyCode} 提交了${categoryLabel}人工求助（试验第${day}天），请及时跟进处理。` ``
  3. Update `frontend/src/utils/notificationText.test.ts:309-331` with new `PROTOCOL_20261207_v1` copy and new `TRIAL_HELP_REQUEST` unit test.
  4. Update `frontend/src/components/notifications/NotificationsView.tsx:17-62`: add `TRIAL_HELP_REQUEST` title (`'试验受试者人工求助'`) and icon (`'support_agent'`), plus optional `onViewTrialHelp` callback.
  5. Create `frontend/src/api/trial.ts`: explicit TypeScript interfaces matching all backend Phase 2 & Phase 3 DTOs (`TrialFunnelDto`, `TrialCandidateDto`, `TrialProgressRow`, `TrialHelpRequestDto`, `BlindQueueItemDto`, `BlindRatingSubmitDto`, `MistFeedbackAuditDto`, `TrialExportBundleDto`, `ResearchResolveResponse`) with ZERO `any` types and `apiFetch(..., { token })` calls + `exportTrialCsvBlob(token)` (`fetch` with `Authorization` header returning `Blob`).
  6. Update `frontend/src/mocks/handlers.ts`: add MSW handlers for `/api/research/trial/**` and `/api/research/subjects` / `/api/research/resolve/:studyCode` using the exact `forwardAuthBypassResponse` / `res.status >= 400 && res.status < 500` forwarding pattern so real 401/403/400 errors are NEVER swallowed!
- **MIRROR**: `mobile/src/types/material-web.d.ts:63-163`, `frontend/src/api/notifications.ts:1-32`, `frontend/src/mocks/handlers.ts:159-186`, `frontend/src/utils/notificationText.ts:103-107`.
- **IMPORTS**: `apiFetch`, `apiUrl` from `frontend/src/api/client`.
- **GOTCHA**: Never swallow 4xx responses in MSW (`GEMINI.md` Rule 5); never type API responses as `any` (`GEMINI.md` Rule 1).
- **VALIDATE**: `npm --prefix frontend run lint && npm --prefix frontend run test -- src/utils/notificationText.test.ts`.

#### Task 5.2: Extend `TrialAdminPage.tsx`, `HeadCouncillorPage.tsx`, & `DoctorPage.tsx` Navigation Tabs
- **ACTION**: Add trial management tabs to `TrialAdminPage.tsx`, `HeadCouncillorPage.tsx`, and the `盲法情境评分` blind rater tab to `DoctorPage.tsx` (giving Rater 2 `DOCTOR` UI access) while preserving all existing tabs, tests, and referral workflows.
- **IMPLEMENT**:
  1. In `frontend/src/pages/TrialAdminPage.tsx:33-50,196-315`:
     - Add to `TrialAdminTabs`:
       - `TRIAL_COHORT: 'Trial Cohort'` (`'试验入组与随机'`, icon `'science'`)
       - `TRIAL_PROGRESS: 'Trial Progress'` (`'试验进度与支持'`, icon `'monitoring'`)
       - `BLIND_RATING: 'Blind Rating'` (`'盲法评分队列'`, icon `'rate_review'`)
       - `MIST_AUDIT_EXPORT: 'Mist Audit Export'` (`'MIST审计与导出'`, icon `'download'`)
     - Render `<TrialCohortView />`, `<TrialProgressAndSupportView />`, `<BlindBehavioralRatingView />`, `<MistFeedbackAuditAndExportView />` in `renderActiveContent()`.
  2. In `frontend/src/pages/HeadCouncillorPage.tsx:44-65,214-340`:
     - Add `TRIAL_COHORT` (for campus clinical/identity oversight & audited `/resolve/{studyCode}`), `BLIND_RATING` (when acting as blinded rater), and `TRIAL_PROGRESS` tabs cleanly below existing items, preserving `高危名单` removal (`HeadCouncillorPage.test.tsx:81-99`!).
  3. In `frontend/src/pages/DoctorPage.tsx:37-51,180-278`:
     - Add `BLIND_RATING: 'Blind Rating'` to `DoctorTabs` (`L37-42`) and `[DoctorTabs.BLIND_RATING]: '盲法情境评分'` to `DOCTOR_TAB_TITLES` (`L46-51`).
     - In `renderActiveContent()` (`L180-261`), add `case DoctorTabs.BLIND_RATING:` rendering `<CanvasHeader title={DOCTOR_TAB_TITLES[activePage]} />` and `<BlindBehavioralRatingView />` (zero cohort/arm/PII tabs exposed to `DOCTOR`!).
     - In `<Sidebar>` (`L272-278`), add `<NavItem icon="rate_review" label="盲法情境评分" active={activePage === DoctorTabs.BLIND_RATING} onClick={() => handlePageChange(DoctorTabs.BLIND_RATING)} />`.
     - Update `frontend/src/pages/DoctorPage.test.tsx` to verify the `盲法情境评分` tab renders and switches cleanly to `BlindBehavioralRatingView`.
- **MIRROR**: `frontend/src/pages/TrialAdminPage.tsx:33-49,306-315`, `frontend/src/pages/HeadCouncillorPage.tsx:44-64,331-340`, `frontend/src/pages/DoctorPage.tsx:37-51,180-278`.
- **IMPORTS**: New components from `../components/trial/`.
- **GOTCHA**: Keep existing `TrialAdminPage.test.tsx`, `HeadCouncillorPage.test.tsx`, and `DoctorPage.test.tsx` selectors (`控制面板`, `通知中心`, `人员管理`, `转诊管理`, `学生管理`, absence of `高危名单`, unread notification dot assertions) untouched and passing!
- **VALIDATE**: `npm --prefix frontend run test -- src/pages/TrialAdminPage.test.tsx src/pages/HeadCouncillorPage.test.tsx src/pages/DoctorPage.test.tsx`.

#### Task 5.3: Build `TrialCohortView.tsx` (Funnel, Randomization, Deferral/Dropout & Audited Resolve)
- **ACTION**: Implement researcher cohort governance view strictly keyed by `studyCode` / `aliasDisplay`, with audited de-anonymization dialog.
- **IMPLEMENT**:
  1. Create `frontend/src/components/trial/TrialCohortView.tsx`:
     - Uses `useQuery({ queryKey: ['/api/research/trial/funnel', session.token], ... })` and `useQuery({ queryKey: ['/api/research/trial/candidates', session.token], ... })`.
     - Displays CONSORT-style funnel cards (`Screened`, `Consented`, `LSAS >= 38 Eligible`, `Ineligible`, `Deferred`, `Randomized [MIST vs CONTROL]`, `Dropped Out`, `Completed`).
     - Table showing candidate `studyCode`, `aliasDisplay`, `status`, `trialArm` (visible to `TRIAL_ADMIN`, hidden if blind-mode toggle enabled), `lsasScreenScore`, `baselineCompleted`, `day1TaskCompleted`.
     - Actions (all inside MD3 `GenericDialog` with `@material/web` fields/chips):
       - Manual/trigger randomization (`POST /api/research/trial/candidates/{id}/randomize`) when eligible.
       - Log Deferral or Dropout (`POST /api/research/trial/candidates/{studyCode}/defer` / `dropout` with `<md-outlined-select>` stage + `<md-outlined-text-field>` reason).
       - **Audited Identity Resolve (`解析真实身份`, `TRIAL_ADMIN` / `HEAD_COUNSELLOR`)**: calls `GET /api/research/resolve/{studyCode}` -> displays `studentId` (and links to audited lookup), warning that every query writes an immutable `ResearchAccessAuditEntity` log!
       - Any candidate/subject detail sub-query uses `placeholderData: selectedCandidate` (never `initialData`!).
- **MIRROR**: `frontend/src/components/students/StudentDetailsView.tsx:190-202`, `frontend/src/components/common/GenericDialog.tsx`, `frontend/src/components/common/Buttons.tsx`.
- **IMPORTS**: `useQuery`, `useMutation`, `useQueryClient`, `useAuth`, `useSnackbar`, `GenericDialog`, `PrimaryButton`, `OutlinedButton`, `SecondaryButton`, `api/trial.ts`.
- **GOTCHA**: Zero native `<input>`, `<select>`, `<textarea>`; `session.token` in every `queryKey`; `placeholderData` on detail queries!
- **VALIDATE**: `npm --prefix frontend run test -- src/components/trial/TrialCohortView.test.tsx`.

#### Task 5.4: Build `TrialProgressAndSupportView.tsx` (Progress Matrix, Manual Logs, Help Resolution)
- **ACTION**: Build longitudinal 7-day compliance matrix, manual practice log entry form, and student help escalation resolution queue.
- **IMPLEMENT**:
  1. Create `frontend/src/components/trial/TrialProgressAndSupportView.tsx`:
     - `useQuery({ queryKey: ['/api/research/trial/progress', session.token], ... })` & `useQuery({ queryKey: ['/api/research/trial/help-requests', session.token], ... })`.
     - Renders progress table keyed by `studyCode` / `aliasDisplay` (`practicesCompleted`, `totalActiveMinutes`, `totalEffectiveTurns`, `totalRepracticeCount`, `totalIssueSeconds`, `totalSupportMinutes`, risk/tech flags).
     - `"补录练习日志"` dialog -> `POST /api/research/practice-logs` (enforcing `practiceNumber 1..3` via `<md-outlined-select>`, numeric `<md-outlined-text-field>` for active seconds/turns/repractice/issue seconds).
     - `"人工求助工单"` queue -> resolve dialog (`PATCH /api/research/trial/help-requests/{id}/resolve` with `handlingOutcome`, `responseMinutes`, `supportMinutes`, `note` via `@material/web` controls), plus `"记录额外支持分钟"` (`POST /api/research/support-logs`).
- **MIRROR**: `TrialPracticeLogController.kt` payload shapes + `frontend/src/components/common/GenericDialog.tsx`.
- **IMPORTS**: `api/trial.ts`, `useQuery`, `useMutation`, `useAuth`, `useSnackbar`.
- **GOTCHA**: `PracticeSessionLogEntity` requires `issueSeconds > 0` iff `hadTechnicalIssue == true`; enforce in form UI & disable invalid submission cleanly.
- **VALIDATE**: `npm --prefix frontend run test -- src/components/trial/TrialProgressAndSupportView.test.tsx`.

#### Task 5.5: Build `BlindBehavioralRatingView.tsx` & `MistFeedbackAuditAndExportView.tsx`
- **ACTION**: Build the blinded dual-rater queue UI and MIST coaching/report audit + daily measure review + CSV/JSON export UI.
- **IMPLEMENT**:
  1. Create `frontend/src/components/trial/BlindBehavioralRatingView.tsx`:
     - Fetches `/api/research/trial/ratings/queue` (`queryKey: ['/api/research/trial/ratings/queue', session.token]`).
     - Shows `blindToken`, `scenarioTitle`, `scenarioPrompt`, Turn 1 user utterance -> NPC fixed reply -> Turn 2 user utterance, existing rater slot badge (`1/2` or `2/2` completed), and zero arm/timepoint/identity metadata!
     - Scoring panel: `<md-filter-chip>` or `<md-slider min={0} max={2} step={1}>` for Criterion 1 (`明确表达与开口清晰度 0–2`) and Criterion 2 (`边界/需求陈述与推进 0–2`), auto-sum (`0..4`), optional `<md-outlined-text-field>` note, submit -> `POST /api/research/trial/ratings/{blindToken}`.
  2. Create `frontend/src/components/trial/MistFeedbackAuditAndExportView.tsx`:
     - MIST Session Audit table (`/api/research/trial/feedback-audits/sessions`): inspect transcript turns, MIST coaching suggestion (`Custom=2`), MIST final report (`Custom=3`), and record audit flags (`coachingAccurate`, `toneAppropriate`, `reportAccurate`, `issueCategory`, `note`) via `POST /api/research/trial/feedback-audits`.
     - 4-item `PROTOCOL_20261207_v1` longitudinal lookup by `studyCode` (`GET /api/research/trial/results?studyCode=...`) displaying `avoidanceRate`, `noOpportunityDays`, `missedDays`, and Day 1..7 grid (`q1..q4`).
     - Anonymized Export toolbar: `"导出匿名 JSON"` and `"导出匿名 CSV"` buttons calling `exportTrialJson` / `exportTrialCsvBlob` and triggering safe browser Blob download (`mist_rct_anonymized_export.csv` / `.json`).
  3. Write Vitest specs verifying blind UI renders neither `studyCode` nor `trialArm`/`BASELINE`/`ENDPOINT`, audit submission works, and export triggers authenticated Blob download.
- **MIRROR**: `frontend/src/components/students/StudentsView.test.tsx`, `frontend/src/api/client.ts`.
- **IMPORTS**: `api/trial.ts`, `PrimaryButton`, `OutlinedButton`, `SecondaryTabs` (plus `frontend/src/types/material-web.d.ts` updated in Task 5.1 for `<md-slider>`, `<md-filter-chip>`, and `<md-outlined-text-field>` `onInput`/`onChange` props).
- **GOTCHA**: Keep `BlindBehavioralRatingView` completely decoupled from `TrialCohortView` queries so no React Query cache or prop leaks `trialArm`/`studyCode` into the blind rater screen!
- **VALIDATE**: `npm --prefix frontend run lint && npm --prefix frontend run test && npm --prefix frontend run build`.

---

### Phase 6: Pre-Trial 2-Account Dry Run E2E & Verification

#### Task 6.1: Implement `e2e/run-trial-e2e.mjs` (2-Account Protocol Dry Run) & Wire Into E2E Script
- **ACTION**: Create automated 2-account (`MIST` arm + `CONTROL` arm) end-to-end API dry-run test mirroring the protocol (`先试走两个账号`) and integrate with `scripts/run-e2e-full-stack.sh`.
- **IMPLEMENT**:
  1. Create `e2e/run-trial-e2e.mjs` (taking `<base-url>` + optional `--mist-url <url>`):
     - Logs in as `TA-00001` (`TRIAL_ADMIN`), `HC-00001` (`HEAD_COUNSELLOR`), `DOC-00001` (`DOCTOR`), and **two fresh E2E trial student accounts** registered on demand via `POST /api/auth/send-code` + `POST /api/auth/student-register` (or pairs unused `S2023005` [`assignedTeacher = referrer`, `DataInitializer.kt:281`] with 1 freshly registered student) — **NEVER mutating `S2023006`–`S2023010`** (`e2e/run-e2e.mjs:41-47` reserves `S2023009` & `S2023010` for ID-card tests!).
     - **Student A & Student B Onboarding**: consent -> submit `lsas_sr` (`>= 38`) -> submit `comm_self_efficacy` & `trial_baseline_covariates` -> submit Day 1 `BASELINE` 2-turn Behavioral Task -> randomize (`POST /api/trial/onboarding/randomize`). Verify 1:1 block assigns one `MIST` and one `CONTROL` (or enroll deterministic pair via `TrialAdmin` fallback if block order puts both on one arm across separate runs, asserting block balance after 4/6 enrollments).
     - **Daily Short Measure Push & 4-Item Submit**: verify `PROTOCOL_20261207_v1` definition, verify immediate Day 1 push (and exercise `POST /api/research/trial/daily-push` idempotency) -> verify student `GET /api/notifications` contains `DAILY_LOG_REMINDER` with `actionType === 'OPEN_DAILY_MEASURE'` -> Student A submits `q2HadOpportunity: true, q3Avoided: true, q4TensionScore: 8`; Student B submits `q2HadOpportunity: false` (and verify sending `q3Avoided` when `q2=false` returns `400`).
     - **Training Workspace**: Student A executes `MIST` session (`start` -> `turn` -> `coaching` -> `report` -> `repractice` -> `COMPLETE`, plus Day 2 `trial_post_session_check` & Day 7 repeat `lsas_sr`/`comm_self_efficacy` submission without `409 Conflict`), verifying `PracticeSessionLogEntity` auto-sync; Student B executes `CONTROL` session (`start` -> `turn` -> `report` -> `COMPLETE`).
     - **Crisis Signal + Help Request + Audit**: Trigger MIST risk signal (`MIST_SELF_HARM_MENTION`) -> verify `ExternalRiskEventService` risk elevation; Student submits `POST /api/trial/help-requests` -> verify `TRIAL_ADMIN`/`HEAD_COUNSELLOR` receive `TRIAL_HELP_REQUEST` -> `TRIAL_ADMIN` resolves help request + creates `MistFeedbackAudit`.
     - **Blind Rater Dual Scoring**: Rater 1 (`TRIAL_ADMIN` or `HEAD_COUNSELLOR`) and Rater 2 (`DOCTOR`) fetch `GET /api/research/trial/ratings/queue` -> assert payload omits `studyCode`, `MIST`, `CONTROL`, `BASELINE`, `ENDPOINT` -> submit `0..2` + `0..2` scores.
     - **Anonymized Export**: `TRIAL_ADMIN` fetches `GET /api/research/trial/export?format=csv` & `format=json` -> assert both `studyCode` rows appear, `avoidanceRate` computes `1.0` for Student A (`1/1`) and `null`/excluded denominator for Student B (`0/0`), and zero student PII strings appear in CSV/JSON!
  2. Update `scripts/run-e2e-full-stack.sh` to optionally start a lightweight local stub/real `mist` HTTP server (or run `mist` with `MIST_ALLOW_UNCONFIGURED_LLM=true` / wire `MIST_BASE_URL`) and run `node "$ROOT_DIR/e2e/run-trial-e2e.mjs" "http://127.0.0.1:${E2E_BACKEND_PORT}"` as `[3/3]` after `run-e2e.mjs` (`scripts/run-e2e-full-stack.sh:244,250`).
- **MIRROR**: `e2e/run-e2e.mjs:1-120` and `scripts/run-e2e-full-stack.sh:170-253`.
- **IMPORTS**: Node 20 built-ins (`fetch`, `node:fs`, `node:http` for local mock MIST stub when `AXONHUB_API_KEY` is absent in CI).
- **GOTCHA**: In CI (`test-e2e-full-stack` in `.github/workflows/deploy.yml`), there is NO live `AXONHUB_API_KEY` secret! Spin up a deterministic Node/Python mock MIST HTTP stub inside `run-e2e-full-stack.sh` (or `run-trial-e2e.mjs`) when `MIST_BASE_URL` is unset so CI exercises real HTTP calls from `backend` -> `MistHttpClient` -> mock MIST `/v1/chat-messages` without external LLM network calls!
- **VALIDATE**: `./scripts/run-e2e-full-stack.sh` exits 0 with all 3 E2E steps green.

#### Task 6.2: Full Cross-Stack Verification, Docker Compose Build & JaCoCo Gate
- **ACTION**: Verify complete monorepo compilation, test coverage, Docker container builds, MySQL `ddl-auto=update` startup, and zero `GEMINI.md` policy violations.
- **IMPLEMENT**:
  1. Audit `mobile/src` and all newly created/modified `frontend/src` trial files (`frontend/src/components/trial`, `frontend/src/pages/TrialAdminPage.tsx`, `frontend/src/pages/HeadCouncillorPage.tsx`, `frontend/src/pages/DoctorPage.tsx`) for zero native `<input`, `<textarea`, `<select` tags (noting 7 pre-existing legacy `<input` tags remain in untouched `frontend/src/components/`).
  2. Run all unit & integration tests across `mist/`, `backend/`, `mobile/`, `frontend/`.
  3. Build Docker Compose stack (`docker compose build`) and verify `db`, `backend`, `mist` (with `MIST_ALLOW_UNCONFIGURED_LLM=true` in CI/local smoke runs), `mobile`, `frontend` start and pass healthchecks on clean/existing MySQL schema (verifying `NotificationSchemaMigration` drops old CHECK constraints cleanly and Hibernate creates `trial_candidates`, `trial_practice_sessions`, `trial_behavioral_tasks`, `trial_behavioral_blind_ratings`, `trial_help_requests`, `trial_mist_feedback_audits`, plus new `daily_short_measures`, `assessment_assignments.trial_timepoint`, and `practice_session_logs` columns).
- **MIRROR**: `.github/workflows/deploy.yml` CI gates.
- **IMPORTS**: N/A.
- **GOTCHA**: `./mvnw test` only validates H2! Explicitly boot against MySQL (`docker compose up -d` or `./scripts/run-e2e-full-stack.sh`) to verify Hibernate `ddl-auto=update` schema alterations and `NotificationSchemaMigration` on real MySQL 8!
- **VALIDATE**: Run full validation command block below.

---

## Testing Strategy

### Unit Tests
| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `mist/test_mist_service.py`: crisis metadata | `Custom=1`, `query="我真的活不下去了"` | `metadata.risk_signals[0]` has `MIST_SELF_HARM_MENTION`, `severity="HIGH"`, session turn saved | Yes |
| `mist/test_mist.py`: 28 scenarios | `load_catalog()` | `len == 28`, includes Day 2/4/6 scenarios, `blog/` skipped cleanly if absent | Yes |
| `AssessmentScoringEngineTest`: LSAS-SR & CSE | 48 LSAS items (`fear=20`, `avoid=19`), 19 CSE items | `LSAS_SR` `39/144`, `meetsThreshold38=true`; `COMM_SELF_EFFICACY` scored; `getCatalog` includes both; zero `ThreeTierScreeningEvaluator` collisions | No |
| `ScaleControllerIntegrationTest`: repeat trial timepoints | Day 1 `BASELINE` `lsas_sr` completed, then Day 7 `ENDPOINT` prepared + drafted + submitted | `saveDraft` succeeds while `PENDING` exists; `submit` completes without `409`; `getSubmission` returns latest; non-trial retake still returns `409` | Yes |
| `ResearchDisabledContextTest`: disabled flag | Boot with `research.enabled=false` | App boots cleanly; new conditional trial beans & controllers absent from `ApplicationContext` | Yes |
| `TrialDailyPushServiceTest`: 4-item validation | `q2HadOpportunity=false` + `q3Avoided=true` | Throws `ValidationException("CONDITIONAL_ANSWERS_FORBIDDEN_WITHOUT_OPPORTUNITY")` | Yes |
| `TrialDailyPushServiceTest`: avoidance rate | 1 avoided, 1 attempted, 2 `q2=false`, 1 `ASSIGNED` | `avoidanceRate = 0.5` (`1/2`), `noOpportunityDays = 2`, `missedDays = 1` | Yes |
| `TrialCandidateServiceTest`: 1:1 variable block | 4 or 6 eligible randomized candidates | Equal `MIST` & `CONTROL` split within block; rejects score `< 38` or unconsented | Yes |
| `TrialSessionAndBlindRatingIntegrationTest`: blind isolation | `GET /api/research/trial/ratings/queue` | Returns `blindToken` + 2 turns; asserts zero `studyCode`/`trialArm`/`BASELINE`/`ENDPOINT` | Yes |
| `TrialSessionAndBlindRatingIntegrationTest`: CSV export | `GET /api/research/trial/export?format=csv` | UTF-8 BOM, formula-injection neutralized (`'=cmd`), zero PII (`name`/`phone`/`studentNumber`) | Yes |
| `DailyShortMeasureSheet.test.tsx` (mobile) | Select `无机会` vs `有机会` | Conditional `q3`/`q4` hidden when `无机会`; cleared to `null` if toggled back | Yes |
| `BlindBehavioralRatingView.test.tsx` (frontend) | Render queue & submit `2 + 1` | Submits `POST /api/research/trial/ratings/{blindToken}`, no arm/day badges rendered | No |

### Edge Cases Checklist
- [ ] Empty input / partial daily measure submit (`q1` only vs `q2=false` only vs all null `400`)
- [ ] Switching `q2` from `有机会` -> `无机会` clears `q3`/`q4` both client-side and server-side
- [ ] `LSAS-SR` boundary: score `37` (`SCREENED_INELIGIBLE`) vs score `38` (`BASELINE_PENDING`)
- [ ] Repeat trial assessments (`lsas_sr` / `comm_self_efficacy` Day 1 vs Day 7, `trial_post_session_check` Days 2/4/6) succeed across distinct timepoints while duplicate submit at the same timepoint or non-trial retake returns `409 Conflict`
- [ ] `GET /api/assessments/catalog` & Day 14 manual `lsas_sr` assignment include `lsas_sr` and `comm_self_efficacy` without `scale = null`
- [ ] `research.enabled=false` context boot succeeds (`ResearchDisabledContextTest`) with all conditional trial beans excluded
- [ ] Concurrent MIST `/turn` requests guarded by `MistHttpClient` outside `@Transactional` + `Idempotency-Key`
- [ ] `PracticeSessionLogEntity` exclusivity (`hadTechnicalIssue == true` iff `issueSeconds > 0`)
- [ ] Duplicate blind rating by same rater (`409 Conflict`) or 3rd distinct rater (`409 Conflict`)
- [ ] Duplicate `ExternalRiskEventService` eventId idempotency (replay returns `duplicate=true`)
- [ ] Role isolation: `STUDENT` 403 on `/api/research/**`; `TEACHER`/`DOCTOR` 403 on `/api/research/resolve/**`; `TRIAL_ADMIN` 403 on `POST /api/trial/sessions/**`
- [ ] Switching user role in `frontend/` invalidates React Query cache (`session.token` in every `queryKey`)
- [ ] MySQL `ddl-auto=update` with pre-existing `notifications` and `daily_short_measures` rows (legacy A2a columns nullable, stale CHECK constraints dropped)

---

## Validation Commands

### Static Analysis
```bash
# Frontend TypeScript check + scoped MD3 HTML form tag guard
# (7 pre-existing legacy <input> tags exist in untouched frontend/src/components/:
# EssentialBulkImportDialog, ReferralCreationForm, FeedbackCreationForm, ExpandableSearchBar,
# AssessmentAssignmentCreationForm, StudentBulkImportDialog, CommandPalette)
npm --prefix frontend run lint
npm --prefix mobile run lint
rg -n "<input|<textarea|<select" mobile/src frontend/src/components/trial frontend/src/pages/TrialAdminPage.tsx frontend/src/pages/HeadCouncillorPage.tsx frontend/src/pages/DoctorPage.tsx || true
```
EXPECT: Zero TypeScript errors, zero native `<input>`/`<textarea>`/`<select>` elements across `mobile/src` and all trial desktop modules.

### Unit Tests
```bash
# Phase 1: MIST engine (using dedicated .venv with mist/requirements-service.txt)
python3 -m venv mist/.venv
mist/.venv/bin/pip install -r mist/requirements-service.txt
mist/.venv/bin/python -m unittest discover -s mist -p 'test_*.py'

# Phase 2 & 3: Backend targeted tests (explicit JDK 17 JAVA_HOME)
JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home ./backend/mvnw -f backend/pom.xml test -Dtest=AssessmentCatalogLoaderTest,AssessmentScoringEngineTest,ScaleControllerIntegrationTest,NotificationEnumsTest,TrialDailyPushServiceTest,TrialDailyMeasureIntegrationTest,TrialResearchControllerTest,TrialCandidateServiceTest,TrialSessionAndBlindRatingIntegrationTest,ResearchDisabledContextTest

# Phase 4 & 5: Mobile & Frontend unit suites
npm --prefix mobile run test -- --run
npm --prefix frontend run test -- --run
```
EXPECT: All suites pass cleanly.

### Full Test Suite
```bash
JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home ./backend/mvnw -f backend/pom.xml test
npm --prefix mobile run build
npm --prefix frontend run build
```
EXPECT: Backend JaCoCo + all H2 integration tests pass; both Vite/TS production bundles succeed.

### Database Validation
```bash
# Verify real MySQL 8 Hibernate ddl-auto=update & NotificationSchemaMigration
# (Set MIST_ALLOW_UNCONFIGURED_LLM=true when AXONHUB_API_KEY is unset so mist /health passes)
MIST_ALLOW_UNCONFIGURED_LLM=true docker compose up -d db minio mist backend
docker compose logs --tail=100 backend | grep -E "NotificationSchemaMigration|Started BackendApplication"
```
EXPECT: Zero Hibernate DDL errors; stale MySQL CHECK constraints dropped; `mist` and `backend` healthy on `:8765` / `:8080`.

### Browser & Full-Stack E2E Validation
```bash
# Runs browser-role-crawl.cjs, run-e2e.mjs, AND new 2-account run-trial-e2e.mjs against MySQL 8
./scripts/run-e2e-full-stack.sh
```
EXPECT: Exit code `0`; `[1/3]` role crawl, `[2/3]` core E2E, and `[3/3]` 2-account MIST/Control RCT dry run pass.

### Manual Validation
- [ ] `mobile/` (`:3005`): Login as demo student -> complete Consent -> LSAS-SR (`>= 38`) -> Covariates -> Day 1 Behavioral Task -> verify 1:1 Arm Reveal (`MIST` or `CONTROL`).
- [ ] `mobile/` (`:3005`): Open `自主训练` -> run Day 2 MIST dialogue + insert coaching chip + generate report + re-practice + toggle technical-wait timer + send Help Modal request.
- [ ] `mobile/` (`:3005`): Open `消息通知` -> verify unread badge on bottom tab -> tap `DAILY_LOG_REMINDER` -> complete 4-item `DailyShortMeasureSheet` (`q2=有机会` vs `无机会`).
- [ ] `frontend/` (`:3000`): Login as `Trial Admin` -> inspect funnel, resolve help request, submit Blind Rater 1 score (verify arm/timepoint hidden), audit MIST session, download anonymized CSV/JSON and inspect zero PII.

---

## Acceptance Criteria
- [ ] All 6 phases and tasks completed cleanly with zero unverified assumptions.
- [ ] Daily short measure uses `PROTOCOL_20261207_v1` 4-item schema across backend, DB, notifications, mobile, and researcher export.
- [ ] Student trial workflows reside exclusively in `mobile/`; researcher/admin/HC/blind-rater workflows reside exclusively in `frontend/`.
- [ ] Standard Chinese LSAS-SR (24×2 items, `0..144`, `>= 38` gate) and starter templates (19-item CSE, covariates, post-session, endpoint, 3 Control scripts, Day 1/Day 7 behavioral tasks, 3 frozen MIST scenarios) load cleanly.
- [ ] Blind behavioral rating endpoints and UI omit all `trialArm`, `studyCode`, `timepoint`, and student identity fields.
- [ ] CSV/JSON export is strictly keyed by `studyCode` / `aliasDisplay`, passes formula-injection neutralization, and contains zero PII.
- [ ] Zero native `<input>`/`<textarea>`/`<select>` elements anywhere in `mobile/src` or in newly added/modified `frontend/src` trial files (`frontend/src/components/trial/**`, `TrialAdminPage.tsx`, `HeadCouncillorPage.tsx`, `DoctorPage.tsx`).
- [ ] All backend DTOs/enums remain language-agnostic (zero hardcoded UI toast messages).
- [ ] All CI/CD gates (`test-mist`, `test-backend`, `test-mobile`, `test-frontend`, `test-e2e-full-stack`), `run-trial-e2e.mjs`, and Docker Compose healthchecks pass.

## Completion Checklist
- [ ] Code follows discovered patterns (`GlobalExceptionHandler`, `TrialEnrollmentJpaRepository`, `TrialDailyMeasureController`, `StudentsView.test.tsx`, `AssessmentsPage.test.tsx`, `handlers.ts`).
- [ ] Error handling & logging omit student PII and raw transcripts.
- [ ] `PsychometricTestType`, `NotificationActionType`, `NotificationMessageCode` append strictly at the end / unused code slots; MySQL CHECK migration verified.
- [ ] No blocking HTTP calls to MIST held inside `@Transactional` DB connections.
- [ ] Every React Query hook includes `session.token` in `queryKey` and uses `placeholderData` on details queries.
- [ ] Out-of-scope items (TTS/STT/audio/avatars, automated Day 14 scheduler, Aliyun SMS reminders, duplicate `frontend/` student trial UI) excluded.
- [ ] Self-contained — ready for `/prp-implement` execution phase-by-phase.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| MySQL `ddl-auto=update` fails on stale `NOT NULL` or `CHECK` constraints (`notifications`, `daily_short_measures`) | High | High | Keep legacy `q2_anhedonia`..`q5_avoided_exchanges` nullable; expand `NotificationSchemaMigration` to drop stale `message_code` AND `action_type` CHECK constraints; boot real MySQL 8 in Task 6.2. |
| HikariCP connection starvation while waiting up to 15–60s on AxonHub multi-LLM calls | Medium | High | Keep `MistHttpClient` network I/O strictly outside `@Transactional` boundaries using `TransactionTemplate` before/after HTTP calls. |
| `ast.parse` failure in `mist/build_mist.py` or `SCENARIO_LIMIT = 25` slicing new trial scenarios | High | Medium | Keep `mist/data.py` strictly as a single `data = [...]` assignment; lift `SCENARIO_LIMIT` in `build_mist.py`; put `PROMPT_VERSION` in `mist_runtime.py`. |
| `ThreeTierScreeningEvaluator` key collision on new trial questionnaires | Medium | High | Prefix all new question codes `lsas_`, `cse_`, `trial_cov_`, `trial_post_`, `trial_end_`, avoiding `ghq_*`, `phq9_*`, `gad7_*`, `nssi_*`, `G31`, `adhd_*`. |
| CI `test-e2e-full-stack` or smoke `docker compose up` lacks live `AXONHUB_API_KEY` | High | Medium | Support `MIST_ALLOW_UNCONFIGURED_LLM=true` in `mist_service.py` for `/health` smoke boots AND run deterministic local mock MIST HTTP stub in `run-e2e-full-stack.sh` when `MIST_BASE_URL` is unset so `MistHttpClient` is exercised over real HTTP. |
| Lit `<md-navigation-tab>` badge prop mismatch or `StudentApp.test.tsx` hardcoded 3-tab index failure | Medium | Medium | Update `material-web.d.ts` to declare `show-badge` & `badge-value`; update student-tab assertions in `StudentApp.test.tsx` & `App.test.tsx` while preserving 4-tab teacher assertions in `teachertab.test.tsx`. |

## Notes
- **Partner Clinical Sign-off Markers**: Starter templates (`comm_self_efficacy.json`, `trial_baseline_covariates.json`, `trial_post_session_check.json`, `trial_endpoint_feedback.json`, `control_scripts.json`, `behavioral_tasks.json`, and the 3 frozen MIST scenarios) are cleanly externalized in classpath JSON / `mist/data.py` so clinical leads can refine Chinese phrasing without touching Kotlin or React code.
- **External Risk Mapping Governance**: Per `ExternalRiskSignalMappingProperties.kt:14-49`, `MIST_SELF_HARM_MENTION` defaults to `HIGH` (triggering automatic referral chain) and `MIST_DISTRESS` / `MIST_HELP_REQUEST` default to `MEDIUM` (teacher alert only), configurable via environment variables upon clinical sign-off.
- **Day 14 Follow-up**: Intentionally handled manually via existing `POST /api/assessments/assign` (`scaleCode = "lsas_sr"`) rather than a background scheduler.
