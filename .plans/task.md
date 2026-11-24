# TDD Execution Plan: Assign/Unassign & View Assigned Teacher in Student Details View

## Writable Files

Only the files listed below may be created or modified during Phase 4 execution.

### Backend (Modify)
- `backend/src/main/kotlin/com/medicalsystem/backend/dto/StudentDto.kt`
- `backend/src/main/kotlin/com/medicalsystem/backend/repository/UserJpaRepository.kt`
- `backend/src/main/kotlin/com/medicalsystem/backend/mapper/StudentMapper.kt`
- `backend/src/main/kotlin/com/medicalsystem/backend/service/StudentService.kt`
- `backend/src/main/kotlin/com/medicalsystem/backend/service/TeacherService.kt`
- `backend/src/test/kotlin/com/medicalsystem/backend/mapper/StudentMapperTest.kt`
- `backend/src/test/kotlin/com/medicalsystem/backend/service/StudentServiceTest.kt`
- `backend/src/test/kotlin/com/medicalsystem/backend/service/TeacherServiceTest.kt`

### Backend (Create)
- `backend/src/test/kotlin/com/medicalsystem/backend/service/StudentTeacherIdentityIntegrationTest.kt`

### Frontend (Modify)
- `frontend/src/types/index.ts`
- `frontend/src/api/students.ts`
- `frontend/src/api/teachers.ts`
- `frontend/src/mocks/data/students.ts`
- `frontend/src/mocks/data/teachers.ts`
- `frontend/src/mocks/data/admin.ts`
- `frontend/src/mocks/handlers.ts`
- `frontend/src/mocks/handlers.test.ts`
- `frontend/src/components/common/ActionFooter.tsx`
- `frontend/src/components/staff/TeacherCaseloadSection.tsx`
- `frontend/src/components/staff/TeacherCaseloadSection.test.tsx`
- `frontend/src/components/staff/AssignStudentsBottomSheet.tsx`
- `frontend/src/components/staff/AssignStudentsBottomSheet.test.tsx`
- `frontend/src/components/staff/StaffDetailsView.test.tsx`
- `frontend/src/components/students/StudentDetailsView.tsx`
- `frontend/src/components/students/StudentDetailsView.test.tsx`
- `frontend/src/pages/HeadCouncillorPage.tsx`
- `frontend/src/pages/AdminPage.tsx`
- `frontend/src/pages/TeacherPage.tsx`

### Frontend (Create)
- `frontend/src/components/students/AssignTeacherBottomSheet.tsx`
- `frontend/src/components/students/AssignTeacherBottomSheet.test.tsx`
- `frontend/src/components/common/ActionFooter.test.tsx`

---

## Task Order (TDD Red -> Green -> Refactor)

### Phase 1: Backend Read/Write Contract & Zero-N+1 Teacher Identity Resolution

#### Task 1.1: `StudentDto` & `StudentMapper` (`assignedTeacherEmployeeNumber`)
1. **Red** (`backend/src/test/kotlin/com/medicalsystem/backend/mapper/StudentMapperTest.kt`):
   - Add failing test `toDto uses batch teacherNameLookup and teacherEmployeeNumberLookup without extra queries` verifying 3-arg `studentMapper.toDto(model, mapOf(201L to "张老师"), mapOf(201L to "EMP-201"))` populates `assignedTeacherId = 201L`, `assignedTeacherName = "张老师"`, and `assignedTeacherEmployeeNumber = "EMP-201"`, and verifies `never()` calls on `userJpaRepository.findById(201L)` and `teacherRepository.findById(201L)`.
   - Update `toDto falls back to userJpaRepository when lookup omitted and returns null when unassigned` to also mock `teacherRepository.findById(202L)` returning `TeacherEntity(userId = 202L, employeeNumber = "EMP-202", college = ...)` and assert `assignedDto.assignedTeacherEmployeeNumber == "EMP-202"` and `unassignedDto.assignedTeacherEmployeeNumber == null`.
   - Confirm test fails compilation/execution against current `StudentDto` and `StudentMapper`.
2. **Green**:
   - **`backend/src/main/kotlin/com/medicalsystem/backend/dto/StudentDto.kt`**: Add `val assignedTeacherEmployeeNumber: String? = null` at the end of `StudentDto` (preserving default `= null` for all existing callers).
   - **`backend/src/main/kotlin/com/medicalsystem/backend/mapper/StudentMapper.kt`**:
     - Keep `toDto(model: Student)` delegating to `toDto(model, null, null)`.
     - Keep `toDto(model: Student, teacherNameLookup: Map<Long, String>?)` delegating to `toDto(model, teacherNameLookup, null)` (distinct arity avoids JVM type-erasure clash).
     - Implement `toDto(model: Student, teacherNameLookup: Map<Long, String>?, teacherEmployeeNumberLookup: Map<Long, String?>?)`:
       - Resolve `teacherName` from `teacherNameLookup[id]` or fallback `userJpaRepository?.findById(id)?.orElse(null)?.name`.
       - Resolve `teacherEmployeeNumber` from `teacherEmployeeNumberLookup[id]` (when lookup map is non-null) or fallback `teacherRepository.findById(id).orElse(null)?.employeeNumber`.
       - Pass `assignedTeacherEmployeeNumber = teacherEmployeeNumber` to `StudentDto`.
3. **Refactor**: Confirm `StudentMapperTest` passes and existing 1-arg / 2-arg `toDto` callers compile cleanly.

#### Task 1.2: `TeacherJpaRepository` Batch Projection & `StudentService` Single-Query Identity Lookup
1. **Red** (`backend/src/test/kotlin/com/medicalsystem/backend/service/StudentServiceTest.kt` & `backend/src/test/kotlin/com/medicalsystem/backend/service/StudentTeacherIdentityIntegrationTest.kt`):
   - In `StudentServiceTest.kt`:
     - Replace `@Mock private lateinit var userJpaRepository: UserJpaRepository` with `@Mock private lateinit var teacherJpaRepository: TeacherJpaRepository` (matching `StudentService` constructor update).
     - Update `fetchAllStudents batch-fetches...` to mock `teacherJpaRepository.findTeacherIdentitiesByUserIds(setOf(201L))` returning a `TeacherIdentityProjection` (`userId = 201L`, `name = "张老师"`, `employeeNumber = "EMP-201"`), expect 3-arg `studentMapper.toDto(s, mapOf(201L to "张老师"), mapOf(201L to "EMP-201"))`, and assert `assignedTeacherEmployeeNumber == "EMP-201"` with `verify(teacherJpaRepository, times(1)).findTeacherIdentitiesByUserIds(setOf(201L))`.
     - Add test `fetchStudentDetails resolves teacher name and employeeNumber in one batch lookup when assigned` verifying `studentMapper.toDto(model, mapOf(201L to "张老师"), mapOf(201L to "EMP-201"))` and `verify(teacherJpaRepository, times(1)).findTeacherIdentitiesByUserIds(setOf(201L))`.
     - Add test `fetchStudentDetails skips teacher lookup when student is unassigned` verifying `verifyNoInteractions(teacherJpaRepository)` and `studentMapper.toDto(model)`.
   - Create `StudentTeacherIdentityIntegrationTest.kt` (`@SpringBootTest`, `@Transactional`) testing against H2:
     - `TeacherJpaRepository.findTeacherIdentitiesByUserIds` returns `userId`, `name`, and `employeeNumber` via `LEFT JOIN TeacherEntity` in one query, including when the teacher user's status is `DISABLED` or `DELETED` (`deletedAt != null`).
     - `StudentService.fetchAllStudents` and `StudentService.fetchStudentDetails` return `assignedTeacherId`, `assignedTeacherName`, and `assignedTeacherEmployeeNumber` even when the assigned teacher account is `DISABLED` or `DELETED`.
     - `TeacherService.assignStudents` rejects `DISABLED`/`DELETED`/non-`TEACHER` target accounts with `ConflictException`, permits reassigning a student away from a `DISABLED` teacher to an `ACTIVE` teacher, and `TeacherService.unassignStudent` permits unassigning a `DISABLED` teacher while throwing `ConflictException` on `teacherId` mismatch.
2. **Green**:
   - **`backend/src/main/kotlin/com/medicalsystem/backend/repository/UserJpaRepository.kt`**:
     - Define `TeacherIdentityProjection` (`fun getUserId(): Long`, `fun getName(): String`, `fun getEmployeeNumber(): String?`).
     - Add `findTeacherIdentitiesByUserIds(@Param("teacherIds") teacherIds: Collection<Long>): List<TeacherIdentityProjection>` on `TeacherJpaRepository` with JPQL:
       `SELECT u.id AS userId, u.name AS name, t.employeeNumber AS employeeNumber FROM UserEntity u LEFT JOIN TeacherEntity t ON t.userId = u.id WHERE u.id IN :teacherIds`
   - **`backend/src/main/kotlin/com/medicalsystem/backend/service/StudentService.kt`**:
     - Replace `private val userJpaRepository: UserJpaRepository` with `private val teacherJpaRepository: TeacherJpaRepository`.
     - Replace `resolveTeacherNames` with `resolveTeacherIdentities(teacherIds: Set<Long>): Pair<Map<Long, String>, Map<Long, String?>>` guarding `if (teacherIds.isEmpty()) return emptyMap<Long, String>() to emptyMap()`.
     - Update `fetchAllStudents(user)` and `fetchStudentDetails(id, user)` to resolve via `resolveTeacherIdentities(...)` and map via 3-arg `studentMapper.toDto(...)`.
3. **Refactor**: Run backend tests for `StudentMapperTest`, `StudentServiceTest`, and `StudentTeacherIdentityIntegrationTest`.

#### Task 1.3: `TeacherService` Hardening & Employee Number Forwarding
1. **Red** (`backend/src/test/kotlin/com/medicalsystem/backend/service/TeacherServiceTest.kt`):
   - Update `getTeacherDetails...` test stub from 2-arg `studentMapper.toDto(s1Model, mapOf(201L to "张老师"))` to 3-arg `studentMapper.toDto(s1Model, mapOf(201L to "张老师"), mapOf(201L to "EMP-201"))` and assert `detail.assignedStudents[0].assignedTeacherEmployeeNumber == "EMP-201"`.
   - Add test `assignStudents throws ConflictException when target user is soft-deleted or does not have TEACHER role`.
   - Add test `assignStudents allows reassigning away from disabled or deleted previous teacher to an ACTIVE teacher` (verifying `reassignedCount == 1` and `StudentAssignedToTeacherEvent` carries `previousTeacherId`).
   - Add test `unassignStudent succeeds when assigned teacher account is disabled or deleted` (verifying permissive unassign without requiring `ACTIVE` on the outgoing teacher, while preserving 409 conflict check on `student.assignedTeacher?.userId != teacherId`).
2. **Green** (`backend/src/main/kotlin/com/medicalsystem/backend/service/TeacherService.kt`):
   - In `getTeacherDetails(teacherId)`: build `teacherEmployeeNumberLookup = mapOf(teacherId to teacher?.employeeNumber)` and pass it to 3-arg `studentMapper.toDto(studentMapper.toModel(entity), teacherNameLookup, teacherEmployeeNumberLookup)`.
   - In `assignStudents(...)` / `loadTeacherAndUser(...)`: enforce `teacherUser.role == UserRole.TEACHER && teacherUser.deletedAt == null && teacherUser.status == AccountStatus.ACTIVE` (throwing `ConflictException` when violated). Keep `unassignStudent` permissive for disabled/deleted outgoing teachers, and keep `assignStudents` checking `ACTIVE` only on the target teacher.
   - In `getTeachers(...)`: exclude `user.role != UserRole.TEACHER` and exclude `user.deletedAt != null` when matching `ACTIVE` or default non-`DELETED` views.
3. **Refactor**: Run `./mvnw test` across the full backend suite to verify 100% pass.

---

### Phase 2: Frontend Types, API Helpers, & MSW Mock Parity

#### Task 2.1: TypeScript DTOs & Shared Query Invalidation Helper
1. **Red**: Update type/contract assertions in `frontend/src/mocks/handlers.test.ts` (see Task 2.2) and verify `npm --prefix frontend run lint` passes after interface updates.
2. **Green**:
   - **`frontend/src/types/index.ts`**: Add `assignedTeacherEmployeeNumber?: string | null;` on `Student`.
   - **`frontend/src/api/students.ts`**: Add `assignedTeacherEmployeeNumber?: string | null;` on `StudentDto`.
   - **`frontend/src/api/teachers.ts`**: Import `type { QueryClient } from '@tanstack/react-query'` and export `invalidateTeacherAssignmentQueries(queryClient: QueryClient)` invalidating `['/api/students']`, `['/api/teachers']`, `['/api/admin/users']`, and `['admin', 'users']`.
   - **`frontend/src/components/staff/TeacherCaseloadSection.tsx`** & **`frontend/src/components/staff/AssignStudentsBottomSheet.tsx`**: Replace inline `queryClient.invalidateQueries(...)` blocks with `invalidateTeacherAssignmentQueries(queryClient)`.
   - **Update Existing Test Mocks That Mock `../../api/teachers`**:
     - `frontend/src/components/staff/TeacherCaseloadSection.test.tsx`, `frontend/src/components/staff/AssignStudentsBottomSheet.test.tsx`, `frontend/src/components/staff/StaffDetailsView.test.tsx`.

#### Task 2.2: MSW Mock Data & Handler Sync + Handler Tests
1. **Red** (`frontend/src/mocks/handlers.test.ts`):
   - Add tests verifying `assignedTeacherEmployeeNumber` on `GET /api/students/1`, `GET /api/teachers/2`, `POST /api/teachers/12/students`, `DELETE /api/teachers/12/students/:id`, and `4xx` non-masking guard on `GET /api/students/:id`.
2. **Green**:
   - **`frontend/src/mocks/data/students.ts`**, **`frontend/src/mocks/data/teachers.ts`**, **`frontend/src/mocks/data/admin.ts`**, **`frontend/src/mocks/handlers.ts`**.
3. **Refactor**: Run `npm --prefix frontend run test -- --run src/mocks/handlers.test.ts` and staff tests.

---

### Phase 3: `AssignTeacherBottomSheet` (TDD Red -> Green -> Refactor)

1. **Red** (`frontend/src/components/students/AssignTeacherBottomSheet.test.tsx`)
2. **Green** (`frontend/src/components/students/AssignTeacherBottomSheet.tsx`)
3. **Refactor**: Run `AssignTeacherBottomSheet.test.tsx` and `tsc --noEmit`.

---

### Phase 4: `ActionFooter`, `StudentDetailsView`, Parent Page Keys, & Comprehensive Tests

#### Task 4.1: `ActionFooter` Wrapping
1. **Red** (`frontend/src/components/common/ActionFooter.test.tsx`)
2. **Green** (`frontend/src/components/common/ActionFooter.tsx`)
3. **Refactor**: Run `ActionFooter.test.tsx` and `ReferralActionFooter.test.tsx`.

#### Task 4.2: `StudentDetailsView` Card, Hydration Guard, Footer Actions, Unassign Dialog, & Parent Keys
1. **Red** (`frontend/src/components/students/StudentDetailsView.test.tsx`)
2. **Green**:
   - `frontend/src/components/students/StudentDetailsView.tsx`
   - `frontend/src/pages/HeadCouncillorPage.tsx`
   - `frontend/src/pages/AdminPage.tsx`
   - `frontend/src/pages/TeacherPage.tsx`
3. **Refactor**: Run full frontend unit tests, type check, and production build.

---

## Verification Commands

1. `(cd backend && ./mvnw test)`
2. `npm --prefix frontend run lint`
3. `npm --prefix frontend run test -- --run`
4. `npm --prefix frontend run build`
