# End-to-End Guide: Viewing a Referral in Mobile Intake as a Student

This document describes the complete sequence of actions required for a student to see a medical referral in the mobile intake application, starting from student self-registration through administrator teacher assignment, teacher referral submission, and viewing the result back on mobile.

---

## Key Rules & Preconditions (At a Glance)

1. **Teacher Visibility Restriction**: A teacher (`TEACHER`) can only view students and create referrals for students explicitly assigned to them (`assignedTeacher`). Newly registered students start unassigned (`assignedTeacher = null`).
2. **Who Can Assign Students to Teachers**: Only **System Admin (`SYSTEM_ADMIN`)** and **Head Counsellor (`HEAD_COUNSELLOR`)** can assign students to teachers (`POST /api/teachers/{teacherId}/students`). `TRIAL_ADMIN` does not have permission (`403 Forbidden`).
3. **Draft vs. Submitted Visibility**: Students can view referrals in all statuses **except** `DRAFT` and `RECALLED`. When a teacher clicks **提交** (`actionType: "submit"`), the referral immediately enters `AWAITING_APPROVAL` (`待审批`) and becomes visible to the student in mobile intake right away.
4. **No Assessment Precondition**: Neither the student nor the teacher needs to complete or assign a psychological assessment questionnaire before creating or viewing a referral.

```text
[1. Student (Mobile)]        [2. Admin / Head Counsellor (Web)]        [3. Teacher (Web)]          [4. Student (Mobile)]
Register account        ──▶  Assign student to an ACTIVE         ──▶   Create & SUBMIT        ──▶  Open "就医转诊" tab
(POST /api/auth/             teacher                                   referral                    (GET /api/referrals)
 student-register)           (POST /api/teachers/{id}/students)        (POST /api/referrals)       Status: 待审批
```

---

## Step 1: Register a Student Account in Mobile Intake

Source: [`mobile/src/pages/AuthPage.tsx`](../mobile/src/pages/AuthPage.tsx), [`mobile/src/StudentApp.tsx`](../mobile/src/StudentApp.tsx)

1. Open the mobile intake application. When unauthenticated, the app displays the **`登录`** screen (`AuthPage`).
2. Tap **`创建账号`** (bottom-left action) to launch the 3-step registration wizard:
   - **Step 1 — Basic Information (`创建账号` / `输入您的基本信息以建立新生档案`)**:
     - **`真实姓名`**: Student's full name.
     - **`学号`**: Valid school-assigned student ID (e.g., 10-digit undergraduate ID, 9-digit postgraduate ID, `L` + 9 digits, or 7-digit/`S`+7-digit legacy ID).
     - **`手机号码`**: 11-digit Chinese mobile number (`1[3-9]xxxxxxxxx`).
     - Tap **`下一步`** → calls `POST /api/auth/send-code` (`purpose: "REGISTRATION"`) and advances to Step 2. *(In development builds returning `devCode`, the 6-digit verification code is shown in a snackbar notice.)*
   - **Step 2 — Phone Verification (`验证手机号码`)**:
     - Enter the **`6 位短信验证码`** (or tap **`重新获取`** after the 60s countdown).
     - Tap **`下一步`** → calls `POST /api/auth/verify-code` and advances to Step 3.
   - **Step 3 — Password Setup (`创建安全密码`)**:
     - **`登录密码`**: At least 6 characters (max 64).
     - **`确认密码`**: Must match `登录密码`.
     - Tap **`完成`** → calls `POST /api/auth/student-register`.
3. **Result**:
   - The backend creates an active `STUDENT` user (`AccountStatus.ACTIVE`) with `assignedTeacher = null`, stores the JWT in `localStorage` (`mobile_intake_token`), and navigates directly into the student shell on the default **`问卷测评`** tab.
   - Note the student's **name** and **student number (`学号`)** for the next step.

---

## Step 2: Assign the Student to a Teacher (Web Portal)

Source: [`frontend/src/pages/AdminPage.tsx`](../frontend/src/pages/AdminPage.tsx), [`frontend/src/pages/HeadCouncillorPage.tsx`](../frontend/src/pages/HeadCouncillorPage.tsx), [`frontend/src/components/staff/AssignStudentsBottomSheet.tsx`](../frontend/src/components/staff/AssignStudentsBottomSheet.tsx), [`backend/src/main/kotlin/com/medicalsystem/backend/controller/TeacherController.kt`](../backend/src/main/kotlin/com/medicalsystem/backend/controller/TeacherController.kt)

> **Important**: In the web UI, teacher-student assignment is launched from the **Teacher**'s detail panel (not from the student's detail panel), and the target teacher account must have status **`ACTIVE`** (`已启用`).

### 2.1 Log In as System Admin or Head Counsellor
1. Open the web portal.
2. Sign in using either:
   - **Real credentials**: Click the top-right profile avatar → **`添加其他账号`** (or **`退出账号`** → **`退出`**) → enter an email or employee number (`电子邮件或学工号`) and password (or **`使用短信验证码登录`**) for a `SYSTEM_ADMIN` or `HEAD_COUNSELLOR` account.
   - **Dev/Mock role switcher** *(when using role-switch headers)*: Click the role switcher pill in the top header (`切换角色`) and select **`系统管理员`** (`SYSTEM_ADMIN`) or **`主任咨询师`** (`HEAD_COUNSELLOR`).

### 2.2 Open the Target Teacher and Assign the Student
Choose either path depending on your logged-in role:

- **Path A — As System Admin (`SYSTEM_ADMIN`)**:
  1. In the left sidebar, open **`用户治理`** (`用户与账号治理`).
  2. Filter by chip **`教研教师`** (or use **`搜索姓名、工号/学号、院系...`**) and click an **`ACTIVE`** (`已启用`) teacher row.
  3. In the right-hand **`UserDetailsView`** panel, scroll to the **`负责学生 ({count})`** section and click **`分配学生`**.

- **Path B — As Head Counsellor (`HEAD_COUNSELLOR`)**:
  1. In the left sidebar, open **`人员管理`** (`教师与导师名录`).
  2. Locate and click an **`已启用`** teacher row (using the **`状态`** filter or **`搜索教师姓名、工号或学院...`**).
  3. In the **`教师详情`** panel, click **`分配学生`** in the bottom action bar (or switch to the **`负责学生`** tab).

### 2.3 Select and Confirm the Student
1. In the **`分配学生`** sheet (`AssignStudentsBottomSheet`), the **`仅看未分配`** filter chip is active by default — newly registered students appear here automatically.
2. Use **`搜索学生`** (`输入学生姓名、学号或专业`) if needed to locate the newly registered student, then check their row.
3. Click **`确认分配 (1)`** (if moving a student already assigned to another teacher, confirm the **`重新分配确认`** dialog by clicking **`确认重新分配`**).
4. **Result**: Calls `POST /api/teachers/{teacherId}/students` with `{ studentIds: [...] }` and attaches the student to that teacher's caseload.

---

## Step 3: Create and Submit a Referral as That Teacher (Web Portal)

Source: [`frontend/src/pages/TeacherPage.tsx`](../frontend/src/pages/TeacherPage.tsx), [`frontend/src/components/students/StudentDetailsView.tsx`](../frontend/src/components/students/StudentDetailsView.tsx), [`frontend/src/components/records/ReferralCreationForm.tsx`](../frontend/src/components/records/ReferralCreationForm.tsx), [`backend/src/main/kotlin/com/medicalsystem/backend/service/ReferralService.kt`](../backend/src/main/kotlin/com/medicalsystem/backend/service/ReferralService.kt)

1. **Switch to the Teacher Account**:
   - Log in as the **same teacher** selected in Step 2 (via the top-right profile menu → **`添加其他账号`** / **`退出账号`**, or via the dev header switcher **`教师`**).
2. **Open Referral Creation**:
   - Click the **`发起转诊`** compose button in the left sidebar, **or**
   - Go to **`学生管理`** in the left sidebar → click the newly assigned student row → click **`发起转诊`** in the **`学生详情`** footer.
3. **Fill Out `ReferralCreationForm`**:
   - **`转诊学生选择`** → **`选择学生`** *(required)*: Select the assigned student from the dropdown (`GET /api/students` is scoped to this teacher's caseload).
   - **`临床背景`**:
     - **`标题`** *(required)*: Referral title.
     - **`转诊原因`** *(required, max 500 characters)*: Detailed referral reason / clinical background.
   - **`分诊评估分类`**:
     - **`风险等级`** *(required, defaults to `低风险`)*: Choose **`低风险`** (`LOW`), **`中风险`** (`MEDIUM`), or **`高风险`** (`HIGH`).
     - **`临床就诊状态`** *(optional multi-select chips)*: `初诊` (`FIRST_VISIT`), `正在服药` (`MEDICATED`), `既往心理治疗` (`PRIOR_THERAPY`).
     - **`严重风险因素`** *(optional multi-select chips)*: `自杀意念` (`SUICIDAL_IDEATION`), `自杀企图` (`SUICIDE_ATTEMPT`), `自残行为` (`SELF_HARM`).
   - **`附件列表`** *(optional)*: Click **`上传附件`** if attaching supporting documents.
4. **Submit (Do Not Save as Draft)**:
   - Click **`提交`** (primary button).
   - *Warning*: Clicking **`保存草稿`** saves the referral in `DRAFT` (`草案`) status, which is **hidden** from students.
5. **Result**:
   - `POST /api/referrals` runs with `actionType: "submit"`, creates the referral in `AWAITING_APPROVAL` (`待审批`) status, completes the `INITIATION` (`发起转诊`) step, activates the `REVIEW` (`转诊审核`) step, and triggers a student notification (`REFERRAL_SUBMITTED_STUDENT`).

---

## Step 4: Return to Mobile Intake as the Student to View the Referral

Source: [`mobile/src/StudentApp.tsx`](../mobile/src/StudentApp.tsx), [`mobile/src/pages/ReferralsPage.tsx`](../mobile/src/pages/ReferralsPage.tsx), [`mobile/src/contexts/ReferralContext.tsx`](../mobile/src/contexts/ReferralContext.tsx), [`mobile/src/components/referrals/ReferralDetailsFullScreen.tsx`](../mobile/src/components/referrals/ReferralDetailsFullScreen.tsx)

1. **Authenticate as the Student in Mobile Intake**:
   - If you signed out or switched devices, open mobile intake and log back in on **`登录`** using either:
     - **`学号密码`**: enter the student's **`学号`** and **`登录密码`** → **`下一步`**, or
     - **`手机验证码`**: enter **`手机号码`**, tap **`获取验证码`**, enter the **`6 位验证码`** → **`下一步`**.
   - If the mobile browser session was left open continuously during Steps 2–3, **reload the page** so `ReferralProvider` re-fetches `GET /api/referrals`.
2. **Navigate to the Referrals Tab**:
   - In the bottom `<md-navigation-bar>`, tap **`就医转诊`** (middle tab for student accounts).
   - The top bar displays **`还有 1 项转诊进行中`** (when active referrals exist), and the list defaults to the **`全部`** filter (alongside **`进行中`** and **`已结案`**).
3. **Inspect the Referral Card & Details**:
   - Each card displays the teacher's name, timestamp, referral title/description, type badge (`初次转诊`), risk badge (`高风险` / `中风险` / `低风险`), and status pill (initially **`待审批`**).
   - Tap the referral card (opens **`转诊概览`**) or tap the status pill (jumps directly to **`转诊进度`** or **`诊疗反馈`** depending on status) to open **`转诊详情`** (`ReferralDetailsFullScreen`):
     - **`转诊概览`**: Shows `分诊基本信息` (`是否初诊`, `是否服药`, `心理治疗`), risk grid (`自杀意念`, `自杀企图`, `自残行为`), `转诊发起人`, `转诊详细说明`, and `转诊附件`.
     - **`转诊进度`**: Shows `流程记录` timeline (`发起转诊` completed, `转诊审核` active, remaining steps pending).
     - **`诊疗反馈`**: Displays **`暂无反馈数据`** until the assigned doctor submits evaluation feedback.

---

## Optional Downstream Stages (Progressive Details on Mobile)

Once the referral is visible to the student at `AWAITING_APPROVAL`, subsequent hospital workflow actions progressively unlock additional cards on the mobile **`转诊详情`** screen:

| Workflow Action & Actor | New Status | Mobile Status Label | What Becomes Visible on Mobile |
| :--- | :--- | :--- | :--- |
| **Head Counsellor** (or System Admin) approves and selects hospital (`POST /api/referrals/{id}/approve`) | `AWAITING_TRIAGE` | **`待分配`** | **`转诊去向`** card appears in **`转诊进度`** showing **`接收医院`** (other destination fields show `暂无数据`). |
| **Trial Admin** (or System Admin) assigns department/doctor (`POST /api/referrals/{id}/assign-doctor`) | `WAITING_FOR_SCHEDULING` | **`待排诊`** | **`接收科室`**, **`接诊医生`**, **`分诊管理员`**, and **`转诊日期`** populate inside **`转诊去向`**. |
| **Doctor** schedules appointment (`POST /api/referrals/{id}/schedule`) | `WAITING_FOR_APPOINTMENT` | **`待就诊`** | **`就诊预约`** card (`已预约` / **`预约时间`**) appears below **`转诊去向`** in **`转诊进度`**. |
| **Doctor** submits clinical feedback | `AWAITING_FEEDBACK_APPROVAL` | **`待随访`** | **`诊疗反馈`** tab populates with **`医院诊断结果`**, **`随访计划`**, and feedback **`附件`**. |
| **Head Counsellor** acknowledges feedback (`POST /api/referrals/{id}/acknowledge-feedback`) | `CLOSED` | **`已结案`** | Referral moves from **`进行中`** filter to **`已结案`** filter. |

---

## Common Troubleshooting

- **Student does not appear in Teacher's `选择学生` dropdown**:
  - Verify Step 2 assigned the student to **that exact teacher** (teachers only see `assignedTeacherId === teacher.id`).
- **`分配学生` button is disabled or returns an error**:
  - Confirm you are logged in as **`SYSTEM_ADMIN`** or **`HEAD_COUNSELLOR`** (not `TRIAL_ADMIN`), and verify the target teacher's account status is **`ACTIVE`** (`已启用`).
- **Referral was created, but student sees `暂无转诊记录` on mobile**:
  - Check whether the teacher clicked **`保存草稿`** instead of **`提交`** (`DRAFT` and `RECALLED` referrals are hidden from students).
  - If the mobile browser tab stayed open across Steps 2–3, refresh the browser page to trigger a fresh `GET /api/referrals` call.
