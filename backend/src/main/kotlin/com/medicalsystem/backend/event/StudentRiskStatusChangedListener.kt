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
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.event.TransactionPhase
import org.springframework.transaction.event.TransactionalEventListener
import org.springframework.transaction.support.TransactionTemplate

/**
 * StudentRiskStatusChangedEvent 的服务端规则链（AFTER_COMMIT + 独立 REQUIRES_NEW 隔离）：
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
 * 每条通知在独立 REQUIRES_NEW 事务中发送，单条失败不会回滚同批兄弟通知或污染外层事务。
 */
@Component
class StudentRiskStatusChangedListener(
    private val referralRepository: ReferralRepository,
    private val studentJpaRepository: StudentJpaRepository,
    private val userJpaRepository: UserJpaRepository,
    private val notificationService: NotificationService,
    transactionManager: PlatformTransactionManager
) {
    private val logger = LoggerFactory.getLogger(StudentRiskStatusChangedListener::class.java)
    private val readOnlyTransaction = TransactionTemplate(transactionManager).apply {
        propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW
        isReadOnly = true
    }
    private val notificationTransaction = TransactionTemplate(transactionManager).apply {
        propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW
    }

    private data class NotificationContext(
        val payload: Map<String, Any>,
        val headCouncillorIds: List<Long>,
        val teacherUserId: Long?
    )

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    @Order(Ordered.HIGHEST_PRECEDENCE)
    fun onStudentRiskStatusChanged(event: StudentRiskStatusChangedEvent) {
        if (event.notificationsAlreadySent) return

        if (event.newStatus == RiskStatus.HIGH) {
            // 通知无条件发送：即使该学生已有未关闭转介（转介创建被幂等跳过），
            // HC/带教老师仍必须收到本次 HIGH 事件的富化通知。
            notifyHighRisk(event)
        } else if (event.newStatus == RiskStatus.MEDIUM) {
            notifyMediumRisk(event)
        }
    }

    private fun notifyHighRisk(event: StudentRiskStatusChangedEvent) {
        val context = try {
            readOnlyTransaction.execute<NotificationContext?> {
                val student = studentJpaRepository.findById(event.studentId).orElse(null)
                val referralId = referralRepository.findFirstOpenReferralIdByStudentId(event.studentId)
                val payload = defaultPayload(event, student?.studentNumber, student?.name) + mapOf<String, Any>(
                    "level" to "HIGH",
                    "referralId" to (referralId?.toString() ?: "")
                )
                val headCouncillorIds = userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
                    UserRole.HEAD_COUNSELLOR,
                    AccountStatus.ACTIVE
                ).map { it.id }
                NotificationContext(
                    payload = payload,
                    headCouncillorIds = headCouncillorIds,
                    teacherUserId = student?.assignedTeacher?.userId
                )
            }
        } catch (e: Exception) {
            logger.error(
                "Failed to load high-risk notification context for student {}: {}",
                event.studentId,
                e.javaClass.simpleName
            )
            return
        } ?: return

        for (hcId in context.headCouncillorIds) {
            try {
                notificationTransaction.executeWithoutResult {
                    notificationService.createNotification(
                        userId = hcId,
                        messageCode = NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC,
                        payload = context.payload,
                        actionType = NotificationActionType.VIEW_STUDENT,
                        actionTargetId = event.studentId
                    )
                }
            } catch (e: Exception) {
                logger.error("Failed to notify Head Councillor {}: {}", hcId, e.javaClass.simpleName)
            }
        }
        sendTeacherNotification(event.studentId, context.teacherUserId, context.payload, highRisk = true)
    }

    private fun notifyMediumRisk(event: StudentRiskStatusChangedEvent) {
        val context = try {
            readOnlyTransaction.execute<NotificationContext?> {
                val student = studentJpaRepository.findById(event.studentId).orElse(null)
                NotificationContext(
                    payload = defaultPayload(event, student?.studentNumber, student?.name),
                    headCouncillorIds = emptyList(),
                    teacherUserId = student?.assignedTeacher?.userId
                )
            }
        } catch (e: Exception) {
            logger.error(
                "Failed to load medium-risk notification context for student {}: {}",
                event.studentId,
                e.javaClass.simpleName
            )
            return
        } ?: return
        sendTeacherNotification(event.studentId, context.teacherUserId, context.payload, highRisk = false)
    }

    private fun sendTeacherNotification(
        studentId: Long,
        teacherUserId: Long?,
        payload: Map<String, Any>,
        highRisk: Boolean
    ) {
        if (teacherUserId == null) return
        try {
            notificationTransaction.executeWithoutResult {
                notificationService.createNotification(
                    userId = teacherUserId,
                    messageCode = if (highRisk) NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER
                    else NotificationMessageCode.EXTERNAL_RISK_ALERT_TEACHER,
                    payload = payload,
                    actionType = NotificationActionType.VIEW_STUDENT,
                    actionTargetId = studentId
                )
            }
        } catch (e: Exception) {
            logger.error("Failed to notify Teacher {}: {}", teacherUserId, e.javaClass.simpleName)
        }
    }

    private fun defaultPayload(
        event: StudentRiskStatusChangedEvent,
        studentNumber: String?,
        studentName: String?
    ): Map<String, Any> {
        // 与 ClinicalRiskEvaluator 的通知 payload 保持一致：
        // 补充 studentNumber/studentName，避免与评估器自身的同码通知在
        // createdAt 相同时因查询顺序产生 payload 缺字段的回归（STU_RISK_001）。
        return mapOf(
            "studentId" to event.studentId.toString(),
            "studentNumber" to (studentNumber ?: ""),
            "studentName" to (studentName ?: ""),
            "riskStatus" to event.newStatus.name,
            "riskFlags" to event.riskFlags,
            "scaleCode" to (event.scaleCode ?: "")
        )
    }
}
