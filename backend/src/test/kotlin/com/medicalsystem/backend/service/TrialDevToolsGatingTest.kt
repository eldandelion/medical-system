package com.medicalsystem.backend.service

import com.medicalsystem.backend.controller.TrialDevToolsController
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.BehavioralBlindRatingJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.NotificationJpaRepository
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.ScaleDraftJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.TrialPracticeSessionJpaRepository
import com.medicalsystem.backend.repository.TrialRandomizationSlotJpaRepository
import com.medicalsystem.backend.repository.TrialReadingEventJpaRepository
import com.medicalsystem.backend.repository.TrialSessionReportJpaRepository
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

class TrialDevToolsGatingTest {

    @Configuration
    open class MockRepositoriesConfig {
        @Bean open fun studentRepository(): StudentJpaRepository = mock(StudentJpaRepository::class.java)
        @Bean open fun enrollmentRepository(): TrialEnrollmentJpaRepository = mock(TrialEnrollmentJpaRepository::class.java)
        @Bean open fun candidateRepository(): TrialCandidateJpaRepository = mock(TrialCandidateJpaRepository::class.java)
        @Bean open fun slotRepository(): TrialRandomizationSlotJpaRepository = mock(TrialRandomizationSlotJpaRepository::class.java)
        @Bean open fun practiceSessionRepository(): TrialPracticeSessionJpaRepository = mock(TrialPracticeSessionJpaRepository::class.java)
        @Bean open fun readingEventRepository(): TrialReadingEventJpaRepository = mock(TrialReadingEventJpaRepository::class.java)
        @Bean open fun sessionReportRepository(): TrialSessionReportJpaRepository = mock(TrialSessionReportJpaRepository::class.java)
        @Bean open fun practiceSessionLogRepository(): PracticeSessionLogJpaRepository = mock(PracticeSessionLogJpaRepository::class.java)
        @Bean open fun dailyShortMeasureRepository(): DailyShortMeasureJpaRepository = mock(DailyShortMeasureJpaRepository::class.java)
        @Bean open fun behavioralTaskRepository(): BehavioralTaskJpaRepository = mock(BehavioralTaskJpaRepository::class.java)
        @Bean open fun behavioralBlindRatingRepository(): BehavioralBlindRatingJpaRepository = mock(BehavioralBlindRatingJpaRepository::class.java)
        @Bean open fun assignmentRepository(): AssessmentAssignmentJpaRepository = mock(AssessmentAssignmentJpaRepository::class.java)
        @Bean open fun scaleDraftRepository(): ScaleDraftJpaRepository = mock(ScaleDraftJpaRepository::class.java)
        @Bean open fun notificationRepository(): NotificationJpaRepository = mock(NotificationJpaRepository::class.java)
        @Bean open fun researchIdentityMapRepository(): ResearchIdentityMapRepository = mock(ResearchIdentityMapRepository::class.java)
        @Bean open fun researchSubjectRepository(): ResearchSubjectRepository = mock(ResearchSubjectRepository::class.java)
    }

    private val contextRunner = ApplicationContextRunner()
        .withUserConfiguration(
            MockRepositoriesConfig::class.java,
            TrialDevToolsService::class.java,
            TrialDevToolsController::class.java
        )

    @Test
    fun `beans are absent when trial dev-tools property is unset`() {
        contextRunner.run { context ->
            assertFalse(context.containsBean("trialDevToolsService"))
            assertFalse(context.containsBean("trialDevToolsController"))
        }
    }

    @Test
    fun `beans are absent when trial dev-tools property is false`() {
        contextRunner
            .withPropertyValues("trial.dev-tools.enabled=false")
            .run { context ->
                assertFalse(context.containsBean("trialDevToolsService"))
                assertFalse(context.containsBean("trialDevToolsController"))
            }
    }

    @Test
    fun `beans are present when trial dev-tools property is true`() {
        contextRunner
            .withPropertyValues("trial.dev-tools.enabled=true")
            .run { context ->
                assertTrue(context.containsBean("trialDevToolsService"))
                assertTrue(context.containsBean("trialDevToolsController"))
            }
    }
}
