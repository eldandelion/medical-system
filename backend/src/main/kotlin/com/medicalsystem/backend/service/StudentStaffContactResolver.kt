package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.StaffContactDto
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.HeadCounsellorJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

data class ResolvedStaffContacts(
    val headCounsellor: StaffContactDto?,
    val assignedTeacher: StaffContactDto?
)

@Service
class StudentStaffContactResolver(
    private val userJpaRepository: UserJpaRepository,
    private val headCounsellorJpaRepository: HeadCounsellorJpaRepository
) {

    @Transactional(readOnly = true)
    fun resolveForStudent(student: StudentEntity): ResolvedStaffContacts {
        return ResolvedStaffContacts(
            headCounsellor = resolveHeadCounsellor(student),
            assignedTeacher = resolveAssignedTeacher(student)
        )
    }

    private fun resolveHeadCounsellor(student: StudentEntity): StaffContactDto? {
        val activeHeads = userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
            UserRole.HEAD_COUNSELLOR,
            AccountStatus.ACTIVE
        )
        if (activeHeads.isEmpty()) return null

        val studentSchoolId = student.demographics?.school?.id
        val selected = if (studentSchoolId != null) {
            val hcRows = headCounsellorJpaRepository.findAllById(activeHeads.map { it.id })
            val matchedUserIds = hcRows
                .filter { it.schoolId == studentSchoolId }
                .map { it.userId }
                .toSet()
            activeHeads.firstOrNull { it.id in matchedUserIds } ?: activeHeads.first()
        } else {
            activeHeads.first()
        }

        return toContactDto(selected)
    }

    private fun resolveAssignedTeacher(student: StudentEntity): StaffContactDto? {
        val teacherId = student.assignedTeacher?.userId ?: return null
        val teacherUser = userJpaRepository.findById(teacherId).orElse(null) ?: return null
        if (
            teacherUser.status != AccountStatus.ACTIVE ||
            teacherUser.deletedAt != null ||
            teacherUser.role != UserRole.TEACHER
        ) {
            return null
        }
        return toContactDto(teacherUser)
    }

    private fun toContactDto(user: UserEntity): StaffContactDto? {
        val cleanName = user.name.trim().takeIf { it.isNotEmpty() } ?: return null
        val cleanPhone = user.phone?.trim()?.takeIf { it.isNotEmpty() }
        val cleanEmail = user.email.value.trim().takeIf { it.isNotEmpty() }
        return StaffContactDto(
            name = cleanName,
            phone = cleanPhone,
            email = cleanEmail
        )
    }
}
