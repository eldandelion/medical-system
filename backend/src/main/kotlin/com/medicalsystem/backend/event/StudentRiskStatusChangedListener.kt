package com.medicalsystem.backend.event

import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.ReferralRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.service.NotificationService
import org.slf4j.LoggerFactory
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/**
 * StudentRiskStatusChangedEvent 的服务端规则链（无 @Async，同步加入发布方事务）：
 *
 * - HIGH：无条件通知 HEAD_COUNSELLOR 与带教老师（与 ClinicalRiskEvaluator
 *   的高危路径保持一致），payload 附带既有未关闭转介的 id（若有）。
 *   本监听器不创建转介 —— 自动转介的唯一创建者（single owner）是
 *   StudentHealthProfileRiskListener（幂等 checks-and-creates）。
 *   E2E 行为仿真 F2 教训：两个监听器同时创建转介会在幂等检查上竞态，
 *   且 "已有转介则跳过" 分支会吞掉后续通知 —— 因此本监听器只负责通知，
 *   且通知绝不因转介幂等结果而被跳过。
 * - MEDIUM：仅通知带教老师（若有），使用 EXTERNAL_RISK_ALERT_TEACHER，不创建转介。
 * - LOW：不通知也不创建转介。
 *
 * 铁律：转介决策只发生在服务端事件链，外部系统只提交信号。
 */
@Component
@Transactional
class StudentRiskStatusChangedListener(
    private val referralRepository: ReferralRepository,
    private val studentJpaRepository: StudentJpaRepository,
    private val userJpaRepository: UserJpaRepository,
    private val notificationService: NotificationService
) {
    private val logger = LoggerFactory.getLogger(StudentRiskStatusChangedListener::class.java)

    @EventListener
    fun onStudentRiskStatusChanged(event: StudentRiskStatusChangedEvent) {
        if (event.notificationsAlreadySent) return

        if (event.newStatus == RiskStatus.HIGH) {
            // 通知无条件发送：即使该学生已有未关闭转介（转介创建被幂等跳过），
            // HC/带教老师仍必须收到本次 HIGH 事件的富化通知。
            notifyHighRisk(event, openReferralId(event.studentId))
        } else if (event.newStatus == RiskStatus.MEDIUM) {
            notifyAssignedTeacher(event)
        }
    }

    /** 该学生当前未关闭转介的 id（若有）；仅用于 payload 富化，不做任何转介决策。 */
    private fun openReferralId(studentId: Long): Long? =
        referralRepository.findFirstOpenReferralIdByStudentId(studentId)

    private fun notifyHighRisk(event: StudentRiskStatusChangedEvent, referralId: Long?) {
        val payload = defaultPayload(event) + mapOf<String, Any>(
            "level" to "HIGH",
            "referralId" to (referralId?.toString() ?: "")
        )

        val headCouncillors = userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
            UserRole.HEAD_COUNSELLOR,
            AccountStatus.ACTIVE
        )
        for (hc in headCouncillors) {
            try {
                notificationService.createNotification(
                    userId = hc.id,
                    messageCode = NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC,
                    payload = payload,
                    actionType = NotificationActionType.VIEW_STUDENT,
                    actionTargetId = event.studentId
                )
            } catch (e: Exception) {
                logger.error("Failed to notify Head Councillor {}: {}", hc.id, e.javaClass.simpleName)
            }
        }
        notifyAssignedTeacher(event, payload, highRisk = true)
    }

    private fun notifyAssignedTeacher(event: StudentRiskStatusChangedEvent) {
        notifyAssignedTeacher(event, defaultPayload(event), highRisk = false)
    }

    private fun notifyAssignedTeacher(
        event: StudentRiskStatusChangedEvent,
        payload: Map<String, Any>,
        highRisk: Boolean
    ) {
        val teacherUserId = studentJpaRepository.findById(event.studentId)
            .orElse(null)?.assignedTeacher?.userId ?: return
        try {
            notificationService.createNotification(
                userId = teacherUserId,
                messageCode = if (highRisk) NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER
                else NotificationMessageCode.EXTERNAL_RISK_ALERT_TEACHER,
                payload = payload,
                actionType = NotificationActionType.VIEW_STUDENT,
                actionTargetId = event.studentId
            )
        } catch (e: Exception) {
            logger.error("Failed to notify Teacher {}: {}", teacherUserId, e.javaClass.simpleName)
        }
    }

    private fun defaultPayload(event: StudentRiskStatusChangedEvent): Map<String, Any> {
        // 与 ClinicalRiskEvaluator 的通知 payload 保持一致：
        // 补充 studentNumber/studentName，避免与评估器自身的同码通知在
        // createdAt 相同时因查询顺序产生 payload 缺字段的回归（STU_RISK_001）。
        val student = studentJpaRepository.findById(event.studentId).orElse(null)
        return mapOf(
            "studentId" to event.studentId.toString(),
            "studentNumber" to (student?.studentNumber ?: ""),
            "studentName" to (student?.name ?: ""),
            "riskStatus" to event.newStatus.name,
            "riskFlags" to event.riskFlags,
            "scaleCode" to (event.scaleCode ?: "")
        )
    }
}
