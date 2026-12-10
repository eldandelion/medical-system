package com.medicalsystem.backend.event

import com.medicalsystem.backend.model.ReferralStatus
import com.medicalsystem.backend.model.ReferralType
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.ReferralRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.UserRepository
import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.service.NotificationService
import org.slf4j.LoggerFactory
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/**
 * StudentRiskStatusChangedEvent 的服务端规则链（无 @Async，同步加入发布方事务）：
 *
 * - HIGH：幂等创建自动转介（发起人以 HEAD_COUNSELLOR 系统身份）并通知
 *   HEAD_COUNSELLOR 与带教老师 —— 与 ClinicalRiskEvaluator 的高危路径保持一致；
 *   该学生已有未关闭转介时跳过（幂等，不重复转介）。
 * - MEDIUM/LOW：仅通知带教老师（若有），不创建转介。
 *
 * 铁律：转介决策只发生在服务端事件链，外部系统只提交信号。
 */
@Component
@Transactional
class StudentRiskStatusChangedListener(
    private val referralRepository: ReferralRepository,
    private val studentJpaRepository: StudentJpaRepository,
    private val userRepository: UserRepository,
    private val notificationService: NotificationService,
    private val eventPublisher: org.springframework.context.ApplicationEventPublisher
) {
    private val logger = LoggerFactory.getLogger(StudentRiskStatusChangedListener::class.java)

    @EventListener
    fun onStudentRiskStatusChanged(event: StudentRiskStatusChangedEvent) {
        if (event.newStatus == RiskStatus.HIGH) {
            handleHighRisk(event)
        } else {
            notifyAssignedTeacher(event)
        }
    }

    private fun handleHighRisk(event: StudentRiskStatusChangedEvent) {
        // 幂等：该学生已有未关闭的转介则不再重复创建
        val openReferrals = referralRepository.findStudentIdsWithOpenReferral(listOf(event.studentId))
        if (event.studentId in openReferrals) {
            logger.info(
                "Student ${event.studentId} already has an open referral; skip auto-referral"
            )
            return
        }

        val initiator = userRepository.findAll().firstOrNull { it.role == UserRole.HEAD_COUNSELLOR }
        if (initiator == null) {
            logger.error("No HEAD_COUNSELLOR user found; cannot create auto-referral for student ${event.studentId}")
            return
        }

        val referral = com.medicalsystem.backend.model.ReferralFactory.createDraft(
            studentId = event.studentId,
            title = "自动转介：外部风险信号触发（${event.scaleCode ?: "EXTERNAL"}）",
            reason = buildString {
                append("学生风险状态由 ")
                append(event.oldStatus)
                append(" 升至 HIGH")
                if (event.riskFlags.isNotEmpty()) {
                    append("；风险标志：")
                    append(event.riskFlags.joinToString(","))
                }
            },
            riskLevel = RiskStatus.HIGH,
            referredById = initiator.id,
            severeRiskFactors = event.riskFlags.mapNotNull { flag ->
                runCatching { com.medicalsystem.backend.model.RiskFlagName.valueOf(flag) }.getOrNull()
            }
        )
        referral.submit(UserRole.HEAD_COUNSELLOR, initiator.id)
        val saved = referralRepository.save(referral)

        logger.info(
            "Auto-referral ${saved.id} created for student ${event.studentId} " +
                "(oldStatus=${event.oldStatus}, newStatus=${event.newStatus})"
        )
        publishReferralInitiated(saved)
        notifyHighRisk(event, saved.id)
    }

    private fun publishReferralInitiated(referral: com.medicalsystem.backend.model.Referral) {
        val referralId = referral.id ?: return
        try {
            eventPublisher.publishEvent(
                ReferralInitiatedEvent(
                    referralId = referralId,
                    studentId = referral.studentId,
                    initiatorId = referral.referredById
                )
            )
        } catch (e: Exception) {
            logger.error("Failed to publish ReferralInitiatedEvent for referral $referralId: ${e.message}")
        }
    }

    private fun notifyHighRisk(event: StudentRiskStatusChangedEvent, referralId: Long?) {
        val payload = defaultPayload(event) + mapOf<String, Any>(
            "level" to "HIGH",
            "referralId" to (referralId?.toString() ?: "")
        )

        val headCouncillors = userRepository.findAll().filter { it.role == UserRole.HEAD_COUNSELLOR }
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
                logger.error("Failed to notify Head Councillor ${hc.id}: ${e.message}")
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
                else NotificationMessageCode.REFERRAL_CREATED_FOR_STUDENT_TEACHER,
                payload = payload,
                actionType = NotificationActionType.VIEW_STUDENT,
                actionTargetId = event.studentId
            )
        } catch (e: Exception) {
            logger.error("Failed to notify Teacher $teacherUserId: ${e.message}")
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
