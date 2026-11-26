package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.DoctorDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.DoctorService
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/doctors")
class DoctorController(
    private val doctorService: DoctorService
) {
    private val allowedRoles = setOf(UserRole.TRIAL_ADMIN, UserRole.SYSTEM_ADMIN)

    private fun requireAuthorizedUser(user: User?): User {
        val currentUser = user ?: throw ForbiddenException("Authorized user not found")
        if (currentUser.role !in allowedRoles) {
            throw ForbiddenException("Only Trial Admins and System Admins can view medical staff")
        }
        return currentUser
    }

    @GetMapping
    fun getAllDoctors(
        @RequestParam(required = false) keyword: String?,
        @RequestParam(required = false) status: AccountStatus?,
        @CurrentUser user: User?
    ): List<DoctorDto> {
        val currentUser = requireAuthorizedUser(user)
        return doctorService.getDoctors(currentUser, keyword, status)
    }

    @GetMapping("/{id}/calendar")
    fun getDoctorCalendar(@PathVariable id: Long): ResponseEntity<Map<String, List<String>>> =
        ResponseEntity.ok(mapOf("occupiedSlots" to doctorService.getOccupiedSlotsForCurrentWeek(id)))
}
