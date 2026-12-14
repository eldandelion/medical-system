package com.medicalsystem.backend.service

import com.medicalsystem.backend.entity.ResearchAccessAuditEntity
import com.medicalsystem.backend.model.ResearchAuditOperation
import com.medicalsystem.backend.repository.ResearchAccessAuditRepository
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional

/**
 * Durable audit writer for research identity-resolution operations.
 *
 * Runs in [Propagation.REQUIRES_NEW] so both hits and misses (e.g. when the outer
 * call throws NotFoundException) are committed independently and never rolled back.
 */
@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class ResearchAccessAuditService(
    private val auditRepository: ResearchAccessAuditRepository
) {
    companion object {
        private const val MAX_STUDY_CODE_LENGTH = 40
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    fun record(
        operatorId: Long,
        operation: ResearchAuditOperation,
        studyCode: String?,
        targetStudentId: Long? = null,
        found: Boolean
    ): ResearchAccessAuditEntity {
        return auditRepository.saveAndFlush(
            ResearchAccessAuditEntity(
                operatorId = operatorId,
                operation = operation,
                studyCode = studyCode?.take(MAX_STUDY_CODE_LENGTH),
                targetStudentId = targetStudentId,
                found = found
            )
        )
    }
}
