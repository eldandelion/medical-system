# Architecture & Domain Design: Student Profile Support Staff Contacts

**Feature**: Display two read-only support-staff contact lines on student profiles in both the **Mobile Intake App** and **Desktop Web App**:
1. **`主任辅导员`** (Head Counselor) — active `HEAD_COUNSELLOR` (matched by student's school if set, otherwise first active `HEAD_COUNSELLOR` deterministically ordered by `id ASC`; `"暂未分配"` if none)
2. **`负责教师`** (Assigned Teacher) — student's `assignedTeacher` (if `ACTIVE` and not soft-deleted; `"暂未分配"` when unassigned or inactive)

Each contact renders `"姓名 · phone"` when a non-blank phone exists, `"姓名 · email"` when phone is missing/blank and email exists, `"姓名"` if both are absent, or `"暂未分配"` when `null`.

---

## 1. Domain Model & Bounded Context Boundaries

1. **Identity Context (`UserEntity` / `users`)**:
   - `UserEntity` (`model` / `entity`) is the single source of truth for `name`, `phone`, `email`, `role`, `status: AccountStatus`, and `deletedAt: Instant?`.
   - `TeacherEntity` (`teachers`, PK `user_id`) and `HeadCounsellorEntity` (`head_counsellors`, PK `user_id`) do not hold personal contact fields or JPA `@OneToOne` links to `UserEntity`. Preserve this shared-PK boundary.
2. **Academic & Staff Context (`StudentEntity`, `HeadCounsellorEntity`, `SchoolEntity`, `CollegeEntity`)**:
   - `CollegeEntity` (`college_entity`) has **no relationship** to `SchoolEntity` (`schools`). `StudentEntity.major -> MajorEntity -> CollegeEntity` must **never** be matched against `HeadCounsellorEntity.schoolId`.
   - `StudentDemographicsEntity.school` (`schools`, nullable `LAZY`) is the **only** student-to-school association. Newly self-registered (`AuthService.registerStudent`) and many imported students have `demographics == null` or `demographics.school == null`.
3. **Profile Read Projection Context (`UserProfileService` & `StudentProfileController`)**:
   - Both `/api/user/profile` (Desktop) and `/api/students/me/profile` (Mobile) are read-only projections over identical underlying state and must share a single backend resolution component (`StudentStaffContactResolver`) to avoid split-brain logic.
   - Strict language-agnostic DTO rule (`GEMINI.md`): Backend returns structured nullable objects (`StaffContactDto(name, phone, email)`), never formatted UI strings or `"暂未分配"`.

---

## 2. Backend Design & API Contracts

### 2.1 Shared Contact DTO
Add `StaffContactDto` (e.g., `backend/src/main/kotlin/com/medicalsystem/backend/dto/StaffContactDto.kt`):
```kotlin
data class StaffContactDto(
    val name: String,
    val phone: String? = null,
    val email: String? = null
)
```

### 2.2 API Response Changes
1. **Mobile Profile (`GET /api/students/me/profile`)** — [`ScaleDtos.kt`](file:///Volumes/Files/Programming/medical-system/backend/src/main/kotlin/com/medicalsystem/backend/dto/ScaleDtos.kt) (`StudentProfileResponseDto`):
   - Add top-level nullable fields:
     - `val headCounsellor: StaffContactDto? = null`
     - `val assignedTeacher: StaffContactDto? = null`
   - Top-level placement ensures support staff info renders even when `isDemographicsSubmitted == false`.
2. **Desktop Profile (`GET /api/user/profile`, `PUT /api/user/profile`)** — [`UserProfileDto.kt`](file:///Volumes/Files/Programming/medical-system/backend/src/main/kotlin/com/medicalsystem/backend/dto/UserProfileDto.kt) (`StudentProfileDetailsDto`):
   - Add nullable fields:
     - `val headCounsellor: StaffContactDto? = null`
     - `val assignedTeacher: StaffContactDto? = null`
   - `UpdateUserProfileRequest` remains unchanged (read-only invariant); `UserProfileService.updateProfile` returns `getProfile(user)` so updated profiles retain both contacts.

### 2.3 Shared Resolution Service (`StudentStaffContactResolver`)
Create `backend/src/main/kotlin/com/medicalsystem/backend/service/StudentStaffContactResolver.kt` (`@Service`, `@Transactional(readOnly = true)`):

```kotlin
data class ResolvedStaffContacts(
    val headCounsellor: StaffContactDto?,
    val assignedTeacher: StaffContactDto?
)
```

- **Repository Additions**:
  - `UserJpaRepository`: `fun findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(role: UserRole, status: AccountStatus): List<UserEntity>`
  - `StudentJpaRepository`: expand `@EntityGraph` on `findWithMajorById(id: Long)` to include `["major", "major.college", "demographics.ethnicity", "demographics.school", "assignedTeacher"]` so `UserProfileService` and `StudentProfileController` avoid `LazyInitializationException` under `spring.jpa.open-in-view=false` and avoid N+1 queries.
- **Resolution Algorithm**:
  1. **`headCounsellor`**:
     - Fetch `activeHeads = userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(UserRole.HEAD_COUNSELLOR, AccountStatus.ACTIVE)`.
     - If empty → `null`.
     - If `student.demographics?.school?.id` (`studentSchoolId`) is non-null:
       - Batch-fetch `headCounsellorJpaRepository.findAllById(activeHeads.map { it.id })`.
       - Find `matchedUserIds = hcRows.filter { it.schoolId == studentSchoolId }.map { it.userId }.toSet()`.
       - Choose `activeHeads.firstOrNull { it.id in matchedUserIds } ?: activeHeads.first()`.
     - Otherwise choose `activeHeads.first()`.
  2. **`assignedTeacher`**:
     - Read `val teacherId = student.assignedTeacher?.userId ?: return null`.
     - Fetch `teacherUser = userJpaRepository.findById(teacherId).orElse(null) ?: return null`.
     - Guard: if `teacherUser.status != AccountStatus.ACTIVE || teacherUser.deletedAt != null || teacherUser.role != UserRole.TEACHER`, return `null` (prevents leaking disabled/pending/soft-deleted staff).
  3. **Normalization**:
     - Trim `name`; if blank, return `null`.
     - Trim `phone` and `email`; convert empty/whitespace-only strings to `null`.
- **Call Sites**:
  - Inject `StudentStaffContactResolver` into `UserProfileService` (and switch `UserProfileService.getProfile` from `studentJpaRepository.findById` to `findWithMajorById`).
  - Inject `StudentStaffContactResolver` into `StudentProfileController` for `getMyProfile` (updating `StudentProfileAuthorizationTest` constructor args accordingly, while keeping edits local to `getMyProfile`).

---

## 3. Frontend & Mobile Design

### 3.1 TypeScript Contracts & Formatting Helpers
Because `frontend/` and `mobile/` are separate Vite/TS builds, each app gets an identical strict-typed helper and DTO contract:
- **Desktop**:
  - `frontend/src/types/index.ts`: add `StaffContactDto` interface (`{ name: string; phone?: string | null; email?: string | null }`) and optional `headCounsellor?: StaffContactDto | null`, `assignedTeacher?: StaffContactDto | null` on `StudentProfileDetailsDto`.
  - `frontend/src/utils/staffContact.ts`: export `UNASSIGNED_STAFF_LABEL = '暂未分配'` and `formatStaffContact(contact?: StaffContactValue | null): string`.
- **Mobile**:
  - `mobile/src/api/intakeApi.ts`: add `StaffContactDto` and optional `headCounsellor?: StaffContactDto | null`, `assignedTeacher?: StaffContactDto | null` on `StudentProfileDto`.
  - `mobile/src/utils/staffContact.ts`: export `UNASSIGNED_STAFF_LABEL = '暂未分配'` and `formatStaffContact(contact?: StaffContactValue | null): string`.

**Formatting Logic (`formatStaffContact`)**:
1. If `!contact` or `!contact.name?.trim()` → `'暂未分配'`
2. Else if `contact.phone?.trim()` → `` `${name} · ${phone}` ``
3. Else if `contact.email?.trim()` → `` `${name} · ${email}` ``
4. Else → `name`

### 3.2 UI Placement & Read-Only Semantics
1. **Desktop ([`ProfileDetailsView.tsx`](file:///Volumes/Files/Programming/medical-system/frontend/src/components/profile/ProfileDetailsView.tsx) & [`ProfileListItem.tsx`](file:///Volumes/Files/Programming/medical-system/frontend/src/components/profile/ProfileListItem.tsx))**:
   - Make `onClick` optional on the row type in `ProfileDetailsView.tsx`; update `ProfileListItem.tsx` so `cursor-pointer` and hover surface styling only apply when `onClick` is provided.
   - Gate the two mentor rows strictly to student profiles:
     `const isStudentProfile = userProfile ? userProfile.role === 'STUDENT' || Boolean(userProfile.studentProfile) : sessionRole === 'student';`
   - When `isStudentProfile` is true, insert immediately after `年级 / 届别` (`academic`) and before `电子邮箱` (`email`):
     - `{ id: 'headCounsellor', icon: 'supervisor_account', title: '主任辅导员', value: formatStaffContact(userProfile?.studentProfile?.headCounsellor) }`
     - `{ id: 'assignedTeacher', icon: 'assignment_ind', title: '负责教师', value: formatStaffContact(userProfile?.studentProfile?.assignedTeacher) }`
   - Pass `userProfile?.studentProfile?.headCounsellor` / `assignedTeacher` directly (no hardcoded default fallback names), and provide no edit sub-view.
2. **Mobile ([`ProfilePage.tsx`](file:///Volumes/Files/Programming/medical-system/mobile/src/pages/ProfilePage.tsx))**:
   - Gate on `const isStudentProfile = !role || role === 'STUDENT';` (from `useAuth()`).
   - Append two read-only rows at the end of `infoRows` (after `住址`, directly above `医疗与数据安全须知`):
     - `{ id: 'headCounsellor', icon: 'supervisor_account', title: '主任辅导员', value: formatStaffContact(profile?.headCounsellor) }`
     - `{ id: 'assignedTeacher', icon: 'assignment_ind', title: '负责教师', value: formatStaffContact(profile?.assignedTeacher) }`

### 3.3 MSW Mock Parity (`frontend/src/mocks/`)
- Update `mockProfilesDb.student.studentProfile` in `frontend/src/mocks/handlers.ts` (or `frontend/src/mocks/data/profiles.ts` imported by `handlers.ts` / `db.ts`) to match `mockAdminUsersDb` & `mockStudentsDb`:
  - `headCounsellor: { name: '王主任', phone: '13800138003', email: 'wang_head@univ.edu.cn' }`
  - `assignedTeacher: { name: '艾米丽·沃森', phone: '13800138002', email: 'emily@univ.edu.cn' }`
- Non-student mock profiles keep `studentProfile: null`.

---

## 4. Verification Strategy
- **Backend**: Unit tests (`StudentStaffContactResolverTest`, updated `UserProfileServiceTest`, `StudentProfileAuthorizationTest`) + `@SpringBootTest` integration tests (`UserProfileIntegrationTest`, `StudentProfileControllerIntegrationTest` or equivalent) verifying school match, global fallback, `ACTIVE` & `deletedAt == null` guards, deterministic `id ASC` ordering, blank phone normalization, `open-in-view=false` lazy loading, and `PUT /api/user/profile` preservation.
- **Desktop Frontend**: `staffContact.test.ts`, `ProfileDetailsView.test.tsx` (populated phone/email, unassigned `暂未分配`, read-only/no-click behavior, non-student omission), and `handlers.test.ts` MSW contract check.
- **Mobile Intake**: `staffContact.test.ts` and `ProfilePage.test.tsx` (populated phone/email, unassigned `暂未分配`, read-only rendering).
