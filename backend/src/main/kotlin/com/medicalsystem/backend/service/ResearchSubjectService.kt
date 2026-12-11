package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.ResearchSubjectDto
import com.medicalsystem.backend.entity.ResearchAccessAuditEntity
import com.medicalsystem.backend.entity.ResearchIdentityMapEntity
import com.medicalsystem.backend.entity.ResearchSubjectEntity
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.ResearchAccessAuditRepository
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * 研究别名身份映射层。
 *
 * 试验侧只与研究别名（aliasDisplay / studyCode）交互；
 * studyCode -> studentId 的解析是独立、受控且必须审计的操作。
 */
@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class ResearchSubjectService(
    private val subjectRepository: ResearchSubjectRepository,
    private val identityMapRepository: ResearchIdentityMapRepository,
    private val auditRepository: ResearchAccessAuditRepository
) {

    companion object {
        /** 允许触发身份解析（resolveToStudent）的角色。 */
        val RESOLVE_ROLES = setOf(UserRole.HEAD_COUNSELLOR, UserRole.TRIAL_ADMIN)

        /** 允许报名（enroll）的角色。 */
        val ENROLL_ROLES = setOf(UserRole.HEAD_COUNSELLOR, UserRole.TRIAL_ADMIN)

        /** 允许查看别名列表（不含身份）的角色。 */
        val LIST_ROLES = setOf(UserRole.TEACHER, UserRole.HEAD_COUNSELLOR, UserRole.TRIAL_ADMIN)

        /** 外部系统操作者在审计日志中的 operatorId 占位。 */
        const val EXTERNAL_OPERATOR_ID = 0L
    }

    /**
     * 报名学生进入试验：分配下一个别名并创建映射行。
     * 幂等：同一 studentId 重复报名返回已有映射，不产生新编号。
     */
    @Transactional
    fun enroll(studentId: Long, note: String? = null): ResearchSubjectDto {
        identityMapRepository.findByStudentId(studentId)?.let { existing ->
            val subject = subjectRepository.findByStudyCode(existing.studyCode)
                ?: throw NotFoundException("研究编号 ${existing.studyCode} 缺少对应的受试者记录")
            return toDto(subject)
        }

        val studyCode = "SUB-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).uppercase()
        val aliasDisplay = nextAliasDisplay()

        val subject = subjectRepository.save(
            ResearchSubjectEntity(studyCode = studyCode, aliasDisplay = aliasDisplay, note = note)
        )
        identityMapRepository.save(ResearchIdentityMapEntity(studyCode = studyCode, studentId = studentId))
        return toDto(subject)
    }

    /**
     * 身份解析（studyCode -> studentId）。每一次调用都写入审计日志。
     */
    @Transactional
    fun resolveToStudent(studyCode: String, operator: User): Long {
        requireRoles(operator, RESOLVE_ROLES, "解析研究编号对应的真实身份")
        val mapping = identityMapRepository.findByStudyCode(studyCode)
            ?: throw NotFoundException("研究编号 $studyCode 无对应身份映射")
        auditRepository.save(
            ResearchAccessAuditEntity(
                operatorId = operator.id,
                operation = "RESOLVE_TO_STUDENT",
                studyCode = studyCode
            )
        )
        return mapping.studentId
    }

    /**
     * 外部系统（MIST）路径的 studyCode -> studentId 解析。
     * 与 resolveToStudent 一样，每一次解析尝试（含失败/未命中）都写入审计日志；
     * 操作者不是内部用户，审计 operatorId 记为 0（EXTERNAL_SYSTEM）。
     * 未命中抛 NotFoundException（UNKNOWN_SUBJECT）。
     */
    @Transactional
    fun resolveToStudentForExternalSystem(studyCode: String): Long {
        auditRepository.save(
            ResearchAccessAuditEntity(
                operatorId = EXTERNAL_OPERATOR_ID,
                operation = "EXTERNAL_RESOLVE_TO_STUDENT",
                studyCode = studyCode
            )
        )
        val mapping = identityMapRepository.findByStudyCode(studyCode)
            ?: throw NotFoundException("UNKNOWN_SUBJECT: 研究编号 $studyCode 无对应身份映射")
        return mapping.studentId
    }

    /**
     * 反向解析（studentId -> 别名），不返回 studyCode 之外的敏感信息。
     */
    @Transactional(readOnly = true)
    fun resolveToAlias(studentId: Long, operator: User): ResearchSubjectDto {
        requireRoles(operator, RESOLVE_ROLES, "解析学生对应的研究别名")
        val mapping = identityMapRepository.findByStudentId(studentId)
            ?: throw NotFoundException("学生 $studentId 未报名试验")
        val subject = subjectRepository.findByStudyCode(mapping.studyCode)
            ?: throw NotFoundException("研究编号 ${mapping.studyCode} 缺少对应的受试者记录")
        return toDto(subject)
    }

    /**
     * 别名视图（供试验仪表盘）：绝不包含 studentId。
     */
    @Transactional(readOnly = true)
    fun listSubjects(): List<ResearchSubjectDto> =
        subjectRepository.findAllByOrderByAliasDisplayAsc().map { toDto(it) }

    private fun nextAliasDisplay(): String {
        val maxSeq = subjectRepository.findAllByOrderByAliasDisplayAsc()
            .asSequence()
            .map { it.aliasDisplay.removePrefix("S-").toIntOrNull() ?: 0 }
            .maxOrNull() ?: 0
        return "S-%03d".format(maxSeq + 1)
    }

    private fun toDto(subject: ResearchSubjectEntity) = ResearchSubjectDto(
        studyCode = subject.studyCode,
        aliasDisplay = subject.aliasDisplay,
        active = subject.active,
        enrolledAt = subject.enrolledAt,
        note = subject.note
    )

    private fun requireRoles(user: User, allowed: Set<UserRole>, action: String) {
        if (user.role !in allowed) {
            throw ForbiddenException("当前角色 ${user.role} 无权执行：$action")
        }
    }
}
