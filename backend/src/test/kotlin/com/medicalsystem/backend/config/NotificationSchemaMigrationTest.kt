package com.medicalsystem.backend.config

import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.model.PsychometricTestType
import org.junit.jupiter.api.Test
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
}
