package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.StudentDemographicsProfileDto
import com.medicalsystem.backend.dto.StudentProfileResponseDto
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.repository.StudentHealthProfileJpaRepository
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.StudentStaffContactResolver
import org.slf4j.LoggerFactory
import org.springframework.http.ResponseEntity
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/students")
class StudentProfileController(
    private val studentJpaRepository: StudentJpaRepository,
    private val userJpaRepository: UserJpaRepository,
    private val assignmentJpaRepository: AssessmentAssignmentJpaRepository,
    private val studentHealthProfileJpaRepository: StudentHealthProfileJpaRepository,
    private val studentRepository: com.medicalsystem.backend.repository.StudentRepository,
    private val eventPublisher: com.medicalsystem.backend.event.DomainEventPublisher,
    private val studentStaffContactResolver: StudentStaffContactResolver,
    private val transactionManager: PlatformTransactionManager? = null
) {
    private val logger = LoggerFactory.getLogger(StudentProfileController::class.java)

    data class UpdateHealthProfileDto(
        val scidDiagnosis: String?,
        val riskStatus: RiskStatus? = null
    )

    @org.springframework.web.bind.annotation.PutMapping("/{id}/health-profile")
    fun updateHealthProfile(
        @org.springframework.web.bind.annotation.PathVariable id: Long,
        @org.springframework.web.bind.annotation.RequestBody dto: UpdateHealthProfileDto,
        @CurrentUser user: User?
    ): ResponseEntity<Map<String, String>> {
        val currentUser = user ?: throw UnauthorizedException("Unauthorized")
        if (currentUser.role !in listOf(UserRole.DOCTOR, UserRole.HEAD_COUNSELLOR, UserRole.SYSTEM_ADMIN)) {
            throw ForbiddenException("Only doctors and head counsellors can update clinical diagnosis")
        }

        val (responseBody, pendingEvent) = executeInTransaction {
            // Reuse the same scoped policy as student detail reads. Do not reveal
            // whether an out-of-scope student exists, or touch their clinical data.
            if (studentRepository.findByIdAndVisibleTo(id, currentUser).isEmpty) {
                throw ForbiddenException("Student is not visible to this user")
            }
            val profile = studentHealthProfileJpaRepository.findByStudentId(id).orElseGet {
                com.medicalsystem.backend.entity.StudentHealthProfileEntity(studentId = id, riskStatus = RiskStatus.LOW)
            }
            val previousRisk = profile.riskStatus
            dto.scidDiagnosis?.let { profile.scidDiagnosis = it }
            dto.riskStatus?.let { profile.riskStatus = it }
            studentHealthProfileJpaRepository.save(profile)

            val event = if (dto.riskStatus != null && dto.riskStatus != previousRisk) {
                com.medicalsystem.backend.event.StudentRiskStatusChangedEvent(
                    studentId = id,
                    oldStatus = previousRisk,
                    newStatus = dto.riskStatus,
                    notificationsAlreadySent = false
                )
            } else {
                null
            }
            Pair(mapOf("status" to "updated"), event)
        }

        if (pendingEvent != null) {
            try {
                eventPublisher.publish(pendingEvent)
            } catch (e: Exception) {
                logger.error(
                    "Failed to publish StudentRiskStatusChangedEvent for student {}: {}",
                    id,
                    e.javaClass.simpleName
                )
            }
        }
        return ResponseEntity.ok(responseBody)
    }

    private fun <T> executeInTransaction(block: () -> T): T {
        val tm = transactionManager ?: return block()
        return TransactionTemplate(tm).execute { block() }!!
    }

    // Uses a fetch-join query: spring.jpa.open-in-view=false and `major` is a LAZY @ManyToOne,
    // so reading student.major outside a session raised LazyInitializationException (HTTP 500)
    // for freshly registered students.
    @Transactional(readOnly = true)
    @GetMapping("/me/profile")
    fun getMyProfile(@CurrentUser user: User?): ResponseEntity<StudentProfileResponseDto> {
        val currentUser = user ?: throw UnauthorizedException("Unauthorized")
        val student = studentJpaRepository.findWithMajorById(currentUser.id)
            ?: throw NotFoundException("Student profile not found for user ${currentUser.id}")
        val userEntity = userJpaRepository.findById(currentUser.id).orElse(null)

        val assignments = assignmentJpaRepository.findByStudentId(currentUser.id)
        val completedAssignment = assignments.firstOrNull {
            it.batteryCode == "comprehensive_student_intake_survey" && it.status == AssessmentStatus.COMPLETED
        }
        val isSubmitted = completedAssignment != null || student.demographics != null

        val demographicsDto = StudentDemographicsProfileDto(
            isSubmitted = isSubmitted,
            gender = student.demographics?.gender?.name,
            ethnicity = student.demographics?.ethnicity?.name,
            major = student.major.name,
            birthday = student.demographics?.dateOfBirth?.toString(),
            idCardNumber = student.demographics?.idCardNumber,
            email = student.demographics?.email,
            homeAddress = student.demographics?.homeAddress,
            emergencyContact = student.demographics?.emergencyContactName,
            emergencyPhone = student.demographics?.emergencyContactPhone,
            completedAt = completedAssignment?.completedAt?.toString()
        )

        val staffContacts = studentStaffContactResolver.resolveForStudent(student)

        val profile = StudentProfileResponseDto(
            studentNumber = student.studentNumber,
            fullName = student.name,
            phone = userEntity?.phone ?: "",
            registeredAt = student.enrollmentDate.toString(),
            isDemographicsSubmitted = isSubmitted,
            demographics = demographicsDto,
            headCounsellor = staffContacts.headCounsellor,
            assignedTeacher = staffContacts.assignedTeacher
        )

        return ResponseEntity.ok(profile)
    }
}
