package com.medicalsystem.backend.config

import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.model.PsychometricTestType
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.contains
import org.mockito.kotlin.any
import org.mockito.kotlin.eq
import org.mockito.kotlin.mock
import org.mockito.kotlin.never
import org.mockito.kotlin.times
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever
import org.springframework.boot.ApplicationArguments
import org.springframework.jdbc.core.JdbcTemplate

class NotificationSchemaMigrationTest {

    private val jdbcTemplate: JdbcTemplate = mock()
    private val migration = NotificationSchemaMigration(jdbcTemplate)
    private val args: ApplicationArguments = mock()

    private fun rows(vararg pairs: Pair<String, String>): MutableList<MutableMap<String, Any?>> =
        pairs.mapTo(mutableListOf()) { (name, clause) ->
            mutableMapOf<String, Any?>("CONSTRAINT_NAME" to name, "CHECK_CLAUSE" to clause)
        }

    private fun columnRows(dataType: String, columnType: String): MutableList<MutableMap<String, Any?>> =
        mutableListOf(
            mutableMapOf<String, Any?>("DATA_TYPE" to dataType, "COLUMN_TYPE" to columnType)
        )

    @Test
    fun `drops stale enum CHECK constraints for notifications and psychometric test types`() {
        val latestActionType = NotificationActionType.entries.maxOf { it.code }
        val latestTestTypeClause = "(`test_type` in (1,${PsychometricTestType.entries.size}))"

        whenever(jdbcTemplate.queryForList(any<String>(), eq("notifications"))).thenReturn(
            rows(
                "notifications_chk_1" to "(`action_type` in (0,1,2))",
                "notifications_chk_2" to "(`message_code` in (1,2))",
                "notifications_chk_3" to "(`action_type` in (0,1,${latestActionType}))"
            )
        )
        whenever(jdbcTemplate.queryForList(any<String>(), eq("psychometric_tests"))).thenReturn(
            rows(
                "psychometric_tests_chk_1" to "(`test_type` in (1,2,3,4,5,6,7,8,9,10,11,12,13))",
                "psychometric_tests_chk_2" to "(`score` >= 0)",
                "psychometric_tests_chk_latest" to latestTestTypeClause
            )
        )

        migration.run(args)

        verify(jdbcTemplate).execute("ALTER TABLE `notifications` DROP CHECK `notifications_chk_1`")
        verify(jdbcTemplate).execute("ALTER TABLE `notifications` DROP CHECK `notifications_chk_2`")
        verify(jdbcTemplate).execute("ALTER TABLE `psychometric_tests` DROP CHECK `psychometric_tests_chk_1`")
        verify(jdbcTemplate, never()).execute("ALTER TABLE `notifications` DROP CHECK `notifications_chk_3`")
        verify(jdbcTemplate, never()).execute("ALTER TABLE `psychometric_tests` DROP CHECK `psychometric_tests_chk_2`")
        verify(jdbcTemplate, never()).execute("ALTER TABLE `psychometric_tests` DROP CHECK `psychometric_tests_chk_latest`")
    }

    @Test
    fun `continues to other tables when one information_schema query fails`() {
        whenever(jdbcTemplate.queryForList(any<String>(), eq("notifications")))
            .thenThrow(RuntimeException("information_schema.CHECK_CONSTRAINTS missing"))
        whenever(jdbcTemplate.queryForList(any<String>(), eq("psychometric_tests"))).thenReturn(
            rows("psychometric_tests_chk_1" to "(`test_type` in (1,2,3))")
        )

        migration.run(args)

        verify(jdbcTemplate, times(2)).queryForList(any<String>(), eq("notifications"))
        verify(jdbcTemplate).queryForList(any<String>(), eq("psychometric_tests"))
        verify(jdbcTemplate).execute("ALTER TABLE `psychometric_tests` DROP CHECK `psychometric_tests_chk_1`")
    }

    @Test
    fun `drops stale CHECK constraints for practice_session_logs source and assessment_assignments status`() {
        val maxStatusOrdinal = AssessmentStatus.entries.maxOf { it.ordinal }

        whenever(jdbcTemplate.queryForList(any<String>(), eq("practice_session_logs"))).thenReturn(
            rows(
                "practice_session_logs_chk_stale" to "(`source` in (_utf8mb4'MIST',_utf8mb4'MANUAL'))",
                "practice_session_logs_chk_current" to "(`source` in (_utf8mb4'MIST',_utf8mb4'MANUAL',_utf8mb4'READING'))"
            )
        )
        whenever(jdbcTemplate.queryForList(any<String>(), eq("assessment_assignments"))).thenReturn(
            rows(
                "assessment_assignments_chk_stale" to "(`status` between 0 and 3)",
                "assessment_assignments_chk_current" to "(`status` between 0 and $maxStatusOrdinal)"
            )
        )

        migration.run(args)

        verify(jdbcTemplate).execute("ALTER TABLE `practice_session_logs` DROP CHECK `practice_session_logs_chk_stale`")
        verify(jdbcTemplate, never()).execute("ALTER TABLE `practice_session_logs` DROP CHECK `practice_session_logs_chk_current`")
        verify(jdbcTemplate).execute("ALTER TABLE `assessment_assignments` DROP CHECK `assessment_assignments_chk_stale`")
        verify(jdbcTemplate, never()).execute("ALTER TABLE `assessment_assignments` DROP CHECK `assessment_assignments_chk_current`")
    }

    @Test
    fun `widens MySQL ENUM practice_session_logs source column when READING is missing`() {
        whenever(
            jdbcTemplate.queryForList(
                contains("information_schema.COLUMNS"),
                eq("practice_session_logs"),
                eq("source")
            )
        ).thenReturn(columnRows("enum", "enum('MIST','MANUAL')"))

        migration.run(args)

        verify(jdbcTemplate).execute(
            "ALTER TABLE `practice_session_logs` MODIFY COLUMN `source` VARCHAR(16) NOT NULL"
        )
    }

    @Test
    fun `leaves practice_session_logs source column untouched when ENUM already includes READING or is VARCHAR`() {
        whenever(
            jdbcTemplate.queryForList(
                contains("information_schema.COLUMNS"),
                eq("practice_session_logs"),
                eq("source")
            )
        ).thenReturn(columnRows("enum", "enum('MIST','MANUAL','READING')"))

        migration.run(args)

        verify(jdbcTemplate, never()).execute(
            "ALTER TABLE `practice_session_logs` MODIFY COLUMN `source` VARCHAR(16) NOT NULL"
        )
    }

    @Test
    fun `alters practice_session_logs effective_turns and repractice_count to NULL when NOT NULL`() {
        whenever(
            jdbcTemplate.queryForList(
                contains("IS_NULLABLE"),
                eq("practice_session_logs"),
                eq("effective_turns")
            )
        ).thenReturn(
            mutableListOf(mutableMapOf<String, Any?>("IS_NULLABLE" to "NO", "COLUMN_TYPE" to "int"))
        )
        whenever(
            jdbcTemplate.queryForList(
                contains("IS_NULLABLE"),
                eq("practice_session_logs"),
                eq("repractice_count")
            )
        ).thenReturn(
            mutableListOf(mutableMapOf<String, Any?>("IS_NULLABLE" to "NO", "COLUMN_TYPE" to "int"))
        )

        migration.run(args)

        verify(jdbcTemplate).execute(
            "ALTER TABLE `practice_session_logs` MODIFY COLUMN `effective_turns` INT NULL"
        )
        verify(jdbcTemplate).execute(
            "ALTER TABLE `practice_session_logs` MODIFY COLUMN `repractice_count` INT NULL"
        )
    }

    @Test
    fun `leaves practice_session_logs effective_turns and repractice_count untouched when already nullable`() {
        whenever(
            jdbcTemplate.queryForList(
                contains("IS_NULLABLE"),
                eq("practice_session_logs"),
                eq("effective_turns")
            )
        ).thenReturn(
            mutableListOf(mutableMapOf<String, Any?>("IS_NULLABLE" to "YES", "COLUMN_TYPE" to "int"))
        )
        whenever(
            jdbcTemplate.queryForList(
                contains("IS_NULLABLE"),
                eq("practice_session_logs"),
                eq("repractice_count")
            )
        ).thenReturn(
            mutableListOf(mutableMapOf<String, Any?>("IS_NULLABLE" to "YES", "COLUMN_TYPE" to "int"))
        )

        migration.run(args)

        verify(jdbcTemplate, never()).execute(
            "ALTER TABLE `practice_session_logs` MODIFY COLUMN `effective_turns` INT NULL"
        )
        verify(jdbcTemplate, never()).execute(
            "ALTER TABLE `practice_session_logs` MODIFY COLUMN `repractice_count` INT NULL"
        )
    }
}
