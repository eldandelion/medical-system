package com.medicalsystem.backend.dto

import com.medicalsystem.backend.model.AccountStatus

data class DoctorDto(
    val id: Long,
    val name: String,
    val employeeNumber: String = "",
    val departmentId: Long? = null,
    val departmentName: String,
    val hospitalId: Long? = null,
    val hospitalName: String? = null,
    val status: AccountStatus = AccountStatus.ACTIVE,
    val phone: String? = null,
    val email: String = "",
    val activeReferralCount: Int = 0
)
