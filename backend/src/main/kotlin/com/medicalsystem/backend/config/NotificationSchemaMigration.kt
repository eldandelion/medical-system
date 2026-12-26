package com.medicalsystem.backend.config

import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.PsychometricTestType
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component

/**
 * Drops stale Hibernate-generated CHECK constraints on enum columns in existing MySQL schemas
 * when new enum values are introduced, because `spring.jpa.hibernate.ddl-auto=update` does not
 * alter existing CHECK constraints. Also widens legacy MySQL ENUM columns when new values are
 * missing and relaxes legacy NOT NULL constraints on columns that became nullable.
 * Covers `notifications.message_code`, `notifications.action_type`,
 * `psychometric_tests.test_type`, `practice_session_logs.source`,
 * `practice_session_logs.effective_turns`, `practice_session_logs.repractice_count`,
 * and `assessment_assignments.status`.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
class NotificationSchemaMigration(
    private val jdbcTemplate: JdbcTemplate
) : ApplicationRunner {

    private val logger = LoggerFactory.getLogger(NotificationSchemaMigration::class.java)

    private data class EnumCheckSpec(val table: String, val column: String, val latestValue: String)
    private data class EnumColumnSpec(
        val table: String,
        val column: String,
        val requiredValue: String,
        val varcharDefinition: String
    )
    private data class NullableColumnSpec(
        val table: String,
        val column: String,
        val nullableDefinition: String
    )

    private val enumChecks = listOf(
        EnumCheckSpec("notifications", "message_code", NotificationMessageCode.entries.maxOf { it.code }.toString()),
        EnumCheckSpec("notifications", "action_type", NotificationActionType.entries.maxOf { it.code }.toString()),
        // PsychometricTestTypeConverter stores ordinal + 1
        EnumCheckSpec("psychometric_tests", "test_type", PsychometricTestType.entries.size.toString()),
        // PracticeSessionLogEntity.source uses EnumType.STRING
        EnumCheckSpec("practice_session_logs", "source", PracticeLogSource.READING.name),
        // AssessmentAssignmentEntity.status stores 0-based ordinal (SKIPPED = 4)
        EnumCheckSpec("assessment_assignments", "status", AssessmentStatus.entries.maxOf { it.ordinal }.toString())
    )

    private val enumColumns = listOf(
        EnumColumnSpec("practice_session_logs", "source", PracticeLogSource.READING.name, "VARCHAR(16) NOT NULL")
    )

    private val nullableColumns = listOf(
        NullableColumnSpec("practice_session_logs", "effective_turns", "INT NULL"),
        NullableColumnSpec("practice_session_logs", "repractice_count", "INT NULL")
    )

    override fun run(args: ApplicationArguments) {
        dropStaleCheckConstraints()
        widenLegacyEnumColumns()
        relaxLegacyNotNullColumns()
    }

    private fun dropStaleCheckConstraints() {
        for (spec in enumChecks) {
            try {
                val constraints = jdbcTemplate.queryForList(
                    """
                    SELECT tc.CONSTRAINT_NAME, cc.CHECK_CLAUSE
                    FROM information_schema.TABLE_CONSTRAINTS tc
                    JOIN information_schema.CHECK_CONSTRAINTS cc
                      ON tc.CONSTRAINT_SCHEMA = cc.CONSTRAINT_SCHEMA
                     AND tc.CONSTRAINT_NAME = cc.CONSTRAINT_NAME
                    WHERE tc.TABLE_SCHEMA = DATABASE()
                      AND tc.TABLE_NAME = ?
                      AND tc.CONSTRAINT_TYPE = 'CHECK'
                    """.trimIndent(),
                    spec.table
                )

                for (row in constraints) {
                    val name = row["CONSTRAINT_NAME"]?.toString() ?: continue
                    val clause = row["CHECK_CLAUSE"]?.toString() ?: continue
                    if (clause.contains(spec.column) && !clause.contains(spec.latestValue)) {
                        logger.info(
                            "Dropping stale MySQL CHECK constraint '{}' on {}: {}",
                            name, spec.table, clause
                        )
                        jdbcTemplate.execute("ALTER TABLE `${spec.table}` DROP CHECK `$name`")
                    }
                }
            } catch (e: Exception) {
                // H2 or databases without MySQL information_schema.CHECK_CONSTRAINTS are unaffected
                logger.debug("Skipping MySQL check-constraint migration for {}: {}", spec.table, e.message)
            }
        }
    }

    private fun widenLegacyEnumColumns() {
        for (spec in enumColumns) {
            try {
                val columns = jdbcTemplate.queryForList(
                    """
                    SELECT DATA_TYPE, COLUMN_TYPE
                    FROM information_schema.COLUMNS
                    WHERE TABLE_SCHEMA = DATABASE()
                      AND TABLE_NAME = ?
                      AND COLUMN_NAME = ?
                    """.trimIndent(),
                    spec.table,
                    spec.column
                )

                for (row in columns) {
                    val dataType = row["DATA_TYPE"]?.toString() ?: continue
                    val columnType = row["COLUMN_TYPE"]?.toString() ?: continue
                    if (dataType.equals("enum", ignoreCase = true) && !columnType.contains("'${spec.requiredValue}'")) {
                        logger.info(
                            "Widening legacy MySQL ENUM column {}.{} ({}) to {}",
                            spec.table, spec.column, columnType, spec.varcharDefinition
                        )
                        jdbcTemplate.execute(
                            "ALTER TABLE `${spec.table}` MODIFY COLUMN `${spec.column}` ${spec.varcharDefinition}"
                        )
                    }
                }
            } catch (e: Exception) {
                logger.debug("Skipping MySQL enum-column migration for {}.{}: {}", spec.table, spec.column, e.message)
            }
        }
    }

    private fun relaxLegacyNotNullColumns() {
        for (spec in nullableColumns) {
            try {
                val columns = jdbcTemplate.queryForList(
                    """
                    SELECT IS_NULLABLE, COLUMN_TYPE
                    FROM information_schema.COLUMNS
                    WHERE TABLE_SCHEMA = DATABASE()
                      AND TABLE_NAME = ?
                      AND COLUMN_NAME = ?
                    """.trimIndent(),
                    spec.table,
                    spec.column
                )

                for (row in columns) {
                    val isNullable = row["IS_NULLABLE"]?.toString() ?: continue
                    val columnType = row["COLUMN_TYPE"]?.toString() ?: continue
                    if (isNullable.equals("NO", ignoreCase = true)) {
                        logger.info(
                            "Relaxing legacy MySQL NOT NULL column {}.{} ({}) to {}",
                            spec.table, spec.column, columnType, spec.nullableDefinition
                        )
                        jdbcTemplate.execute(
                            "ALTER TABLE `${spec.table}` MODIFY COLUMN `${spec.column}` ${spec.nullableDefinition}"
                        )
                    }
                }
            } catch (e: Exception) {
                logger.debug("Skipping MySQL nullable-column migration for {}.{}: {}", spec.table, spec.column, e.message)
            }
        }
    }
}
