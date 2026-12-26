package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.StudentEntity
import org.springframework.data.jpa.repository.EntityGraph
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.JpaSpecificationExecutor
import org.springframework.data.jpa.repository.Query
import org.springframework.stereotype.Repository

interface TeacherStudentCountProjection {
    fun getTeacherId(): Long
    fun getStudentCount(): Long
}

@Repository
interface StudentJpaRepository : JpaRepository<StudentEntity, Long>, JpaSpecificationExecutor<StudentEntity> {
    fun existsByStudentNumber(studentNumber: String): Boolean
    @Query("SELECT COUNT(s) FROM StudentEntity s WHERE s.id <> :studentId AND s.demographics.idCardNumber = :idCard")
    fun countOthersByIdCardNumber(studentId: Long, idCard: String): Long
    fun findByStudentNumber(studentNumber: String): StudentEntity?
    fun findByMajorCollegeId(collegeId: Long): List<StudentEntity>
    fun countByMajorId(majorId: Long): Long
    fun countByDemographicsEthnicityId(ethnicityId: Long): Long
    fun countByDemographicsSchoolId(schoolId: Long): Long
    fun countByDegreeLevelId(degreeLevelId: Long): Long

    // Fetch every LAZY reference read by student profile endpoints in one query (`open-in-view=false`).
    @EntityGraph(
        attributePaths = [
            "major",
            "major.college",
            "demographics.ethnicity",
            "demographics.school",
            "assignedTeacher"
        ]
    )
    fun findWithMajorById(id: Long): StudentEntity?

    @EntityGraph(attributePaths = ["major", "major.college", "degreeLevel"])
    fun findAllWithIdentityByIdIn(ids: Collection<Long>): List<StudentEntity>

    @EntityGraph(attributePaths = ["major", "demographics.ethnicity", "assignedTeacher"])
    fun findByAssignedTeacherUserId(teacherId: Long): List<StudentEntity>

    @Query(
        """
        SELECT s.assignedTeacher.userId AS teacherId, COUNT(s) AS studentCount
        FROM StudentEntity s
        WHERE s.assignedTeacher IS NOT NULL
        GROUP BY s.assignedTeacher.userId
        """
    )
    fun countAssignedStudentsGroupedByTeacher(): List<TeacherStudentCountProjection>

    @Query("SELECT s.studentNumber FROM StudentEntity s")
    fun findAllStudentNumbers(): Set<String>
}
