package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.DoctorDto
import com.medicalsystem.backend.entity.DoctorEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.ResourceNotFoundException
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.ReferralStatus
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.AppointmentRepository
import com.medicalsystem.backend.repository.DoctorRepository
import com.medicalsystem.backend.repository.ReferralJpaRepository
import com.medicalsystem.backend.repository.TrialAdminRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.DayOfWeek
import java.time.ZonedDateTime
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters

@Service
class DoctorService(
    private val appointmentRepository: AppointmentRepository,
    private val doctorRepository: DoctorRepository,
    private val trialAdminRepository: TrialAdminRepository,
    private val userJpaRepository: UserJpaRepository,
    private val referralJpaRepository: ReferralJpaRepository,
    private val clock: Clock = Clock.systemDefaultZone()
) {

    @Transactional(readOnly = true)
    fun getDoctors(currentUser: User, keyword: String? = null, status: AccountStatus? = null): List<DoctorDto> {
        if (currentUser.role != UserRole.TRIAL_ADMIN && currentUser.role != UserRole.SYSTEM_ADMIN) {
            throw ForbiddenException("Only Trial Admins and System Admins can view medical staff")
        }

        val doctors = resolveScopedDoctors(currentUser)
        if (doctors.isEmpty()) return emptyList()

        val doctorIds = doctors.map { it.userId }
        val usersById = userJpaRepository.findAllById(doctorIds).associateBy { it.id }
        val excludedStatuses = ReferralStatus.TERMINAL_STATUSES + ReferralStatus.RECALLED
        val activeCountsByDoctorId = referralJpaRepository
            .countActiveReferralsGroupedByDoctor(doctorIds, excludedStatuses)
            .associate { it.getDoctorId() to it.getReferralCount().toInt() }
        val normalizedKeyword = keyword?.trim()?.lowercase()?.takeIf { it.isNotEmpty() }

        return doctors.mapNotNull { doctor ->
            val user = usersById[doctor.userId] ?: return@mapNotNull null
            if (user.role != UserRole.DOCTOR) return@mapNotNull null
            if (!matchesStatus(user, status) || !matchesKeyword(user, doctor, normalizedKeyword)) {
                return@mapNotNull null
            }
            toDoctorDto(doctor, user, activeCountsByDoctorId[doctor.userId] ?: 0)
        }.sortedBy { it.id }
    }

    private fun resolveScopedDoctors(currentUser: User): List<DoctorEntity> {
        if (currentUser.role != UserRole.TRIAL_ADMIN) {
            return doctorRepository.findAllWithDepartmentAndHospital()
        }
        val trialAdmin = trialAdminRepository.findById(currentUser.id).orElseThrow {
            ResourceNotFoundException("Trial Admin not found for user ${currentUser.id}")
        }
        return doctorRepository.findByDepartmentHospitalId(trialAdmin.hospital.id)
    }

    private fun matchesStatus(user: UserEntity, status: AccountStatus?): Boolean {
        if (status == null) {
            return user.status != AccountStatus.DELETED && user.deletedAt == null
        }
        return if (status == AccountStatus.DELETED) {
            user.status == AccountStatus.DELETED || user.deletedAt != null
        } else {
            user.status == status && user.deletedAt == null
        }
    }

    private fun matchesKeyword(user: UserEntity, doctor: DoctorEntity, normalizedKeyword: String?): Boolean {
        if (normalizedKeyword == null) return true
        val deptName = doctor.department?.name ?: ""
        val hospitalName = doctor.department?.hospital?.name
        return user.name.lowercase().contains(normalizedKeyword) ||
            doctor.employeeNumber.lowercase().contains(normalizedKeyword) ||
            deptName.lowercase().contains(normalizedKeyword) ||
            (hospitalName?.lowercase()?.contains(normalizedKeyword) == true)
    }

    private fun toDoctorDto(doctor: DoctorEntity, user: UserEntity, activeCount: Int): DoctorDto =
        DoctorDto(
            id = doctor.userId,
            name = user.name,
            employeeNumber = doctor.employeeNumber,
            departmentId = doctor.department?.id,
            departmentName = doctor.department?.name ?: "",
            hospitalId = doctor.department?.hospital?.id,
            hospitalName = doctor.department?.hospital?.name,
            status = user.status,
            phone = doctor.phone ?: user.phone,
            email = user.email.value,
            activeReferralCount = activeCount
        )

    fun getOccupiedSlotsForCurrentWeek(doctorId: Long): List<String> {
        val now = ZonedDateTime.now(clock)
        
        val startOfWeek = determineTargetWorkWeekStart(now)
        val endOfWeek = determineTargetWorkWeekEnd(startOfWeek)

        val appointments = appointmentRepository.findActiveAppointmentsForDoctorWithinTimeframe(
            doctorId,
            startOfWeek.toInstant(),
            endOfWeek.toInstant()
        )
        
        return appointments.map { it.appointmentTime.toString() }
    }

    private fun determineTargetWorkWeekStart(now: ZonedDateTime): ZonedDateTime {
        val currentDayOfWeek = now.dayOfWeek
        
        val targetMonday = if (currentDayOfWeek == DayOfWeek.SATURDAY || currentDayOfWeek == DayOfWeek.SUNDAY) {
            now.with(TemporalAdjusters.next(DayOfWeek.MONDAY))
        } else {
            now.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
        }
        
        return targetMonday.truncatedTo(ChronoUnit.DAYS)
    }

    private fun determineTargetWorkWeekEnd(startOfWeek: ZonedDateTime): ZonedDateTime {
        return startOfWeek.plusWeeks(WEEK_OFFSET).minusNanos(NANOS_OFFSET)
    }

    companion object {
        private const val WEEK_OFFSET = 1L
        private const val NANOS_OFFSET = 1L
    }
}
