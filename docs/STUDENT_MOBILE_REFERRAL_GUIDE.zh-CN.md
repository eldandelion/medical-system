# 端到端操作指南：学生在移动端查看转诊记录

本文档说明学生在移动端普查应用（Mobile Intake）中查看就医转诊记录所需的完整操作流程，包括：学生自助注册账号、管理员将新生分配给负责教师、教师创建并提交转诊，以及返回学生账号在移动端查看结果。

---

## 核心规则与前置条件一览

1. **教师可见性限制**：教师（`TEACHER`）只能查看自己名下的负责学生（`assignedTeacher`），也只能为这些学生发起转诊。新生自助注册后默认处于未分配状态（`assignedTeacher = null`）。
2. **谁可以分配学生给教师**：仅**系统管理员（`SYSTEM_ADMIN`）**和**主任辅导员（`HEAD_COUNSELLOR`）**可以管理教师与学生的分配关系（`POST /api/teachers/{teacherId}/students`）。初试管理员（`TRIAL_ADMIN`）无此权限（调用会返回 `403 Forbidden`）。
3. **草稿与正式提交的可见性差异**：学生可以看到除 `DRAFT`（草案）和 `RECALLED`（已撤回）之外的所有状态转诊。只要教师点击**提交**（`actionType: "submit"`），转诊状态会立即变为 `AWAITING_APPROVAL`（**`待审批`**），学生端即可马上看到。
4. **无需先完成心理测评**：创建或查看转诊前，不要求学生先完成入学心理测评问卷，也不要求教师先指派测评量表。

```text
[1. 学生（移动端）]          [2. 管理员 / 主任辅导员（Web 端）]       [3. 教师（Web 端）]          [4. 学生（移动端）]
注册学生账号            ──▶  将学生分配给已启用的教师              ──▶  创建并「提交」转诊       ──▶  打开「就医转诊」标签页
(POST /api/auth/             (POST /api/teachers/{id}/students)       (POST /api/referrals)         (GET /api/referrals)
 student-register)                                                                                  状态显示：待审批
```

---

## 第一步：在移动端注册学生账号

相关源码：[`mobile/src/pages/AuthPage.tsx`](../mobile/src/pages/AuthPage.tsx)、[`mobile/src/StudentApp.tsx`](../mobile/src/StudentApp.tsx)

1. 打开移动端普查应用。未登录时，页面会展示 **`登录`** 界面（`AuthPage`）。
2. 点击左下角 **`创建账号`**，依次完成 3 步注册向导：
   - **第 1 步 — 基本信息（`创建账号` / `输入您的基本信息以建立新生档案`）**：
     - **`真实姓名`**：输入学生真实姓名。
     - **`学号`**：输入符合校方规则的个人学号（如 10 位本科生学号、9 位研究生学号、`L` + 9 位留学生学号，或 7 位 / `S`+7 位旧学号）。
     - **`手机号码`**：输入 11 位中国大陆手机号（`1[3-9]xxxxxxxxx`）。
     - 点击 **`下一步`** → 调用 `POST /api/auth/send-code`（`purpose: "REGISTRATION"`）并进入第 2 步。*（若处于返回 `devCode` 的开发环境，页面提示条会直接显示 6 位验证码。）*
   - **第 2 步 — 手机验证（`验证手机号码`）**：
     - 输入收到的 **`6 位短信验证码`**（60 秒倒计时结束后可点击 **`重新获取`**）。
     - 点击 **`下一步`** → 调用 `POST /api/auth/verify-code` 验证通过后进入第 3 步。
   - **第 3 步 — 设置密码（`创建安全密码`）**：
     - **`登录密码`**：至少 6 位字符（最多 64 位）。
     - **`确认密码`**：须与 `登录密码` 一致。
     - 点击 **`完成`** → 调用 `POST /api/auth/student-register`。
3. **完成结果**：
   - 后端会立即创建一个状态为 `ACTIVE` 的 `STUDENT` 账号（此时 `assignedTeacher = null`），前端将 JWT 存入 `localStorage`（`mobile_intake_token`），并直接进入学生主界面（默认停留在 **`问卷测评`** 标签页）。
   - 记下该学生的**姓名**与**学号**，供下一步分配教师使用。

---

## 第二步：在 Web 管理端将学生分配给教师

相关源码：[`frontend/src/pages/AdminPage.tsx`](../frontend/src/pages/AdminPage.tsx)、[`frontend/src/pages/HeadCouncillorPage.tsx`](../frontend/src/pages/HeadCouncillorPage.tsx)、[`frontend/src/components/staff/AssignStudentsBottomSheet.tsx`](../frontend/src/components/staff/AssignStudentsBottomSheet.tsx)、[`backend/src/main/kotlin/com/medicalsystem/backend/controller/TeacherController.kt`](../backend/src/main/kotlin/com/medicalsystem/backend/controller/TeacherController.kt)

> **注意**：在 Web 端界面中，分配操作是从**教师**的详情面板发起的（而不是从学生详情面板发起），且目标教师账号必须处于 **`ACTIVE`**（**`已启用`**）状态。

### 2.1 以系统管理员或主任辅导员身份登录
1. 打开 Web 端管理后台。
2. 通过以下任一方式登录：
   - **真实账号登录**：点击右上角头像 → **`添加其他账号`**（或 **`退出账号`** → **`退出`**）→ 输入 `SYSTEM_ADMIN` 或 `HEAD_COUNSELLOR` 账号的 **`电子邮件或学工号`** 与密码（或使用 **`使用短信验证码登录`**）。
   - **开发/测试角色切换器**：点击顶部栏右侧的角色切换按钮（`切换角色`），选择 **`系统管理员`**（`SYSTEM_ADMIN`）或 **`主任咨询师`**（`HEAD_COUNSELLOR`）。

### 2.2 找到目标教师并打开分配窗口
根据当前登录角色选择以下任一入口：

- **方式 A — 系统管理员（`SYSTEM_ADMIN`）**：
  1. 在左侧导航栏点击 **`用户治理`**（`用户与账号治理`）。
  2. 点击筛选标签 **`教研教师`**（或使用 **`搜索姓名、工号/学号、院系...`**），然后点击一名状态为 **`已启用`**（`ACTIVE`）的教师记录。
  3. 在右侧 **`UserDetailsView`** 详情面板中滚动至 **`负责学生 ({count})`** 区域，点击 **`分配学生`**。

- **方式 B — 主任辅导员（`HEAD_COUNSELLOR`）**：
  1. 在左侧导航栏点击 **`人员管理`**（`教师与导师名录`）。
  2. 通过 **`状态`** 筛选或 **`搜索教师姓名、工号或学院...`** 找到并点击一名 **`已启用`** 的教师记录。
  3. 在右侧 **`教师详情`** 面板中点击底部操作栏的 **`分配学生`**（也可先切换至 **`负责学生`** 标签页查看当前名下学生）。

### 2.3 勾选学生并确认分配
1. 在弹出的 **`分配学生`** 面板（`AssignStudentsBottomSheet`）中，默认已选中 **`仅看未分配`** 筛选标签，刚注册的新生会自动显示在列表中。
2. 如有需要，可在 **`搜索学生`**（`输入学生姓名、学号或专业`）中检索该新生并勾选对应行。
3. 点击 **`确认分配 (1)`**（若将已分配给其他教师的学生改派至当前教师，需在 **`重新分配确认`** 对话框中点击 **`确认重新分配`**）。
4. **完成结果**：调用 `POST /api/teachers/{teacherId}/students`（请求体 `{ studentIds: [...] }`），将该学生绑定至目标教师名下。

---

## 第三步：切换为该教师账号创建并提交转诊（Web 端）

相关源码：[`frontend/src/pages/TeacherPage.tsx`](../frontend/src/pages/TeacherPage.tsx)、[`frontend/src/components/students/StudentDetailsView.tsx`](../frontend/src/components/students/StudentDetailsView.tsx)、[`frontend/src/components/records/ReferralCreationForm.tsx`](../frontend/src/components/records/ReferralCreationForm.tsx)、[`backend/src/main/kotlin/com/medicalsystem/backend/service/ReferralService.kt`](../backend/src/main/kotlin/com/medicalsystem/backend/service/ReferralService.kt)

1. **登录/切换为目标教师账号**：
   - 登录**第二步中被分配该学生的同一位教师**账号（通过右上角头像菜单 **`添加其他账号`** / **`退出账号`**，或通过顶部开发切换器选择 **`教师`**）。
2. **打开发起转诊表单**：
   - 点击左侧导航栏的 **`发起转诊`** 按钮，**或者**
   - 在左侧导航栏打开 **`学生管理`** → 点击刚才分配的学生 → 点击右侧 **`学生详情`** 底部的 **`发起转诊`**。
3. **填写 `ReferralCreationForm` 表单**：
   - **`转诊学生选择`** → **`选择学生`** *（必填）*：从下拉列表中选择该学生（`GET /api/students` 仅返回当前教师名下的学生）。
   - **`临床背景`**：
     - **`标题`** *（必填）*：填写转诊标题。
     - **`转诊原因`** *（必填，最多 500 字）*：填写具体转诊说明与临床背景。
   - **`分诊评估分类`**：
     - **`风险等级`** *（必填，默认 `低风险`）*：选择 **`低风险`**（`LOW`）、**`中风险`**（`MEDIUM`）或 **`高风险`**（`HIGH`）。
     - **`临床就诊状态`** *（可选多选标签）*：`初诊`（`FIRST_VISIT`）、`正在服药`（`MEDICATED`）、`既往心理治疗`（`PRIOR_THERAPY`）。
     - **`严重风险因素`** *（可选多选标签）*：`自杀意念`（`SUICIDAL_IDEATION`）、`自杀企图`（`SUICIDE_ATTEMPT`）、`自残行为`（`SELF_HARM`）。
   - **`附件列表`** *（可选）*：如需补充资料，点击 **`上传附件`**。
4. **正式提交（切勿仅点“保存草稿”）**：
   - 点击主按钮 **`提交`**。
   - *注意*：若点击 **`保存草稿`**，转诊将处于 `DRAFT`（`草案`）状态，**不会对学生可见**。
5. **完成结果**：
   - 调用 `POST /api/referrals`（`actionType: "submit"`），创建状态为 `AWAITING_APPROVAL`（**`待审批`**）的转诊单；流程节点中 `INITIATION`（`发起转诊`）记为已完成、`REVIEW`（`转诊审核`）激活，并向学生发送站内通知（`REFERRAL_SUBMITTED_STUDENT`）。

---

## 第四步：回到移动端学生账号查看转诊结果

相关源码：[`mobile/src/StudentApp.tsx`](../mobile/src/StudentApp.tsx)、[`mobile/src/pages/ReferralsPage.tsx`](../mobile/src/pages/ReferralsPage.tsx)、[`mobile/src/contexts/ReferralContext.tsx`](../mobile/src/contexts/ReferralContext.tsx)、[`mobile/src/components/referrals/ReferralDetailsFullScreen.tsx`](../mobile/src/components/referrals/ReferralDetailsFullScreen.tsx)

1. **以学生身份登录或刷新移动端应用**：
   - 若之前退出或切换了设备，请在移动端 **`登录`** 页通过以下任一方式重新登录：
     - **`学号密码`**：输入 **`学号`** 与 **`登录密码`** → **`下一步`**；或
     - **`手机验证码`**：输入 **`手机号码`** → 点击 **`获取验证码`** → 输入 **`6 位验证码`** → **`下一步`**。
   - 若在第 2～3 步期间移动端页面一直保持打开状态，请**刷新浏览器页面**，使 `ReferralProvider` 重新请求 `GET /api/referrals`。
2. **进入转诊列表页**：
   - 在底部 `<md-navigation-bar>` 导航栏中点击 **`就医转诊`**（学生端中间标签页）。
   - 顶部栏会提示 **`还有 1 项转诊进行中`**（存在进行中的转诊时），列表默认选中 **`全部`** 筛选（另可切换 **`进行中`** 与 **`已结案`**）。
3. **查看转诊卡片与全屏详情**：
   - 每张卡片展示发起教师姓名、时间、转诊标题与描述、类型标签（`初次转诊`）、风险等级标签（`高风险` / `中风险` / `低风险`）以及状态徽章（初始为 **`待审批`**）。
   - 点击卡片主体（进入 **`转诊概览`**）或点击状态徽章（按状态直达 **`转诊进度`** 或 **`诊疗反馈`**）即可打开 **`转诊详情`**（`ReferralDetailsFullScreen`）：
     - **`转诊概览`**：展示 `分诊基本信息`（`是否初诊`、`是否服药`、`心理治疗`）、风险评估网格（`自杀意念`、`自杀企图`、`自残行为`）、`转诊发起人`、`转诊详细说明` 与 `转诊附件`。
     - **`转诊进度`**：展示 `流程记录` 时间线（`发起转诊` 已完成、`转诊审核` 进行中、其余节点待处理）。
     - **`诊疗反馈`**：在接诊医生提交问诊反馈前显示 **`暂无反馈数据`**。

---

## 后续院内流转阶段（移动端信息逐步解锁）

当转诊在 `AWAITING_APPROVAL` 状态对学生可见后，随着后续各角色推进流程，移动端 **`转诊详情`** 会逐步展示更多信息：

| 后续操作与执行角色 | 流转后状态 | 移动端状态标签 | 移动端新增可见内容 |
| :--- | :--- | :--- | :--- |
| **主任辅导员**（或系统管理员）审批并选择医院（`POST /api/referrals/{id}/approve`） | `AWAITING_TRIAGE` | **`待分配`** | **`转诊进度`** 页出现 **`转诊去向`** 卡片并显示 **`接收医院`**（其余去向字段暂显示 `暂无数据`）。 |
| **初试管理员**（或系统管理员）分诊并指派医生（`POST /api/referrals/{id}/assign-doctor`） | `WAITING_FOR_SCHEDULING` | **`待排诊`** | **`转诊去向`** 卡片补全 **`接收科室`**、**`接诊医生`**、**`分诊管理员`** 与 **`转诊日期`**。 |
| **接诊医生**安排预约时间（`POST /api/referrals/{id}/schedule`） | `WAITING_FOR_APPOINTMENT` | **`待就诊`** | **`转诊进度`** 页在 **`转诊去向`** 下方新增 **`就诊预约`** 卡片（显示 **`已预约`** 与 **`预约时间`**）。 |
| **接诊医生**提交诊疗反馈 | `AWAITING_FEEDBACK_APPROVAL` | **`待随访`** | **`诊疗反馈`** 标签页展示 **`医院诊断结果`**、**`随访计划`** 及反馈 **`附件`**。 |
| **主任辅导员**确认随访结案（`POST /api/referrals/{id}/acknowledge-feedback`） | `CLOSED` | **`已结案`** | 该转诊单从 **`进行中`** 筛选移至 **`已结案`** 筛选。 |

---

## 常见问题排查

- **教师在 `选择学生` 下拉列表中找不到该学生**：
  - 请确认第二步已将该学生分配给**当前登录的这位教师**（后端对教师只返回 `assignedTeacherId === teacher.id` 的学生）。
- **`分配学生` 按钮不可点击或请求报错**：
  - 请确认当前登录角色为 **`SYSTEM_ADMIN`** 或 **`HEAD_COUNSELLOR`**（不能使用 `TRIAL_ADMIN`），并确认目标教师账号状态为 **`ACTIVE`**（`已启用`）。
- **教师已创建转诊，但学生移动端仍显示 `暂无转诊记录`**：
  - 检查教师是否点击了 **`保存草稿`** 而非 **`提交`**（`DRAFT` 和 `RECALLED` 状态的转诊对学生隐藏）。
  - 如果学生移动端浏览器标签页在第 2～3 步期间一直未关闭，请刷新页面以重新拉取 `GET /api/referrals`。
