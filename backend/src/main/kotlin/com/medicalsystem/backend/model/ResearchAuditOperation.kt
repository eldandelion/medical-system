package com.medicalsystem.backend.model

/**
 * Audited operations on the research alias / identity-mapping boundary.
 */
enum class ResearchAuditOperation {
    RESOLVE_TO_STUDENT,
    RESOLVE_TO_ALIAS,
    RESOLVE_TO_STUDENT_EXTERNAL,
    EXPORT_IDENTITY_MAP
}
