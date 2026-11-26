package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.DoctorEntity
import org.springframework.data.jpa.repository.EntityGraph
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query

interface DoctorRepository : JpaRepository<DoctorEntity, Long> {
    fun countByDepartmentHospitalId(hospitalId: Long): Long
    fun countByDepartmentId(departmentId: Long): Long
    fun findByEmployeeNumber(employeeNumber: String): DoctorEntity?

    @EntityGraph(attributePaths = ["department", "department.hospital"])
    fun findByDepartmentHospitalId(hospitalId: Long): List<DoctorEntity>

    @EntityGraph(attributePaths = ["department", "department.hospital"])
    @Query("SELECT d FROM DoctorEntity d")
    fun findAllWithDepartmentAndHospital(): List<DoctorEntity>
}

