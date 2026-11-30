---
id: referral-lifecycle
title: Referral Workflow & Status Definitions
summary: Understand how referrals progress from submission and review to hospital triage, scheduling, and feedback.
category: referrals
icon: swap_horiz
roles: "*"
tabs:
  - Referral Management
  - My Records
  - Dashboard
keywords:
  - referral status
  - lifecycle
  - workflow
  - triage
  - scheduling
  - feedback
  - 转诊流程
  - 转诊状态
  - 审批
  - 分诊
  - 排诊
  - 随访
priority: 92
---

# Referral Workflow & Status Lifecycle

Every student referral follows an auditable state machine from initial intake through hospital consultation and case closure.

## Core Status Stages

| Status Badge | Stage Meaning |
| :--- | :--- |
| **Pending Review (`待评估` / `待审批`)** | Waiting for school counselling leadership to review risk details |
| **Awaiting Triage (`待分配`)** | Forwarded to the hospital side for doctor assignment |
| **Awaiting Scheduling (`待排诊`)** | Assigned to a doctor and awaiting an appointment slot |
| **Awaiting Appointment (`待就诊`)** | Appointment time confirmed; awaiting clinical visit |
| **Awaiting Follow-up (`待随访`)** | Clinical feedback recorded and awaiting final school review |
| **Approved / Closed (`已批准` / `已结案`)** | Case resolved and archived |
| **Needs Reassignment / Rejected / Recalled (`待重新分配` / `被拒绝` / `已撤回`)** | Requires reassignment, returned, or withdrawn |

:::for-roles[student]
## What You See as a Student

Check **My Records (`我的记录`)** to monitor current status, confirmed appointment details, and school follow-up updates.
:::

:::for-roles[teacher]
## Actions Available to Teachers

- Track referrals you initiated inside **Referral Management (`转诊管理`)**.
- Recall a referral while it is still eligible before hospital completion, or review doctor feedback once submitted.
:::

:::for-roles[head-councillor]
## Actions Available to Head Councillors

- Review referrals in **Awaiting Review / Awaiting Approval (`待评估` / `待审批`)**.
- Approve cases to move them to hospital triage (`待分配`), reject/return incomplete submissions, and approve follow-up (`待随访`) to close a case.
:::

:::for-roles[trial-admin]
## Actions Available to Trial Admins

- Triage incoming referrals (`待分配`) by assigning an eligible doctor within your hospital (`分配医生`).
- Handle referrals flagged **Needs Reassignment (`待重新分配`)** so patients are promptly matched to an available specialist.
:::

:::for-roles[doctor]
## Actions Available to Doctors

- Schedule appointments (`排诊预约`) for cases in **Awaiting Scheduling (`待排诊`)**.
- Record consultation notes and clinical feedback (`出具诊疗反馈`) once an appointment reaches **Awaiting Appointment (`待就诊`)**.
:::

:::for-roles[admin]
## Actions Available to System Administrators

- Inspect system-wide referrals across all colleges and partner hospitals in **Referral Management (`转诊管理`)**.
:::

:::for-roles[student]
[Go to My Records](app://tab/My%20Records)
:::

:::for-roles[teacher,head-councillor,trial-admin,doctor,admin]
[Go to Referral Management](app://tab/Referral%20Management)
:::
