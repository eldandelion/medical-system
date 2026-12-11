package com.medicalsystem.backend.event

import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.repository.ReferralRepository
import com.medicalsystem.backend.repository.StudentHealthProfileRepository
import org.slf4j.LoggerFactory
import org.springframework.context.event.EventListener
import org.springframework.scheduling.annotation.Async
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

@Component
@Transactional
class StudentHealthProfileRiskListener(
    private val healthProfileRepository: StudentHealthProfileRepository,
    private val referralRepository: ReferralRepository
) {
    private val logger = LoggerFactory.getLogger(StudentHealthProfileRiskListener::class.java)

    // Synchronous on purpose (F3 fix): the event is published inside the referral-creation
    // transaction, so this listener runs on the SAME thread/transaction and sees the
    // uncommitted referral row. As @Async it raced the commit on a worker thread,
    // found no referral (findById empty), and silently returned — the profile risk was
    // never raised. This is a same-aggregate consistency update, not a side effect.
    @EventListener
    fun onReferralInitiated(event: ReferralInitiatedEvent) {
        val referral = referralRepository.findById(event.referralId).orElse(null) ?: return
        logger.info("Handling ReferralInitiatedEvent for student ${event.studentId} with risk status ${referral.riskLevel}")
        updateRiskLevelIfHigher(event.studentId, referral.riskLevel.name)
    }

    @Async
    @EventListener
    fun onStudentRegistered(event: StudentRegisteredEvent) {
        logger.info("Handling StudentRegisteredEvent for student ${event.studentId} with risk level ${event.riskLevel}")
        // Registration already creates initial profile, but if it didn't, we'd do it here.
    }

    private fun updateRiskLevelIfHigher(studentId: Long, newRiskLevel: String) {
        val profile = healthProfileRepository.findByStudentId(studentId).orElse(null) ?: return
        try {
            val newStatus = RiskStatus.valueOf(newRiskLevel.uppercase())
            val newPriority = riskPriority(newStatus)
            val currentPriority = riskPriority(profile.riskStatus)
            if (newPriority > currentPriority) {
                val oldStatus = profile.riskStatus
                profile.riskStatus = newStatus
                healthProfileRepository.save(profile)
                logger.info(
                    "Referral risk override: raised student $studentId risk status " +
                        "$oldStatus -> $newStatus"
                )
            }
        } catch (e: Exception) {
            logger.warn("Failed to parse risk level $newRiskLevel", e)
        }
    }

    private fun riskPriority(status: RiskStatus): Int = when (status) {
        RiskStatus.HIGH -> 3
        RiskStatus.MEDIUM -> 2
        RiskStatus.LOW -> 1
    }
}
