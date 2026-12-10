package com.medicalsystem.backend.scheduler

import com.medicalsystem.backend.service.TrialDailyPushService
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/**
 * Nightly dispatch of the trial daily short measure (每日情绪/社交情境短测).
 * Cron and timezone are configurable:
 * - mist.daily-push.cron (default "0 0 20 * * ?")
 * - mist.daily-push.zone (default "Asia/Shanghai")
 */
@Component
class TrialDailyShortMeasureScheduler(
    private val trialDailyPushService: TrialDailyPushService
) {
    private val logger = LoggerFactory.getLogger(TrialDailyShortMeasureScheduler::class.java)

    @Scheduled(
        cron = "\${mist.daily-push.cron:0 0 20 * * ?}",
        zone = "\${mist.daily-push.zone:Asia/Shanghai}"
    )
    @SchedulerLock(name = "trialDailyShortMeasurePushLock", lockAtLeastFor = "PT1M", lockAtMostFor = "PT15M")
    @Transactional
    fun dispatchDailyShortMeasures() {
        logger.info("Trial daily short-measure push starting")
        val summary = trialDailyPushService.runDailyPush()
        logger.info(
            "Trial daily short-measure push finished: pushed={}, skippedAlreadyAssigned={}, skippedOutsideWindow={}, inactiveEnrollments={}",
            summary.pushed, summary.skippedAlreadyAssigned, summary.skippedOutsideWindow, summary.skippedInactive
        )
    }
}
