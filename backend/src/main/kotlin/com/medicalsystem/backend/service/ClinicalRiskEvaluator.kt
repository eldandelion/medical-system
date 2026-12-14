package com.medicalsystem.backend.service

import com.medicalsystem.backend.entity.RiskFlagEntity
import com.medicalsystem.backend.event.StudentRiskStatusChangedEvent
import com.medicalsystem.backend.model.*
import com.medicalsystem.backend.repository.*
import com.medicalsystem.backend.service.alerts.AlertRuleEngine
import com.medicalsystem.backend.service.alerts.evaluate
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

data class ClinicalRiskAssessmentResult(
    val riskStatus: RiskStatus,
    val flags: Set<RiskFlagName>,
    val phq9Score: Int,
    val gad7Score: Int,
    val isAcuteRisk: Boolean,
    // 甲方三层筛查判别结果（增量）
    val dangerLevel: ThreeTierScreeningEvaluator.DangerLevel,
    val ghq12BinaryTotal: Int,
    val otherRiskFactorCount: Int,
    val layer2Positive: Boolean,
    val screeningReasons: List<String>,
    val screeningReasonsJoined: String,
    val scidInterview: Boolean,
    val adhd: ThreeTierScreeningEvaluator.AdhdScreeningResult,
    val pendingRiskStatusChangedEvent: StudentRiskStatusChangedEvent? = null
)

@Service
class ClinicalRiskEvaluator(
    private val studentHealthProfileJpaRepository: StudentHealthProfileJpaRepository,
    private val studentJpaRepository: StudentJpaRepository,
    private val userJpaRepository: UserJpaRepository,
    private val notificationService: NotificationService,
    private val eventPublisher: com.medicalsystem.backend.event.DomainEventPublisher,
    private val alertRuleEngine: AlertRuleEngine
) {
    private val logger = LoggerFactory.getLogger(ClinicalRiskEvaluator::class.java)
    private val threeTierScreeningEvaluator = ThreeTierScreeningEvaluator()

    @Transactional
    fun evaluateRisk(
        studentId: Long,
        answers: Map<String, Any>,
        completedTests: List<PsychometricTest> = emptyList(),
        deferRiskEventPublish: Boolean = false
    ): ClinicalRiskAssessmentResult {
        // 风险标记与急性风险判定由可配置告警规则引擎评估（默认 alert-rules.yml 与原硬编码逻辑等价）。
        // 铁律：AI/外部系统绝不直接写入告警状态，规则只在服务端评估。
        val phq9Score = threeTierScreeningEvaluator.phq9Total(answers)
        val gad7Score = threeTierScreeningEvaluator.gad7Total(answers)
        val totals = mapOf(
            "phq9_total" to phq9Score,
            "gad7_total" to gad7Score,
            "ghq12_binary_total" to threeTierScreeningEvaluator.ghq12BinaryTotal(answers)
        )
        val scaleCodes = completedTests.map { it.testType.name }.toSet()
        val ruleMatches = alertRuleEngine.evaluate(answers, totals, scaleCodes)
        val flags = ruleMatches.flatMapTo(mutableSetOf()) { it.flags }
        val isAcute = ruleMatches.any { it.riskLevel == RiskStatus.HIGH }

        // 甲方三层筛查判别：第一层危险分级 + 第二层临床筛选 + 第三层筛选理由 + 独立 ADHD 名单。
        val student = studentJpaRepository.findById(studentId).orElse(null)
        val screening = threeTierScreeningEvaluator.screen(answers, student?.studentNumber ?: "")

        // 风险状态：规则命中等级与三层筛查第一层危险分级取高者；
        // 急性风险（规则等级为 HIGH）直接判定为高危（HIGH）。
        val rulePriority = ruleMatches.maxOfOrNull { riskPriority(it.riskLevel) } ?: 0
        val dangerPriority = when (screening.dangerLevel) {
            ThreeTierScreeningEvaluator.DangerLevel.HIGH -> 3
            ThreeTierScreeningEvaluator.DangerLevel.MEDIUM -> 2
            ThreeTierScreeningEvaluator.DangerLevel.LOW -> 1
        }
        val evaluatedRisk: RiskStatus = when (maxOf(rulePriority, dangerPriority)) {
            3 -> RiskStatus.HIGH
            2 -> RiskStatus.MEDIUM
            else -> RiskStatus.LOW
        }

        val profileOpt = studentHealthProfileJpaRepository.findByStudentId(studentId)
        val oldStatus = profileOpt.orElse(null)?.riskStatus ?: RiskStatus.LOW
        if (profileOpt.isPresent) {
            val profile = profileOpt.get()
            val currentLevel = riskPriority(profile.riskStatus)
            val evaluatedLevel = riskPriority(evaluatedRisk)
            if (evaluatedLevel > currentLevel) {
                profile.riskStatus = evaluatedRisk
            }

            val existingFlagNames = profile.riskFlags.map { it.name }.toSet()
            for (flagName in flags) {
                if (!existingFlagNames.contains(flagName)) {
                    profile.riskFlags.add(
                        RiskFlagEntity(
                            name = flagName,
                            status = FlagStatus.POSITIVE,
                            healthProfile = profile
                        )
                    )
                }
            }
            studentHealthProfileJpaRepository.save(profile)
        }

        var pendingRiskStatusChangedEvent: StudentRiskStatusChangedEvent? = null
        if (evaluatedRisk == RiskStatus.HIGH) {
            val studentName = student?.name ?: ""
            val scaleCode = completedTests.map { it.testType.name }.distinct().joinToString(",")
            val riskFlagNames = flags.map { it.name }
            val payload = mapOf(
                "studentId" to studentId.toString(),
                "studentNumber" to (student?.studentNumber ?: ""),
                "studentName" to studentName,
                "riskStatus" to evaluatedRisk.name,
                "riskFlags" to riskFlagNames,
                "crisisFlags" to flags.joinToString { it.name },
                "level" to "HIGH",
                "scaleCode" to scaleCode,
                "screeningReasons" to screening.screeningReasonsJoined
            )

            var notifiedCount = 0

            // 1. Alert Head Councillors
            val headCouncillors = userJpaRepository.findAll().filter { it.role == UserRole.HEAD_COUNSELLOR }
            for (hc in headCouncillors) {
                try {
                    notificationService.createNotification(
                        userId = hc.id,
                        messageCode = NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC,
                        payload = payload,
                        actionType = NotificationActionType.VIEW_STUDENT,
                        actionTargetId = studentId
                    )
                    notifiedCount++
                } catch (e: Exception) {
                    // Log exception type only: message can embed notification payload (student PII)
                    logger.error("Failed to notify Head Councillor {}: {}", hc.id, e.javaClass.simpleName)
                }
            }

            // 2. Alert Assigned Teacher
            val teacherUserId = student?.assignedTeacher?.userId
            if (teacherUserId != null) {
                try {
                    notificationService.createNotification(
                        userId = teacherUserId,
                        messageCode = NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER,
                        payload = payload,
                        actionType = NotificationActionType.VIEW_STUDENT,
                        actionTargetId = studentId
                    )
                    notifiedCount++
                } catch (e: Exception) {
                    // Log exception type only: message can embed notification payload (student PII)
                    logger.error("Failed to notify Teacher {}: {}", teacherUserId, e.javaClass.simpleName)
                }
            }

            if (notifiedCount == 0) {
                logger.error("No recipient notified for high-risk alert for student $studentId")
            }

            val riskEvent = StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = oldStatus,
                newStatus = evaluatedRisk,
                riskFlags = riskFlagNames,
                scaleCode = scaleCode.ifEmpty { null },
                notificationsAlreadySent = true
            )
            if (deferRiskEventPublish) {
                pendingRiskStatusChangedEvent = riskEvent
            } else {
                // Publish StudentRiskStatusChangedEvent for downstream listeners
                try {
                    eventPublisher.publish(riskEvent)
                } catch (e: Exception) {
                    logger.error("Failed to publish StudentRiskStatusChangedEvent for student {}: {}", studentId, e.javaClass.simpleName)
                }
            }
        }

        return ClinicalRiskAssessmentResult(
            riskStatus = evaluatedRisk,
            flags = flags,
            phq9Score = phq9Score,
            gad7Score = gad7Score,
            isAcuteRisk = isAcute,
            dangerLevel = screening.dangerLevel,
            ghq12BinaryTotal = screening.ghq12BinaryTotal,
            otherRiskFactorCount = screening.otherRiskFactorCount,
            layer2Positive = screening.layer2Positive,
            screeningReasons = screening.screeningReasons,
            screeningReasonsJoined = screening.screeningReasonsJoined,
            scidInterview = screening.scidInterview,
            adhd = screening.adhd,
            pendingRiskStatusChangedEvent = pendingRiskStatusChangedEvent
        )
    }

    private fun riskPriority(status: RiskStatus): Int = when (status) {
        RiskStatus.HIGH -> 3
        RiskStatus.MEDIUM -> 2
        RiskStatus.LOW -> 1
    }
}