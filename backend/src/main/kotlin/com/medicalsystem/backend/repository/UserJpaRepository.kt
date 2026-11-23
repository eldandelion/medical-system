package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.entity.TeacherEntity
import com.medicalsystem.backend.entity.HeadCounsellorEntity
import com.medicalsystem.backend.entity.TrialAdminEntity
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.UserRole
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.stereotype.Repository

@Repository
interface UserJpaRepository : JpaRepository<UserEntity, Long> {
    fun findByName(name: String): UserEntity?
    fun findByEmail(email: com.medicalsystem.backend.model.EmailAddress): UserEntity?
    fun existsByEmail(email: com.medicalsystem.backend.model.EmailAddress): Boolean
    fun findByPhone(phone: String): UserEntity?
    fun existsByPhone(phone: String): Boolean
    fun findTop5ByStatusOrderByIdDesc(status: AccountStatus): List<UserEntity>
    fun findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
        role: UserRole,
        status: AccountStatus
    ): List<UserEntity>
}

@Repository
interface TeacherJpaRepository : JpaRepository<TeacherEntity, Long> {
    fun findByEmployeeNumber(employeeNumber: String): TeacherEntity?
    fun countByCollegeId(collegeId: Long): Long
}

@Repository
interface HeadCounsellorJpaRepository : JpaRepository<HeadCounsellorEntity, Long> {
    fun findByEmployeeNumber(employeeNumber: String): HeadCounsellorEntity?
    fun countByDepartmentId(departmentId: Long): Long
}

@Repository
interface TrialAdminJpaRepository : JpaRepository<TrialAdminEntity, Long> {
    fun findByEmployeeNumber(employeeNumber: String): TrialAdminEntity?
    fun countByHospitalId(hospitalId: Long): Long
}
