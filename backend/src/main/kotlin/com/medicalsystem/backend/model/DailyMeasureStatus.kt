package com.medicalsystem.backend.model

/** Lifecycle status of a trial daily short measure. */
enum class DailyMeasureStatus {
    ASSIGNED,
    COMPLETED,
    SKIPPED
}

/** Reason / state for the DAILY5 derived avoidance percentage. */
enum class DailyAvoidanceReason {
    COMPUTED,
    NO_OPPORTUNITY,
    MISSING
}
