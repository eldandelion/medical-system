package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.ResearchEnrollRequest
import com.medicalsystem.backend.dto.ResearchResolveResponse
import com.medicalsystem.backend.dto.ResearchSubjectDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.ResearchSubjectService
import jakarta.validation.Valid
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.*

/**
 * Research alias layer endpoints (/api/research).
 *
 * Listing and enrollment expose aliases only; identity resolution is restricted
 * to [ResearchSubjectService.RESOLVE_ROLES] and durably audited server-side.
 */
@RestController
@RequestMapping("/api/research")
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class ResearchController(
    private val researchSubjectService: ResearchSubjectService
) {

    @PostMapping("/subjects")
    fun enroll(
        @Valid @RequestBody request: ResearchEnrollRequest,
        @CurrentUser user: User?
    ): ResponseEntity<ResearchSubjectDto> {
        requireRole(user, ResearchSubjectService.ENROLL_ROLES)
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(researchSubjectService.enroll(request.studentId, request.note))
    }

    @GetMapping("/subjects")
    fun listSubjects(@CurrentUser user: User?): ResponseEntity<List<ResearchSubjectDto>> {
        requireRole(user, ResearchSubjectService.LIST_ROLES)
        return ResponseEntity.ok(researchSubjectService.listSubjects())
    }

    @GetMapping("/resolve/{studyCode}")
    fun resolve(
        @PathVariable studyCode: String,
        @CurrentUser user: User?
    ): ResponseEntity<ResearchResolveResponse> {
        val currentUser = requireRole(user, ResearchSubjectService.RESOLVE_ROLES)
        val normalizedStudyCode = ResearchSubjectService.normalizeStudyCode(studyCode)
        val studentId = researchSubjectService.resolveToStudent(normalizedStudyCode, currentUser)
        return ResponseEntity.ok(ResearchResolveResponse(studyCode = normalizedStudyCode, studentId = studentId))
    }

    private fun requireRole(user: User?, allowed: Set<UserRole>): User {
        val currentUser = user ?: throw UnauthorizedException(ResearchSubjectService.ERROR_UNAUTHORIZED)
        if (currentUser.role !in allowed) {
            throw ForbiddenException(ResearchSubjectService.ERROR_ACCESS_DENIED)
        }
        return currentUser
    }
}
