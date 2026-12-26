package com.medicalsystem.backend.dto

data class TrialIdentityMapRowDto(
    val studyCode: String? = null,
    val aliasDisplay: String? = null,
    val active: Boolean? = null,
    val status: String? = null,
    val trialArm: String? = null,
    val transferOrder: String? = null,
    val baselineBlindToken: String? = null,
    val endpointBlindToken: String? = null,
    val studentId: Long? = null,
    val studentNumber: String? = null,
    val studentName: String? = null,
    val gender: String? = null,
    val college: String? = null,
    val major: String? = null,
    val degreeLevel: String? = null,
    val phone: String? = null,
    val email: String? = null
)

data class TrialIdentityMapExportPayloadDto(
    val generatedAt: String,
    val totalRows: Int,
    val rows: List<TrialIdentityMapRowDto>
)
