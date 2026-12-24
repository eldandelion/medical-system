package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.*
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.mapper.AssessmentMapper.toCatalogItemDto
import com.medicalsystem.backend.mapper.AssessmentMapper.toDetailsDto
import com.medicalsystem.backend.mapper.AssessmentMapper.toListItemDto
import com.medicalsystem.backend.model.*
import com.medicalsystem.backend.repository.AssessmentAssignmentRepository
import com.medicalsystem.backend.repository.AssessmentCohortSpecification
import com.medicalsystem.backend.repository.StudentRepository
import com.medicalsystem.backend.repository.UserRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.LocalDateTime

@Service
class AssessmentService(
    private val assignmentRepository: AssessmentAssignmentRepository,
    private val studentRepository: StudentRepository,
    private val userRepository: UserRepository,
    private val scaleRepository: AssessmentScaleRepository,
    private val scaleSettingRepository: com.medicalsystem.backend.repository.AssessmentScaleSettingJpaRepository,
    private val dispatchRepository: com.medicalsystem.backend.repository.AssessmentDispatchRepository,
    private val clock: Clock,
    private val scaleDraftService: ScaleDraftService? = null,
    private val clinicalRiskEvaluator: ClinicalRiskEvaluator? = null,
    private val domainEventPublisher: com.medicalsystem.backend.event.DomainEventPublisher? = null,
    private val demographicsProjectionService: DemographicsProjectionService? = null,
    private val transactionManager: PlatformTransactionManager? = null
) {
    private val logger = LoggerFactory.getLogger(AssessmentService::class.java)
    @Transactional(readOnly = true)
    fun getAssessmentsForUser(user: User): List<AssessmentListItemDto> {
        val assignments = when (user.role) {
            UserRole.STUDENT -> assignmentRepository.findByStudentId(user.id)
            UserRole.TEACHER -> assignmentRepository.findByAssignedByUserId(user.id)
            UserRole.HEAD_COUNSELLOR, UserRole.SYSTEM_ADMIN -> assignmentRepository.findAll()
            else -> emptyList()
        }

        val assignerIds = assignments.map { it.assignedByUserId }.toSet()
        val assignerMap = userRepository.findAllById(assignerIds).associateBy { it.id }
        val scaleMap = scaleRepository.findAll().associateBy { it.batteryCode }

        return assignments.map { assignment ->
            val scale = scaleMap[assignment.batteryCode.value]
            val assignerName = assignerMap[assignment.assignedByUserId]?.name
            assignment.toListItemDto(scale, assignerName)
        }
    }

    @Transactional(readOnly = true)
    fun getAssessmentDetails(id: Long, user: User): AssessmentDetailsDto {
        val assignment = assignmentRepository.findById(id).orElseThrow {
            NotFoundException("Assessment assignment with id $id not found")
        }

        if (user.role == UserRole.STUDENT && assignment.studentId != user.id) {
            throw ForbiddenException("You do not have permission to view this assignment")
        }

        val scale = scaleRepository.findByBatteryCode(assignment.batteryCode.value).orElseThrow {
            NotFoundException("Assessment scale definition not found for ${assignment.batteryCode.value}")
        }
        val assignerName = userRepository.findById(assignment.assignedByUserId).orElse(null)?.name
        
        return scale.toDetailsDto(assignment, assignerName)
    }

    @Transactional(readOnly = true)
    fun getCatalog(): List<AssessmentCatalogItemDto> {
        val settingsMap = scaleSettingRepository.findAll().associateBy { it.batteryCode }
        return scaleRepository.findAll().map { scale ->
            val isEnabled = settingsMap[scale.batteryCode]?.isAvailable ?: true
            scale.toCatalogItemDto().copy(isEnabled = isEnabled)
        }
    }

    @Transactional
    fun toggleScaleAvailability(batteryCode: String, isAvailable: Boolean, adminUser: User): AssessmentCatalogItemDto {
        if (adminUser.role != UserRole.SYSTEM_ADMIN) {
            throw ForbiddenException("Only administrators can manage assessment scale availability")
        }
        val scale = scaleRepository.findByBatteryCode(batteryCode).orElseThrow {
            NotFoundException("Assessment scale definition not found for $batteryCode")
        }
        val entity = scaleSettingRepository.findById(batteryCode).orElseGet {
            com.medicalsystem.backend.entity.AssessmentScaleSettingEntity(batteryCode = batteryCode, isAvailable = true)
        }
        entity.isAvailable = isAvailable
        entity.updatedAt = java.time.Instant.now()
        scaleSettingRepository.save(entity)
        return scale.toCatalogItemDto().copy(isEnabled = isAvailable)
    }

    @Transactional
    fun assignToStudent(request: AssignAssessmentRequest, assigner: User): BatchAssignResultDto {
        if (assigner.role !in listOf(UserRole.TEACHER, UserRole.HEAD_COUNSELLOR, UserRole.SYSTEM_ADMIN)) {
            throw ForbiddenException("Only educators and administrators can assign assessments")
        }

        val settingsMap = scaleSettingRepository.findAll().associateBy { it.batteryCode }
        request.batteryCodes.forEach { batteryCode ->
            if (settingsMap[batteryCode]?.isAvailable == false) {
                throw com.medicalsystem.backend.exception.ValidationException("Assessment scale $batteryCode is currently unavailable")
            }
        }

        val student = studentRepository.findByIdAndVisibleTo(request.studentId, assigner).orElseThrow {
            NotFoundException("Student with id ${request.studentId} not found or not in your visibility scope")
        }

        var assignedCount = 0
        request.batteryCodes.forEach { batteryCode ->
            val existingPending = assignmentRepository.findPendingByStudentIdAndBatteryCode(student.id, batteryCode)
            if (existingPending.isEmpty) {
                val dispatch = AssessmentDispatch.createForIndividuals(
                    batteryCode = BatteryId(batteryCode),
                    dispatcherId = assigner.id,
                    dueDate = request.dueDate
                )
                val savedDispatch = dispatchRepository.save(dispatch)

                val newAssignment = AssessmentAssignment(
                    studentId = student.id,
                    assignedByUserId = assigner.id,
                    batteryCode = BatteryId(batteryCode),
                    dispatchId = savedDispatch.id,
                    status = AssessmentStatus.PENDING,
                    assignedAt = LocalDateTime.now(clock),
                    dueDate = request.dueDate
                )
                val savedAssignment = assignmentRepository.save(newAssignment)
                savedAssignment.initAssignedEvent()
                savedAssignment.getDomainEvents().forEach { domainEventPublisher?.publish(it) }
                savedAssignment.clearDomainEvents()

                savedDispatch.initDispatchedEvent(listOf(student.id))
                savedDispatch.getDomainEvents().forEach { domainEventPublisher?.publish(it) }
                savedDispatch.clearDomainEvents()
                assignedCount++
            }
        }

        return BatchAssignResultDto(
            assignedCount = assignedCount
        )
    }

    @Transactional
    fun assignToCohort(request: AssignCohortAssessmentRequest, assigner: User): BatchAssignResultDto {
        if (assigner.role !in listOf(UserRole.TEACHER, UserRole.HEAD_COUNSELLOR, UserRole.SYSTEM_ADMIN)) {
            throw ForbiddenException("Only educators and administrators can assign assessments")
        }

        val settingsMap = scaleSettingRepository.findAll().associateBy { it.batteryCode }
        request.batteryCodes.forEach { batteryCode ->
            if (settingsMap[batteryCode]?.isAvailable == false) {
                throw com.medicalsystem.backend.exception.ValidationException("Assessment scale $batteryCode is currently unavailable")
            }
        }

        val spec = AssessmentCohortSpecification.buildSpecification(
            request.majorId, request.collegeId, request.academicYear, assigner
        )
        val visibleStudents = studentRepository.findAll(spec)

        if (visibleStudents.isEmpty()) {
            return BatchAssignResultDto(
                assignedCount = 0
            )
        }

        var totalAssigned = 0
        val studentIds = visibleStudents.map { it.id }
        
        request.batteryCodes.forEach { batteryCode ->
            val pendingAssignments = assignmentRepository.findPendingByStudentIdInAndBatteryCode(studentIds, batteryCode)
            val studentsWithPending = pendingAssignments.map { it.studentId }.toSet()
            val targetStudents = visibleStudents.filter { !studentsWithPending.contains(it.id) }
            
            if (targetStudents.isNotEmpty()) {
                val dispatch = AssessmentDispatch.createBatch(
                    batteryCode = BatteryId(batteryCode),
                    dispatcherId = assigner.id,
                    targetCohort = "Cohort (Major: ${request.majorId}, Year: ${request.academicYear})",
                    dueDate = request.dueDate
                )
                val savedDispatch = dispatchRepository.save(dispatch)

                val toSave = targetStudents.map { student ->
                    AssessmentAssignment(
                        studentId = student.id,
                        assignedByUserId = assigner.id,
                        batteryCode = BatteryId(batteryCode),
                        dispatchId = savedDispatch.id,
                        status = AssessmentStatus.PENDING,
                        assignedAt = LocalDateTime.now(clock),
                        dueDate = request.dueDate
                    )
                }
                
                val savedAssignments = assignmentRepository.saveAll(toSave)
                savedAssignments.forEach { saved ->
                    saved.initAssignedEvent()
                    saved.getDomainEvents().forEach { domainEventPublisher?.publish(it) }
                    saved.clearDomainEvents()
                }
                savedDispatch.initDispatchedEvent(toSave.map { it.studentId })
                savedDispatch.getDomainEvents().forEach { domainEventPublisher?.publish(it) }
                savedDispatch.clearDomainEvents()
                totalAssigned += toSave.size
            }
        }

        return BatchAssignResultDto(
            assignedCount = totalAssigned
        )
    }

    fun submitAssessment(
        assignmentId: Long,
        request: SubmitAssessmentRequest,
        currentUser: User
    ): AssessmentSubmissionResponseDto {
        val (response, pendingRiskEvent) = executeInTransaction {
            val assignment = assignmentRepository.findById(assignmentId).orElseThrow {
                NotFoundException("Assessment assignment with id $assignmentId not found")
            }

            if (assignment.studentId != currentUser.id) {
                throw ForbiddenException("You can only submit your own assessments")
            }

            val scale = scaleRepository.findByBatteryCode(assignment.batteryCode.value).orElseThrow {
                NotFoundException("Assessment scale definition not found for ${assignment.batteryCode.value}")
            }
            val isSkippableTrialScale =
                scale.batteryCode.equals(AssessmentScoringEngine.SCALE_BASE7, ignoreCase = true) ||
                    scale.batteryCode.equals(AssessmentScoringEngine.SCALE_POST_SESSION, ignoreCase = true) ||
                    scale.batteryCode.equals(AssessmentScoringEngine.SCALE_EXIT, ignoreCase = true)

            val answersMap: Map<String, Any> = when (val a = request.answers) {
                is Map<*, *> -> a.entries.filter { it.key != null && it.value != null }.associate { it.key.toString() to it.value!! }
                is List<*> -> {
                    val entries = a.mapNotNull { item ->
                        when (item) {
                            is AnswerSubmissionDto -> item.questionId to item.selectedValue
                            is Map<*, *> -> {
                                val qId = (item["questionId"] ?: item["id"])?.toString()
                                val value = item["selectedValue"] ?: item["value"]
                                if (qId != null && value != null) qId to value else null
                            }
                            else -> null
                        }
                    }
                    if (isSkippableTrialScale && entries.size != a.size) {
                        throw com.medicalsystem.backend.exception.ValidationException("Invalid answer entry")
                    }
                    entries.toMap()
                }
                null -> emptyMap()
                else -> {
                    if (isSkippableTrialScale) {
                        throw com.medicalsystem.backend.exception.ValidationException("Invalid answers format")
                    }
                    emptyMap()
                }
            }

            val effectiveAnswersMap = if (isSkippableTrialScale) {
                stripBlankValues(answersMap.filterKeys { !it.startsWith("__note_") })
            } else {
                answersMap
            }

            val allowsEmptySubmission =
                isSkippableTrialScale ||
                    (scale.questions.isNotEmpty() && scale.questions.all { !it.required })
            if (effectiveAnswersMap.isEmpty() && !allowsEmptySubmission) {
                throw com.medicalsystem.backend.exception.ValidationException("answers cannot be empty")
            }

            AssessmentScoringEngine.validateAnswers(scale, answersMap)
            if (isSkippableTrialScale && effectiveAnswersMap.isEmpty()) {
                assignment.skip()
                assignment.completedAt = LocalDateTime.now(clock) // override to use clock
                val savedAssignment = saveAssignmentOrConflict(assignment)
                scaleDraftService?.purgeDraft(assignment.studentId, assignment.batteryCode.value)
                return@executeInTransaction Pair(
                    AssessmentSubmissionResponseDto(
                        success = true,
                        assignmentId = savedAssignment.id ?: assignmentId,
                        totalQuestionsAnswered = 0,
                        completedAt = savedAssignment.completedAt ?: LocalDateTime.now(clock),
                        status = savedAssignment.status.name
                    ),
                    null
                )
            }

            val completedTests = scale.sections.mapNotNull { section ->
                AssessmentScoringEngine.scoreSectionOrNull(assignment.studentId, section, answersMap, assignment.id)
            }

            assignment.complete(
                responses = answersMap,
                completedTests = completedTests
            )
            assignment.completedAt = LocalDateTime.now(clock) // override to use clock

            // saveAndFlush + optimistic @Version on the assignment row guarantees exactly one submit
            // transaction can finalize an assignment; a concurrent loser gets a 409.
            val savedAssignment = saveAssignmentOrConflict(assignment)

            // 1. Purge draft
            scaleDraftService?.purgeDraft(assignment.studentId, assignment.batteryCode.value)

            // 2. Optional projection must not mutate managed entities in this transaction.
            // The separate service waits for commit, then reloads in REQUIRES_NEW.
            demographicsProjectionService?.afterSubmission(assignment.studentId, answersMap)

            // 3. Clinical Risk Evaluation (runs inside transaction so DB state is persisted;
            // risk status change event is deferred until after commit releases conn_1)
            val riskResult = clinicalRiskEvaluator?.evaluateRisk(
                studentId = assignment.studentId,
                answers = answersMap,
                completedTests = completedTests,
                deferRiskEventPublish = true
            )
            if (riskResult != null) {
                savedAssignment.severity = when (riskResult.riskStatus) {
                    RiskStatus.HIGH -> ResultSeverity.HIGH
                    RiskStatus.MEDIUM -> ResultSeverity.MODERATE
                    RiskStatus.LOW -> ResultSeverity.LOW
                }
                saveAssignmentOrConflict(savedAssignment)
            }

            assignment.getDomainEvents().forEach { domainEventPublisher?.publish(it) }
            assignment.clearDomainEvents()

            Pair(
                AssessmentSubmissionResponseDto(
                    success = true,
                    assignmentId = savedAssignment.id ?: assignmentId,
                    totalQuestionsAnswered = answersMap.size,
                    completedAt = savedAssignment.completedAt ?: LocalDateTime.now(clock),
                    status = savedAssignment.status.name
                ),
                riskResult?.pendingRiskStatusChangedEvent
            )
        }

        if (pendingRiskEvent != null) {
            try {
                domainEventPublisher?.publish(pendingRiskEvent)
            } catch (e: Exception) {
                logger.error(
                    "Failed to publish StudentRiskStatusChangedEvent for student {}: {}",
                    pendingRiskEvent.studentId,
                    e.javaClass.simpleName
                )
            }
        }

        return response
    }

    private fun stripBlankValues(answers: Map<String, Any>): Map<String, Any> {
        return answers.filterValues { value ->
            when (value) {
                is String -> value.isNotBlank()
                is Collection<*> -> value.any { it != null && (it !is String || it.isNotBlank()) }
                is Map<*, *> -> value.values.any { it != null && (it !is String || it.isNotBlank()) }
                else -> true
            }
        }
    }

    private fun <T> executeInTransaction(block: () -> T): T {
        val tm = transactionManager ?: return block()
        return TransactionTemplate(tm).execute { block() }!!
    }

    /**
     * Saves the assignment, translating an optimistic-lock (version) conflict — i.e. a concurrent
     * submit that already transitioned the row to COMPLETED — into the same 409 semantics as a
     * sequential resubmit.
     */
    private fun saveAssignmentOrConflict(assignment: com.medicalsystem.backend.model.AssessmentAssignment): com.medicalsystem.backend.model.AssessmentAssignment {
        return try {
            assignmentRepository.save(assignment)
        } catch (e: org.springframework.dao.OptimisticLockingFailureException) {
            throw ConflictException("问卷测评已完成，不可重复提交")
        }
    }

    @Transactional
    fun getDraftForAssignment(assignmentId: Long, currentUser: User): ScaleDraftDto? {
        val assignment = assignmentRepository.findById(assignmentId).orElseThrow {
            NotFoundException("Assessment assignment with id $assignmentId not found")
        }
        if (assignment.studentId != currentUser.id) {
            throw ForbiddenException("You can only access drafts for your own assessments")
        }
        return scaleDraftService?.getDraft(assignment.studentId, assignment.batteryCode.value)
    }

    @Transactional
    fun saveDraftForAssignment(assignmentId: Long, request: SaveDraftRequest, currentUser: User) {
        val assignment = assignmentRepository.findById(assignmentId).orElseThrow {
            NotFoundException("Assessment assignment with id $assignmentId not found")
        }
        if (assignment.studentId != currentUser.id) {
            throw ForbiddenException("You can only save drafts for your own assessments")
        }
        scaleDraftService?.saveDraft(assignment.studentId, assignment.batteryCode.value, request)
    }

    @Transactional
    fun recordProgress(
        assignmentId: Long,
        request: RecordProgressRequest,
        currentUser: User
    ) {
        val assignment = assignmentRepository.findById(assignmentId).orElseThrow {
            NotFoundException("Assessment assignment with id $assignmentId not found")
        }

        assignment.recordProgress(request.answers, currentUser.id)
        assignmentRepository.save(assignment)
        scaleDraftService?.saveDraft(
            assignment.studentId,
            assignment.batteryCode.value,
            SaveDraftRequest(answers = request.answers, updatedAt = System.currentTimeMillis())
        )
    }
}
