# Architecture: Assign/Unassign & View Assigned Teacher in Student Details View

## 1. Locked Requirements Summary
- **Authorization**: Only `head-councillor` (`HEAD_COUNSELLOR`) and `admin` (`SYSTEM_ADMIN`) may assign, change/reassign, or unassign a student's teacher from `StudentDetailsView`. Read-only roles (e.g., `teacher`) view the assigned teacher card without mutation controls.
- **Assigned Teacher Card in `StudentDetailsView` (`OVERVIEW`)**:
  - Remove the redundant plain-text `负责教师` row from `学籍信息` (`getStudentAcademicItems`).
  - Render a dedicated `负责教师` `DetailsSection` in the `临床概览` (`OVERVIEW`) tab:
    - **Assigned state**: Circular initial avatar (`AvatarBadge`), teacher **name**, **employee number** (`assignedTeacherEmployeeNumber`), and a trailing `chevron_right` arrow prepared for future click-away navigation to teacher details (`onTeacherClick?: (teacherId: number) => void`). For `head-councillor` and `admin`, render `更换教师` and `取消分配` controls outside the clickable identity row (works even when `AdminPage` -> `AdminTabs.USERS` overrides footer with `UserGovernanceFooter`).
    - **Unassigned state**: Empty state (`暂未分配负责教师`) with an `分配教师` action button for `head-councillor` and `admin`.
- **Default `<ActionFooter>` Controls**:
  - In addition to the Overview card, for `head-councillor` and `admin`, render contextual buttons in `StudentDetailsView`'s default `<ActionFooter>` alongside `发起转诊` and `分配问卷`: `分配教师` when unassigned; `更换教师` and `取消分配` when assigned.
- **Picker Sheet & Confirmations**:
  - Mirror `AssignStudentsBottomSheet` / `TeacherCaseloadSection` using a searchable `CreationOverlay` bottom sheet (`AssignTeacherBottomSheet`) listing `ACTIVE` teachers with caseload counts and single-select `<md-radio>` selection.
  - Show a `<GenericDialog>` confirmation when reassigning from an existing teacher (`更换负责教师确认`) and when unassigning (`取消分配确认`).
- **Backend & Mock Parity**:
  - Reuse `GET /api/teachers?status=ACTIVE`, `POST /api/teachers/{teacherId}/students`, and `DELETE /api/teachers/{teacherId}/students/{studentId}`.
  - Extend `StudentDto` (and frontend `Student` / `StudentDto` + MSW mocks/handlers) with `assignedTeacherEmployeeNumber`.

---

## 2. Backend & Domain Design (DDD)

### 2.1 Aggregate Boundaries & Invariants
- **Persistence & Ownership**: `StudentEntity` owns `@ManyToOne(fetch = FetchType.LAZY) assignedTeacher: TeacherEntity?` (`assigned_teacher_id`), structurally enforcing `0..1` teacher per student. Pure domain model `Student` (`model/Student.kt`) continues to reference `Teacher` strictly by ID (`assignedTeacherId: Long?`).
- **Application Orchestration (`TeacherService`)**:
  - Reuse `TeacherController` (`allowedRoles = {SYSTEM_ADMIN, HEAD_COUNSELLOR}`) and `TeacherService.assignStudents` / `unassignStudent`.
  - **Hardening `loadTeacherAndUser` for Assign/Reassign**: Enforce `teacherUser.role == UserRole.TEACHER && teacherUser.deletedAt == null && teacherUser.status == AccountStatus.ACTIVE` (throwing `ConflictException` / existing status exception semantics if violated).
  - **Permissive Unassign / Reassign-Away**: Preserve `unassignStudent` NOT requiring the currently assigned teacher to still be `ACTIVE` (since disabling/deleting a teacher preserves historical `assigned_teacher_id`). Likewise, `assignStudents` checks `ACTIVE` only on the target teacher, allowing replacement away from disabled/deleted teachers.
  - **Optimistic Conflict Guard**: `DELETE /api/teachers/{teacherId}/students/{studentId}` verifies `student.assignedTeacher?.userId == teacherId` (`409 ConflictException` on mismatch), preventing stale-tab TOCTOU overwrites.
  - **Read-Path Visibility of Non-Active Teachers**: Unlike `StudentStaffContactResolver` (which hides non-`ACTIVE` teachers from students' own profile view), `StudentService` / `StudentMapper` MUST still return `assignedTeacherId`, `assignedTeacherName`, and `assignedTeacherEmployeeNumber` so admins and head councillors can see and unassign/replace disabled or deleted teachers.

### 2.2 Read Contract & Zero-N+1 Resolution (`open-in-view=false` Safe)
- **`StudentDto.kt`**: Add `val assignedTeacherEmployeeNumber: String? = null`.
- **Single-Query Batch Projection (`TeacherJpaRepository`)**:
  - Add `TeacherIdentityProjection` (`getUserId(): Long`, `getName(): String`, `getEmployeeNumber(): String?`) and `@Query` using `LEFT JOIN TeacherEntity t ON t.userId = u.id WHERE u.id IN :teacherIds` (`findTeacherIdentitiesByUserIds`).
  - Reading `entity.assignedTeacher?.userId` inside `StudentMapper.toModel` accesses only the Hibernate proxy ID (zero lazy SELECTs).
- **`StudentMapper.kt`**:
  - Keep existing `toDto(model: Student)` and `toDto(model: Student, teacherNameLookup: Map<Long, String>?)` delegating cleanly for backwards compatibility, and add `toDto(model: Student, teacherNameLookup: Map<Long, String>?, teacherEmployeeNumberLookup: Map<Long, String?>?)` (distinct arity to avoid JVM `Map` erasure collision).
  - Fallback inside `toDto` when `teacherEmployeeNumberLookup == null`: query `teacherRepository.findById(teacherId).orElse(null)?.employeeNumber`.
- **`StudentService.kt` & `TeacherService.kt`**:
  - Inject/use `TeacherJpaRepository` in `StudentService` with a shared `resolveTeacherIdentities(teacherIds: Set<Long>)` helper used by **both** `fetchAllStudents` (1 batch `IN` query for the entire list) and `fetchStudentDetails` (at most 1 query when assigned).
  - In `TeacherService.getTeacherDetails(teacherId)`, pass in-memory `mapOf(teacherId to user.name)` and `mapOf(teacherId to teacher?.employeeNumber)` to `studentMapper.toDto(...)` (0 extra queries).

---

## 3. Frontend Architecture & Contracts

### 3.1 TypeScript & API Layer
- **`frontend/src/types/index.ts` (`Student`) & `frontend/src/api/students.ts` (`StudentDto`)**:
  - Add `assignedTeacherEmployeeNumber?: string | null`.
- **`frontend/src/api/teachers.ts`**:
  - Reuse `fetchTeachers(token, { status: 'ACTIVE' })`, `assignStudentsToTeacher(teacherId, [Number(student.id)], token)`, and `unassignStudentFromTeacher(teacherId, student.id, token)`.
  - Extract shared `invalidateTeacherAssignmentQueries(queryClient)` helper invalidating:
    - `['/api/students']`
    - `['/api/teachers']`
    - `['/api/admin/users']`
    - `['admin', 'users']`
    (Reuse across `AssignTeacherBottomSheet`, `StudentDetailsView`, `TeacherCaseloadSection`, and `AssignStudentsBottomSheet`.)

### 3.2 `StudentDetailsView.tsx` & `ActionFooter.tsx`
- **Role Gate**: `const canManageTeacher = session.role === 'head-councillor' || session.role === 'admin';`
- **Partial Entity Hydration Guard (`AdminTabs.USERS` & `assessmentPanelConfig`)**:
  - Destructure `isPlaceholderData`, `isFetching`, `isError`, `refetch` from `useQuery<Student>`.
  - Compute `isTeacherHydrating = isPlaceholderData && isFetching && student?.assignedTeacherId === undefined` and `isTeacherFetchError = isError && isPlaceholderData && student?.assignedTeacherId === undefined`.
  - While `isTeacherHydrating`, render a loading indicator inside the `负责教师` section and disable teacher footer actions so `"暂未分配"` never flashes over a synthetic partial student object. On `isTeacherFetchError`, render a retry affordance.
- **Remove Redundant Row**: Delete `UNASSIGNED_TEACHER_DETAIL_LABEL` and `{ id: 'assignedTeacher', ... }` from `getStudentAcademicItems`.
- **Dedicated `负责教师` Section (`OVERVIEW`)**:
  - Rendered inside `<DetailsSection title="负责教师">` below `学籍信息`.
  - **Assigned**: `<AvatarBadge name={teacherName} size="md" />`, `teacherName`, `工号：${assignedTeacherEmployeeNumber}` (fallback `'工号未登记'`), and trailing `chevron_right` icon on the identity row (using optional `onTeacherClick?: (teacherId: number) => void` hook when clickable, without nesting action buttons inside a clickable row). Below or in section actions for `canManageTeacher`: `更换教师` and `取消分配`.
  - **Unassigned**: Clean empty state (`暂未分配负责教师`) + `分配教师` button for `canManageTeacher`.
- **Default `<ActionFooter>`**:
  - Keep `发起转诊` and `分配问卷`.
  - When `canManageTeacher`, append `分配教师` (if unassigned / disabled if hydrating) OR `更换教师` + `取消分配` (if assigned).
  - Update `ActionFooter.tsx` inner flex wrapper from `w-fit` (`overflow-hidden`) to `w-full flex-wrap` so 4 buttons wrap gracefully inside `440px` side panels.
- **Unassign Confirmation `<GenericDialog>`**:
  - Confirms unassigning `student.assignedTeacherName` (and employee number) from `student.name`, guards close while `unassignMutation.isPending`, surfaces backend errors (including `409` conflict + invalidation) via `useSnackbar()`, and calls `invalidateTeacherAssignmentQueries`.
- **Parent Page Key Isolation**:
  - Pass `key={String(selectedItem.id)}` to `<StudentDetailsView>` in `HeadCouncillorPage.tsx`, `AdminPage.tsx`, and `TeacherPage.tsx` (matching `assessmentPanelConfig.tsx`) so switching students resets local dialog state cleanly.

### 3.3 `AssignTeacherBottomSheet.tsx` (New Component)
- Located at `frontend/src/components/students/AssignTeacherBottomSheet.tsx`.
- Opened via `openCreation(title, <AssignTeacherBottomSheet key={...} ... />)` from `CreationContext`.
- Strictly MD3 web components (zero native `<input>`, `<textarea>`, `<select>`):
  - `<md-outlined-text-field>` 300ms-debounced search filtering `ACTIVE` teachers by `name`, `employeeNumber`, or `collegeName`.
  - Student context banner showing target student (`name`, `studentNumber`) and current teacher if assigned.
  - Grouped MD3 list (`getGroupedItemCornerRadius`) with `<md-radio name="assigned-teacher">`, `<AvatarBadge size="sm" />`, teacher name, `employeeNumber · collegeName`, caseload badge (`X 名负责学生`), and `当前负责` disabled badge on the already-assigned teacher.
  - Direct submit when unassigned (`assignStudentsToTeacher`); opens `<GenericDialog title="更换负责教师确认">` (`z-[10000]`) when `student.assignedTeacherId != null`.
  - Invalidates all assignment queries via `invalidateTeacherAssignmentQueries` and shows snackbar feedback on success/error.

### 3.4 MSW Mocks & Handlers Sync
- `frontend/src/mocks/data/students.ts`: Add `assignedTeacherEmployeeNumber: 'EMP-00001'` for students `'1'` and `'2'`; explicit `null` teacher fields on `'3'`–`'8'` (keeping parity with `mocks/data/admin.ts` IDs `7`, `8`).
- `frontend/src/mocks/data/teachers.ts`: Forward `assignedTeacherEmployeeNumber: s.assignedTeacherEmployeeNumber ?? null` in `toStudentDto`.
- `frontend/src/mocks/data/admin.ts`: Ensure at least a second `ACTIVE` teacher (e.g., `EMP-00002`) exists for MSW reassignment flows.
- `frontend/src/mocks/handlers.ts`: Set `assignedTeacherEmployeeNumber` on `POST /api/teachers/:teacherId/students`, clear it on `DELETE /api/teachers/:teacherId/students/:studentId`, and add `4xx` non-masking guard to `GET /api/students/:id`.
