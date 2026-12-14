package com.medicalsystem.backend.scheduler

import com.medicalsystem.backend.service.TrialDailyPushService
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.InjectMocks
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever
import org.springframework.transaction.annotation.Transactional

@ExtendWith(MockitoExtension::class)
class TrialDailyShortMeasureSchedulerTest {

    @Mock
    private lateinit var trialDailyPushService: TrialDailyPushService

    @InjectMocks
    private lateinit var scheduler: TrialDailyShortMeasureScheduler

    @Test
    fun `dispatchDailyShortMeasures delegates to runDailyPush without outer Transactional`() {
        whenever(trialDailyPushService.runDailyPush()).thenReturn(
            TrialDailyPushService.DailyPushSummary(
                pushed = 2,
                skippedAlreadyAssigned = 1,
                skippedOutsideWindow = 1,
                skippedInactive = 0,
                failed = 0
            )
        )

        scheduler.dispatchDailyShortMeasures()

        verify(trialDailyPushService).runDailyPush()
        val method = TrialDailyShortMeasureScheduler::class.java.getDeclaredMethod("dispatchDailyShortMeasures")
        assertFalse(method.isAnnotationPresent(Transactional::class.java))
    }
}
