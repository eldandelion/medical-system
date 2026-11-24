package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.StudentDto
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.repository.StudentRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.mapper.StudentMapper
import com.medicalsystem.backend.exception.ResourceNotFoundException
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.ValidationException
import org.slf4j.LoggerFactory
import com.medicalsystem.backend.repository.MajorRepository
import com.medicalsystem.backend.repository.StudentHealthProfileRepository
import kotlin.jvm.optionals.getOrNull

@Service
@Transactional(readOnly = true)
class StudentService(
    private val studentRepository: StudentRepository,
    private val majorRepository: MajorRepository,
    private val studentMapper: StudentMapper,
    private val healthProfileRepository: StudentHealthProfileRepository,
    private val eventPublisher: com.medicalsystem.backend.event.DomainEventPublisher,
    private val psychometricSummaryMapper: com.medicalsystem.backend.mapper.PsychometricSummaryMapper,
    private val studentHealthProfileJpaRepository: com.medicalsystem.backend.repository.StudentHealthProfileJpaRepository,
    private val teacherJpaRepository: com.medicalsystem.backend.repository.TeacherJpaRepository
) {
    private val logger = LoggerFactory.getLogger(StudentService::class.java)

    fun fetchAllStudents(user: com.medicalsystem.backend.model.User): List<StudentDto> {
        val students = studentRepository.findVisibleStudentsFor(user)
        val teacherIds = students.mapNotNull { it.assignedTeacherId }.toSet()
        if (teacherIds.isEmpty()) {
            return students.map { studentMapper.toDto(it) }
        }
        val (teacherNameLookup, teacherEmployeeNumberLookup) = resolveTeacherIdentities(teacherIds)
        return students.map { studentMapper.toDto(it, teacherNameLookup, teacherEmployeeNumberLookup) }
    }

    private fun resolveTeacherIdentities(teacherIds: Set<Long>): Pair<Map<Long, String>, Map<Long, String?>> {
        if (teacherIds.isEmpty()) return emptyMap<Long, String>() to emptyMap()
        val identities = teacherJpaRepository.findTeacherIdentitiesByUserIds(teacherIds)
        val nameLookup = identities.associate { it.getUserId() to it.getName() }
        val employeeNumberLookup = identities.associate { it.getUserId() to it.getEmployeeNumber() }
        return nameLookup to employeeNumberLookup
    }

    fun fetchStudentDetails(id: Long, user: com.medicalsystem.backend.model.User): StudentDto {
        val model = studentRepository.findByIdAndVisibleTo(id, user)
            .orElseThrow { com.medicalsystem.backend.exception.StudentNotFoundException(id) }
        val teacherId = model.assignedTeacherId ?: return studentMapper.toDto(model)
        val (teacherNameLookup, teacherEmployeeNumberLookup) = resolveTeacherIdentities(setOf(teacherId))
        return studentMapper.toDto(model, teacherNameLookup, teacherEmployeeNumberLookup)
    }

    @Transactional
    fun registerStudent(dto: StudentDto): StudentDto {
        val majorId = dto.majorId ?: throw ValidationException("majorId must not be null")

        if (studentRepository.existsByStudentNumber(dto.studentNumber)) {
            throw com.medicalsystem.backend.exception.DuplicateStudentException(dto.studentNumber)
        }

        val major = majorRepository.findById(majorId)
            .orElseThrow { ResourceNotFoundException("Major with ID $majorId not found") }

        val model = com.medicalsystem.backend.model.Student(
            id = 0,
            studentNumber = dto.studentNumber,
            name = dto.name,
            major = major,
            enrollmentDate = dto.enrollmentDate,
            riskStatus = dto.riskLevel ?: RiskStatus.LOW,
            demographics = null
        )
        
        val savedModel = studentRepository.save(model)
        savedModel.register(dto.riskLevel?.name)
        savedModel.getDomainEvents().forEach { eventPublisher.publish(it) }
        savedModel.clearDomainEvents()
        
        val healthProfile = com.medicalsystem.backend.model.StudentHealthProfileFactory.createInitialProfile(
            studentId = savedModel.id
        )
        healthProfileRepository.save(healthProfile)
        
        logger.info("Successfully registered student with ID: ${savedModel.id} and number: ${savedModel.studentNumber}")
        
        return studentMapper.toDto(savedModel)
    }

    fun fetchPsychometricSummary(id: Long, user: com.medicalsystem.backend.model.User): com.medicalsystem.backend.dto.PsychometricsSummaryDto {
        val entity = studentRepository.findByIdAndVisibleTo(id, user)
            .orElseThrow {
                logger.error("Student with ID $id not found when fetching psychometrics.")
                com.medicalsystem.backend.exception.StudentNotFoundException(id)
            }
            
        val profile = healthProfileRepository.findByStudentId(id).getOrNull()
            
        return psychometricSummaryMapper.toDto(entity, profile)
    }
}
