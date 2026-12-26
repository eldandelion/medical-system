package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.BehavioralBlindRatingEntity
import com.medicalsystem.backend.entity.BehavioralTaskEntity
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.MistFeedbackAuditEntity
import com.medicalsystem.backend.entity.TrialHelpRequestEntity
import com.medicalsystem.backend.entity.TrialHelpRequestStatus
import com.medicalsystem.backend.entity.TrialPracticeSessionEntity
import com.medicalsystem.backend.entity.TrialSessionReportEntity
import com.medicalsystem.backend.entity.TrialSessionState
import com.medicalsystem.backend.model.TrialArm
import jakarta.persistence.LockModeType
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import java.time.LocalDate
import java.util.Optional

interface TrialPracticeSessionJpaRepository : JpaRepository<TrialPracticeSessionEntity, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM TrialPracticeSessionEntity s WHERE s.id = :id")
    fun findByIdForUpdate(@Param("id") id: Long): Optional<TrialPracticeSessionEntity>

    fun findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId: Long): List<TrialPracticeSessionEntity>
    fun findByStudentIdAndPracticeNumberOrderByCreatedAtDesc(
        studentId: Long,
        practiceNumber: Int
    ): List<TrialPracticeSessionEntity>

    fun findFirstByStudentIdAndPracticeNumberAndStateNotOrderByCreatedAtDescIdDesc(
        studentId: Long,
        practiceNumber: Int,
        state: TrialSessionState
    ): TrialPracticeSessionEntity?

    fun findByStudentIdAndSessionDateAndPracticeNumberAndStateNotOrderByCreatedAtAscIdAsc(
        studentId: Long,
        sessionDate: LocalDate,
        practiceNumber: Int,
        state: TrialSessionState
    ): List<TrialPracticeSessionEntity>

    fun findByStudyCodeOrderByTrialDayAscCreatedAtAsc(studyCode: String): List<TrialPracticeSessionEntity>
    fun findByStudentIdAndTrialArmAndState(
        studentId: Long,
        trialArm: TrialArm,
        state: TrialSessionState
    ): List<TrialPracticeSessionEntity>
    fun findAllByOrderByUpdatedAtDesc(): List<TrialPracticeSessionEntity>
    fun deleteByStudentId(studentId: Long): Int
}

interface BehavioralTaskJpaRepository : JpaRepository<BehavioralTaskEntity, Long> {
    fun findByStudentIdAndTimepoint(studentId: Long, timepoint: BehavioralTaskTimepoint): BehavioralTaskEntity?
    fun findByStudentIdOrderBySubmittedAtAsc(studentId: Long): List<BehavioralTaskEntity>
    fun findByBlindToken(blindToken: String): BehavioralTaskEntity?
    fun findAllByOrderBySubmittedAtAsc(): List<BehavioralTaskEntity>
    fun existsByBlindToken(blindToken: String): Boolean
    fun deleteByStudentId(studentId: Long): Int
}

interface BehavioralBlindRatingJpaRepository : JpaRepository<BehavioralBlindRatingEntity, Long> {
    fun findByTaskIdOrderByRaterSlotAsc(taskId: Long): List<BehavioralBlindRatingEntity>
    fun findByTaskIdIn(taskIds: Collection<Long>): List<BehavioralBlindRatingEntity>
    fun findByTaskIdAndRaterUserId(taskId: Long, raterUserId: Long): BehavioralBlindRatingEntity?
    fun findByRaterUserIdOrderByRatedAtDesc(raterUserId: Long): List<BehavioralBlindRatingEntity>
    fun countByTaskId(taskId: Long): Long
    fun deleteByTaskIdIn(taskIds: Collection<Long>): Int
}

interface TrialHelpRequestJpaRepository : JpaRepository<TrialHelpRequestEntity, Long> {
    fun findByStudentIdOrderByCreatedAtDesc(studentId: Long): List<TrialHelpRequestEntity>
    fun findByStatusOrderByCreatedAtDesc(status: TrialHelpRequestStatus): List<TrialHelpRequestEntity>
    fun findAllByOrderByCreatedAtDesc(): List<TrialHelpRequestEntity>
}

interface MistFeedbackAuditJpaRepository : JpaRepository<MistFeedbackAuditEntity, Long> {
    fun findByPracticeSessionIdOrderByAuditedAtDesc(practiceSessionId: Long): List<MistFeedbackAuditEntity>
    fun findByStudyCodeOrderByAuditedAtDesc(studyCode: String): List<MistFeedbackAuditEntity>
    fun findAllByOrderByAuditedAtDesc(): List<MistFeedbackAuditEntity>
}

interface TrialSessionReportJpaRepository : JpaRepository<TrialSessionReportEntity, Long> {
    fun findBySessionIdOrderByCreatedAtAscIdAsc(sessionId: Long): List<TrialSessionReportEntity>
    fun findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(rootSessionId: Long): List<TrialSessionReportEntity>
    fun findByRootSessionIdInOrderByAttemptNumberAscCreatedAtAscIdAsc(
        rootSessionIds: Collection<Long>
    ): List<TrialSessionReportEntity>
    fun deleteByStudentId(studentId: Long): Int
}
