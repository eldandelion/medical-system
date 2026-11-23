package com.medicalsystem.backend.dto

data class StaffContactDto(
    val name: String,
    val phone: String? = null,
    val email: String? = null
)
