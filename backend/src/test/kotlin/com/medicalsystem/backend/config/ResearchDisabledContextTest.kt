package com.medicalsystem.backend.config

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.ApplicationContext
import org.springframework.test.annotation.DirtiesContext

/**
 * F1 回归：research.enabled=false 时应用必须能正常启动。
 *
 * 之前 ExternalRiskEventService/ExternalRiskEventController 无条件构造注入
 * @ConditionalOnProperty(research.enabled) 的 ResearchSubjectService，
 * 导致关闭研究模式时启动即崩。修复后两者与 ResearchSubjectService
 * 使用完全相同的条件注解（同 key、同 matchIfMissing），一起消隐。
 */
@SpringBootTest(
    properties = [
        "research.enabled=false",
        "spring.datasource.url=jdbc:h2:mem:research_disabled_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class ResearchDisabledContextTest {

    @Autowired
    private lateinit var context: ApplicationContext

    @Test
    fun `Given research disabled, When context boots, Then external-risk beans are absent and app starts`() {
        assertFalse(
            context.containsBean("externalRiskEventService"),
            "research.enabled=false 时 ExternalRiskEventService 不应存在"
        )
        assertFalse(
            context.containsBean("externalRiskEventController"),
            "research.enabled=false 时 ExternalRiskEventController 不应存在"
        )
        assertFalse(
            context.containsBean("researchSubjectService"),
            "research.enabled=false 时 ResearchSubjectService 不应存在"
        )
        assertFalse(
            context.containsBean("researchController"),
            "research.enabled=false 时 ResearchController 不应存在"
        )
        assertFalse(
            context.containsBean("trialPracticeLogController"),
            "research.enabled=false 时 TrialPracticeLogController 不应存在"
        )
        assertFalse(
            context.containsBean("trialCandidateService"),
            "research.enabled=false 时 TrialCandidateService 不应存在"
        )
        assertFalse(
            context.containsBean("trialStudentOnboardingController"),
            "research.enabled=false 时 TrialStudentOnboardingController 不应存在"
        )
        assertFalse(
            context.containsBean("mistHttpClient"),
            "research.enabled=false 时 MistHttpClient 不应存在"
        )
        assertFalse(
            context.containsBean("trialSessionService"),
            "research.enabled=false 时 TrialSessionService 不应存在"
        )
        assertFalse(
            context.containsBean("behavioralTaskService"),
            "research.enabled=false 时 BehavioralTaskService 不应存在"
        )
        assertFalse(
            context.containsBean("trialHelpAndAuditService"),
            "research.enabled=false 时 TrialHelpAndAuditService 不应存在"
        )
        assertFalse(
            context.containsBean("trialExportService"),
            "research.enabled=false 时 TrialExportService 不应存在"
        )
        assertFalse(
            context.containsBean("trialSessionController"),
            "research.enabled=false 时 TrialSessionController 不应存在"
        )
        assertFalse(
            context.containsBean("trialStudentBehavioralAndHelpController"),
            "research.enabled=false 时 TrialStudentBehavioralAndHelpController 不应存在"
        )
        assertFalse(
            context.containsBean("trialResearchOperationsController"),
            "research.enabled=false 时 TrialResearchOperationsController 不应存在"
        )
    }
}
