package com.medicalsystem.backend.entity

import com.medicalsystem.backend.exception.ValidationException
import jakarta.persistence.*
import java.time.LocalDate
import java.time.LocalDateTime

/** 人工支持类别：技术支持 / 专业支持 / 其他 */
enum class SupportCategory { TECHNICAL, PROFESSIONAL, OTHER }

/**
 * 人工支持联系日志：研究者记录对某名学生投入的人工支持分钟数
 * （W-01 额外支持分钟数按人核算），由 staffId 记录经手人。
 */
@Entity
@Table(name = "support_contact_logs")
class SupportContactLogEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    @Column(name = "study_code", nullable = false, length = 64)
    val studyCode: String,

    @Column(name = "contact_date", nullable = false)
    val contactDate: LocalDate,

    /** 支持分钟数，>= 0 */
    @Column(name = "minutes", nullable = false)
    val minutes: Int,

    @Enumerated(EnumType.STRING)
    @Column(name = "category", nullable = false, length = 16)
    val category: SupportCategory,

    @Column(name = "note", length = 1024)
    val note: String? = null,

    /** 记录人（经手工作人员）的 user id */
    @Column(name = "staff_id", nullable = false)
    val staffId: Long,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: LocalDateTime = LocalDateTime.now()
) {
    init {
        if (minutes < 0) throw ValidationException("minutes must be >= 0")
    }
}
