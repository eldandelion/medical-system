package com.medicalsystem.backend.dto

/**
 * 研究别名层 DTO。注意：任何面向试验侧的 DTO 都不得包含 studentId。
 */
data class ResearchSubjectDto(
    val studyCode: String,
    val aliasDisplay: String,
    val active: Boolean,
    val enrolledAt: java.time.Instant,
    val note: String?
)

data class ResearchEnrollRequest(
    val studentId: Long,
    val note: String? = null
)

data class ResearchResolveResponse(
    val studyCode: String,
    val studentId: Long
)
