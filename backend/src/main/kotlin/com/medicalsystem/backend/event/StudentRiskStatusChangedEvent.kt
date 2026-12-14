package com.medicalsystem.backend.event

import com.medicalsystem.backend.model.RiskStatus
import java.time.LocalDateTime

/**
 * 学生风险状态变化事件（独立文件，避免合并在 Events.kt 中丢失定义 ——
 * e2e/mist-sim 合并栈曾因 Events.kt 双侧修改把本类定义丢掉，导致栈编译失败）。
 *
 * 发布方：ClinicalRiskEvaluator（评估链）、ExternalRiskEventService（外部信号）。
 * 消费方：StudentHealthProfileRiskListener（唯一转介创建者）、
 *        StudentRiskStatusChangedListener（富化通知，无条件发送）。
 */
data class StudentRiskStatusChangedEvent(
    val studentId: Long,
    val oldStatus: RiskStatus,
    val newStatus: RiskStatus,
    val riskFlags: List<String> = emptyList(),
    val scaleCode: String? = null,
    val notificationsAlreadySent: Boolean = false,
    override val occurredOn: LocalDateTime = LocalDateTime.now()
) : DomainEvent
