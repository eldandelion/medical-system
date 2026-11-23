# Implementation Plan: Student Profile Support Staff Contacts

**Feature**: Display two read-only support-staff contact lines on student profiles in both the **Desktop Web App** (`ProfileDetailsView`) and **Mobile Intake App** (`ProfilePage`), backed by a shared backend resolution service (`StudentStaffContactResolver`) and synchronized MSW mocks.

---

## 1. Explicit Writable Files List

During Phase 4 implementation, only the following files may be created or modified:

### Backend Production (8 files)
- `backend/src/main/kotlin/com/medicalsystem/backend/dto/StaffContactDto.kt` *(CREATE)*
- `backend/src/main/kotlin/com/medicalsystem/backend/dto/ScaleDtos.kt` *(MODIFY)*
- `backend/src/main/kotlin/com/medicalsystem/backend/dto/UserProfileDto.kt` *(MODIFY)*
- `backend/src/main/kotlin/com/medicalsystem/backend/repository/UserJpaRepository.kt` *(MODIFY)*
- `backend/src/main/kotlin/com/medicalsystem/backend/repository/StudentJpaRepository.kt` *(MODIFY)*
- `backend/src/main/kotlin/com/medicalsystem/backend/service/StudentStaffContactResolver.kt` *(CREATE)*
- `backend/src/main/kotlin/com/medicalsystem/backend/service/UserProfileService.kt` *(MODIFY)*
- `backend/src/main/kotlin/com/medicalsystem/backend/controller/StudentProfileController.kt` *(MODIFY)*

### Backend Tests (5 files)
- `backend/src/test/kotlin/com/medicalsystem/backend/service/StudentStaffContactResolverTest.kt` *(CREATE)*
- `backend/src/test/kotlin/com/medicalsystem/backend/service/UserProfileServiceTest.kt` *(MODIFY)*
- `backend/src/test/kotlin/com/medicalsystem/backend/controller/StudentProfileAuthorizationTest.kt` *(MODIFY)*
- `backend/src/test/kotlin/com/medicalsystem/backend/integration/UserProfileIntegrationTest.kt` *(MODIFY)*
- `backend/src/test/kotlin/com/medicalsystem/backend/integration/StudentProfileControllerIntegrationTest.kt` *(CREATE)*

### Desktop Frontend Production (4 files)
- `frontend/src/types/index.ts` *(MODIFY)*
- `frontend/src/utils/staffContact.ts` *(CREATE)*
- `frontend/src/components/profile/ProfileListItem.tsx` *(MODIFY)*
- `frontend/src/components/profile/ProfileDetailsView.tsx` *(MODIFY)*

### Desktop Frontend Mocks & Tests (5 files)
- `frontend/src/mocks/handlers.ts` *(MODIFY)*
- `frontend/src/utils/staffContact.test.ts` *(CREATE)*
- `frontend/src/components/profile/ProfileListItem.test.tsx` *(CREATE)*
- `frontend/src/components/profile/ProfileDetailsView.test.tsx` *(MODIFY)*
- `frontend/src/mocks/handlers.test.ts` *(MODIFY)*

### Mobile Intake Production (3 files)
- `mobile/src/api/intakeApi.ts` *(MODIFY)*
- `mobile/src/utils/staffContact.ts` *(CREATE)*
- `mobile/src/pages/ProfilePage.tsx` *(MODIFY)*

### Mobile Intake Tests (2 files)
- `mobile/src/utils/staffContact.test.ts` *(CREATE)*
- `mobile/src/pages/ProfilePage.test.tsx` *(MODIFY)*

---

## 2. Task Breakdown (TDD Order: Failing Tests First -> Implement -> Verify)

### Phase 1: Backend — Shared DTOs, Repository Queries & `StudentStaffContactResolver`

#### Task B1: Shared `StaffContactDto` & API Response Contracts
1. Create `backend/src/main/kotlin/com/medicalsystem/backend/dto/StaffContactDto.kt` (`name: String`, `phone: String? = null`, `email: String? = null`).
2. Add `val headCounsellor: StaffContactDto? = null` and `val assignedTeacher: StaffContactDto? = null` to `StudentProfileResponseDto` (`ScaleDtos.kt`) and `StudentProfileDetailsDto` (`UserProfileDto.kt`).
3. Leave `UpdateUserProfileRequest` unchanged.

#### Task B2: Repository Query & `@EntityGraph` Expansion
1. Add `fun findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(role: UserRole, status: AccountStatus): List<UserEntity>` to `UserJpaRepository.kt`.
2. Expand `@EntityGraph` on `StudentJpaRepository.findWithMajorById(id: Long)` to `["major", "major.college", "demographics.ethnicity", "demographics.school", "assignedTeacher"]`.

#### Task B3: `StudentStaffContactResolver` (Unit TDD)
1. Write failing unit tests in `StudentStaffContactResolverTest.kt`:
   - School-matched `HEAD_COUNSELLOR` selection (lowest `id ASC` within matched school).
   - Fallback when `demographics == null` / `school == null` or school has no active head counsellor (lowest `id ASC` globally).
   - Empty list when no active head counsellor exists (`null`).
   - Assigned teacher active (`StaffContactDto`) vs unassigned / missing / `DISABLED` / `PENDING_APPROVAL` / `DELETED` / `deletedAt != null` / wrong role (`null`).
   - Whitespace trimming and blank `phone` / `email` / `name` normalization.
2. Implement `StudentStaffContactResolver.kt` (`@Service`, `@Transactional(readOnly = true)`).
3. Run `StudentStaffContactResolverTest`.

#### Task B4: Wire `UserProfileService` & `StudentProfileController` + Update Existing Unit Tests
1. Update `UserProfileServiceTest.kt` and `StudentProfileAuthorizationTest.kt` with failing assertions and updated constructor/mock wiring (`findWithMajorById` + `StudentStaffContactResolver`).
2. Wire `StudentStaffContactResolver` into `UserProfileService.getProfile` (switching `findById` -> `findWithMajorById`) and `StudentProfileController.getMyProfile`.
3. Run `UserProfileServiceTest` and `StudentProfileAuthorizationTest`.

#### Task B5: Backend `@SpringBootTest` Integration Tests (H2 + `open-in-view=false`)
1. Add school-match, fallback, `ACTIVE`/`deletedAt` guard, blank phone normalization, and `updateProfile` preservation integration tests in `UserProfileIntegrationTest.kt`.
2. Create `StudentProfileControllerIntegrationTest.kt` (`@SpringBootTest(properties = ["spring.jpa.open-in-view=false"])`) testing `GET /api/students/me/profile`, `GET /api/user/profile`, and `PUT /api/user/profile` for student and teacher accounts.
3. Run full `./mvnw test`.

---

### Phase 2: Desktop Frontend — Contracts, Helper, Read-Only `ProfileListItem`, `ProfileDetailsView`, and MSW Parity

#### Task F1: TypeScript DTOs & `formatStaffContact` Helper (Unit TDD)
1. Write failing tests in `frontend/src/utils/staffContact.test.ts` covering `UNASSIGNED_STAFF_LABEL`, `null`/`undefined`/blank name, `name · phone`, `name · email`, blank phone fallback, and name-only fallback.
2. Add `StaffContactDto` and fields on `StudentProfileDetailsDto` in `frontend/src/types/index.ts`; create `frontend/src/utils/staffContact.ts`.
3. Run `staffContact.test.ts`.

#### Task F2: Read-Only `ProfileListItem` Behavior (Component TDD)
1. Write failing tests in `frontend/src/components/profile/ProfileListItem.test.tsx` asserting `cursor-pointer`/hover classes apply only when `onClick` is provided.
2. Update `frontend/src/components/profile/ProfileListItem.tsx` to apply interactive hover/cursor classes conditionally.
3. Run `ProfileListItem.test.tsx`.

#### Task F3: `ProfileDetailsView` Mentor Rows & `isStudentProfile` Gating (Component TDD)
1. Write failing tests in `frontend/src/components/profile/ProfileDetailsView.test.tsx` covering populated phone/email, unassigned `暂未分配`, name-only fallback, DOM order after `年级 / 届别` and before `电子邮箱`, read-only non-clickable rows, and omission for non-student roles.
2. Update `frontend/src/components/profile/ProfileDetailsView.tsx`.
3. Run `ProfileDetailsView.test.tsx`.

#### Task F4: MSW Mock Parity (`handlers.ts` & `handlers.test.ts`)
1. Write failing assertions in `frontend/src/mocks/handlers.test.ts` for `GET /api/user/profile` (`mock_student_token` vs non-student) and `PUT /api/user/profile` preservation.
2. Update `mockProfilesDb.student.studentProfile` in `frontend/src/mocks/handlers.ts` to include `headCounsellor` (`王主任`) and `assignedTeacher` (`艾米丽·沃森`) matching `mockAdminUsersDb`.
3. Run `npm run lint`, `npx vitest run`, and `npm run build`.

---

### Phase 3: Mobile Intake — Contracts, Helper, and `ProfilePage` Integration

#### Task M1: Mobile TypeScript Contracts & `formatStaffContact` Helper (Unit TDD)
1. Write failing tests in `mobile/src/utils/staffContact.test.ts`.
2. Add `StaffContactDto` and fields on `StudentProfileDto` in `mobile/src/api/intakeApi.ts`; create `mobile/src/utils/staffContact.ts`.
3. Run `mobile/src/utils/staffContact.test.ts`.

#### Task M2: Mobile `ProfilePage` Rendering & Role Gating (Component TDD)
1. Write failing tests in `mobile/src/pages/ProfilePage.test.tsx` covering populated `phone` / `email`, unassigned `暂未分配` with unsubmitted demographics, name-only fallback, row placement above `医疗与数据安全须知`, read-only structure, and omission when `role` is `TEACHER` / `HEAD_COUNSELLOR`.
2. Update `mobile/src/pages/ProfilePage.tsx` (`isStudentProfile = !role || role === 'STUDENT'`).
3. Run `npm run lint`, `npm run test`, and `npm run build` in `/mobile`.

---

## 3. Verification Commands (Verify Gate)

- **Backend**: `cd /Volumes/Files/Programming/medical-system/backend && ./mvnw test`
- **Frontend**: `cd /Volumes/Files/Programming/medical-system/frontend && npm run lint && npm run test && npm run build`
- **Mobile**: `cd /Volumes/Files/Programming/medical-system/mobile && npm run lint && npm run test && npm run build`
