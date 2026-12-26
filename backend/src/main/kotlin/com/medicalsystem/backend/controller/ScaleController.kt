package com.medicalsystem.backend.controller

import com.medicalsystem.backend.config.AssessmentCatalogLoader
import com.medicalsystem.backend.dto.*
import com.medicalsystem.backend.entity.AssessmentAssignmentEntity
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.*
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.AssessmentService
import com.medicalsystem.backend.service.ScaleDraftService
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.*
import java.time.LocalDateTime

@RestController
@RequestMapping("/api/scales")
class ScaleController(
    private val catalogLoader: AssessmentCatalogLoader,
    private val assignmentJpaRepository: AssessmentAssignmentJpaRepository,
    private val studentJpaRepository: StudentJpaRepository,
    private val userJpaRepository: UserJpaRepository,
    private val assessmentService: AssessmentService,
    private val scaleDraftService: ScaleDraftService
) {

    @GetMapping
    fun listScales(@CurrentUser user: User?): ResponseEntity<List<ScaleSummaryDto>> {
        val currentUser = user ?: throw UnauthorizedException("Unauthorized")
        val assignments = assignmentJpaRepository.findByStudentId(currentUser.id)
            .filter { it.status != AssessmentStatus.REVOKED }

        if (assignments.isEmpty()) {
            return ResponseEntity.ok(emptyList())
        }

        val groupedAssignments = assignments
            .groupBy { it.batteryCode to it.trialTimepoint }
            .entries
            .sortedWith(
                compareByDescending<Map.Entry<Pair<String, String?>, List<AssessmentAssignmentEntity>>> { (_, list) ->
                    list.any { it.status == AssessmentStatus.PENDING }
                }.thenByDescending { (_, list) ->
                    list.maxOfOrNull { it.assignedAt }
                }
            )

        val summaries = groupedAssignments.mapNotNull { (key, matching) ->
            val (batteryCode, trialTimepoint) = key
            val scale = catalogLoader.getScaleDetail(batteryCode) ?: return@mapNotNull null
            // Prefer an active PENDING assignment (e.g. re-assigned after a prior completion) over older completed rows.
            val assignment = matching.filter { it.status == AssessmentStatus.PENDING }
                .maxByOrNull { it.assignedAt }
                ?: matching.maxByOrNull { it.assignedAt }

            val (status, answeredCount, percentage) = when {
                assignment?.status == AssessmentStatus.SKIPPED -> Triple("SKIPPED", 0, 0)
                assignment?.status == AssessmentStatus.COMPLETED -> {
                    Triple("COMPLETED", scale.questions.size, 100)
                }
                else -> {
                    val draft = scaleDraftService.getDraft(currentUser.id, batteryCode)
                    val nonEmptyCount = draft?.answers?.values?.count { v ->
                        when (v) {
                            is Collection<*> -> v.isNotEmpty()
                            else -> v.toString().isNotBlank()
                        }
                    } ?: 0
                    if (nonEmptyCount > 0) {
                        val pct = ((nonEmptyCount.toDouble() / scale.questions.size.coerceAtLeast(1)) * 100).toInt().coerceAtMost(100)
                        Triple("IN_PROGRESS", nonEmptyCount, pct)
                    } else {
                        Triple("NOT_STARTED", 0, 0)
                    }
                }
            }

            ScaleSummaryDto(
                code = scale.code,
                title = scale.title,
                subtitle = scale.subtitle,
                description = scale.description ?: "",
                questionCount = scale.questions.size,
                estimatedMinutes = scale.estimatedMinutes,
                status = status,
                answeredCount = answeredCount,
                completionPercentage = percentage,
                trialTimepoint = trialTimepoint
            )
        }

        return ResponseEntity.ok(summaries)
    }

    @GetMapping("/{code}")
    fun getScaleDetail(
        @PathVariable code: String,
        @CurrentUser user: User?
    ): ResponseEntity<AssessmentScale> {
        user ?: throw UnauthorizedException("Unauthorized")
        val scale = catalogLoader.getScaleDetail(code)
            ?: throw NotFoundException("Scale $code not found")
        return ResponseEntity.ok(scale)
    }

    @PostMapping("/{code}/submit")
    fun submitScale(
        @PathVariable code: String,
        @RequestBody request: SubmitScaleRequest,
        @CurrentUser user: User?
    ): ResponseEntity<SubmitScaleResponse> {
        val currentUser = user ?: throw UnauthorizedException("Unauthorized")
        var assignment = assignmentJpaRepository.findByStudentId(currentUser.id)
            .filter { it.batteryCode == code && it.status == AssessmentStatus.PENDING }
            .maxByOrNull { it.assignedAt }

        if (assignment == null) {
            val completed = assignmentJpaRepository.findByStudentId(currentUser.id)
                .firstOrNull {
                    it.batteryCode == code && (it.status == AssessmentStatus.COMPLETED || it.status == AssessmentStatus.SKIPPED)
                }
            if (completed != null) {
                // Consistent with POST /api/assessments/{id}/submit: a completed assignment must
                // not silently accept (and drop) new answers — surface 409 instead of 200.
                throw ConflictException("问卷测评已完成，不可重复提交")
            }

            val student = studentJpaRepository.findById(currentUser.id).orElseThrow {
                NotFoundException("Student not found for id ${currentUser.id}")
            }
            val userEntity = userJpaRepository.findById(currentUser.id).orElseThrow {
                NotFoundException("User not found for id ${currentUser.id}")
            }
            val newAssignment = AssessmentAssignmentEntity(
                student = student,
                assignedByUser = userEntity,
                batteryCode = code,
                status = AssessmentStatus.PENDING,
                assignedAt = LocalDateTime.now()
            )
            assignment = assignmentJpaRepository.save(newAssignment)
        }

        val submitReq = SubmitAssessmentRequest(answers = request.answers)
        val submission = assessmentService.submitAssessment(assignment.id!!, submitReq, currentUser)

        return ResponseEntity.ok(
            SubmitScaleResponse(
                scaleCode = code,
                status = submission.status,
                completedAt = submission.completedAt.toString()
            )
        )
    }

    @GetMapping("/{code}/submission")
    fun getSubmission(
        @PathVariable code: String,
        @RequestParam(required = false) timepoint: String? = null,
        @CurrentUser user: User?
    ): ResponseEntity<Map<String, Any>> {
        val currentUser = user ?: throw UnauthorizedException("Unauthorized")
        val assignment = assignmentJpaRepository.findByStudentId(currentUser.id)
            .filter {
                it.batteryCode == code &&
                    it.status == AssessmentStatus.COMPLETED &&
                    (timepoint == null || it.trialTimepoint == timepoint)
            }
            .maxByOrNull { it.completedAt ?: it.assignedAt }
            ?: return ResponseEntity.notFound().build()

        val parsedAnswers: Map<String, Any> = assignment.answersJson?.takeIf { it.isNotBlank() }?.let { json ->
            try {
                com.fasterxml.jackson.databind.ObjectMapper().readValue(
                    json,
                    object : com.fasterxml.jackson.core.type.TypeReference<Map<String, Any>>() {}
                )
            } catch (_: Exception) {
                emptyMap()
            }
        } ?: emptyMap()

        return ResponseEntity.ok(
            buildMap {
                put("scaleCode", code)
                put("status", "COMPLETED")
                put("completedAt", assignment.completedAt?.toString() ?: LocalDateTime.now().toString())
                put("answers", parsedAnswers)
                assignment.trialTimepoint?.let { put("trialTimepoint", it) }
            }
        )
    }

    @GetMapping("/{code}/draft")
    fun getDraft(
        @PathVariable code: String,
        @CurrentUser user: User?
    ): ResponseEntity<ScaleDraftDto> {
        val currentUser = user ?: throw UnauthorizedException("Unauthorized")
        val draft = scaleDraftService.getDraft(currentUser.id, code)
            ?: return ResponseEntity.noContent().build()

        return ResponseEntity.ok(draft)
    }

    @PutMapping("/{code}/draft")
    fun saveDraft(
        @PathVariable code: String,
        @RequestBody request: SaveDraftRequest,
        @CurrentUser user: User?
    ): ResponseEntity<Void> {
        val currentUser = user ?: throw UnauthorizedException("Unauthorized")
        scaleDraftService.saveDraft(currentUser.id, code, request)
        return ResponseEntity.noContent().build()
    }

    @DeleteMapping("/{code}/draft")
    fun deleteDraft(
        @PathVariable code: String,
        @CurrentUser user: User?
    ): ResponseEntity<Void> {
        val currentUser = user ?: throw UnauthorizedException("Unauthorized")
        scaleDraftService.purgeDraft(currentUser.id, code)
        return ResponseEntity.noContent().build()
    }
}
