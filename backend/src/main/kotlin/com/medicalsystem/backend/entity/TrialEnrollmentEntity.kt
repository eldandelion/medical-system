package com.medicalsystem.backend.entity

import com.medicalsystem.backend.model.TrialArm
import jakarta.persistence.*
import java.time.LocalDate

/**
 * Enrollment of a student in the MIST research trial cohort.
 * studyCode is stored as a plain string on purpose: the research module
 * will exist separately and must not be coupled to this layer.
 */
@Entity
@Table(
    name = "trial_enrollments",
    indexes = [
        Index(name = "idx_trial_enrollment_student", columnList = "student_id"),
        Index(name = "idx_trial_enrollment_study", columnList = "study_code")
    ]
)
class TrialEnrollmentEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    /** Students table PK is the user id; kept as a plain Long to avoid a hard FK coupling. */
    @Column(name = "student_id", nullable = false)
    val studentId: Long,

    @Column(name = "study_code", nullable = false, length = 64)
    val studyCode: String,

    @Column(name = "trial_arm", nullable = false)
    @Enumerated(EnumType.STRING)
    val trialArm: TrialArm,

    @Column(name = "start_date", nullable = false)
    val startDate: LocalDate,

    @Column(name = "active", nullable = false)
    var active: Boolean = true
)
