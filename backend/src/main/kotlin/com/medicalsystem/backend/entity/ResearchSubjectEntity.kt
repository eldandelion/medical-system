package com.medicalsystem.backend.entity

import jakarta.persistence.*
import java.time.Instant

/**
 * Research subject entity (study-code / alias dimension).
 *
 * Per trial protocol ("separate study codes from identity mappings"):
 * this entity only stores studyCode, numeric aliasSeq, and aliasDisplay;
 * the mapping to studentId lives exclusively in ResearchIdentityMapEntity
 * and is only accessed via audited resolution methods in ResearchSubjectService.
 */
@Entity
@Table(name = "research_subjects")
class ResearchSubjectEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,

    @Column(name = "study_code", unique = true, nullable = false, length = 40)
    val studyCode: String,

    @Column(name = "alias_seq", unique = true, nullable = false)
    val aliasSeq: Int,

    @Column(name = "alias_display", unique = true, nullable = false, length = 20)
    var aliasDisplay: String,

    @Column(nullable = false)
    var active: Boolean = true,

    @Column(name = "enrolled_at", nullable = false)
    val enrolledAt: Instant = Instant.now(),

    @Column(length = 255)
    var note: String? = null
)
