package com.medicalsystem.backend.config

import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import jakarta.annotation.PostConstruct
import org.springframework.core.io.ClassPathResource
import org.springframework.stereotype.Component

data class ControlNpcTurn(
    val turnNumber: Int = 1,
    val npcName: String = "",
    val npcText: String = ""
)

data class ControlPresetOption(
    val id: String = "",
    val turnNumber: Int = 1,
    val label: String = "",
    val text: String = ""
)

data class ControlRepracticeStep(
    val step: Int = 1,
    val instruction: String = ""
)

data class ControlScriptScenario(
    val dayNumber: Int = 2,
    val practiceNumber: Int = 1,
    val theme: String = "",
    val title: String = "",
    val scenarioContext: String = "",
    val fixedPrompt: String = "",
    val npcTurns: List<ControlNpcTurn> = emptyList(),
    val presetReplyOptions: List<ControlPresetOption> = emptyList(),
    val fixedChecklist: List<String> = emptyList(),
    val repracticeSteps: List<ControlRepracticeStep> = emptyList()
)

data class BehavioralRubricLevel(
    val score: Int = 0,
    val label: String = ""
)

data class BehavioralRubricCriterion(
    val id: String = "",
    val name: String = "",
    val description: String = "",
    val maxScore: Int = 2,
    val levels: List<BehavioralRubricLevel> = emptyList()
)

data class BehavioralRubric(
    val totalMax: Int = 4,
    val criteria: List<BehavioralRubricCriterion> = emptyList()
)

data class BehavioralTaskDefinition(
    val timepoint: String = "",
    val taskKey: String? = null,
    val dayNumber: Int = 1,
    val scenarioCode: String = "",
    val title: String = "",
    val prompt: String = "",
    val turn1FixedNpcReply: String = "",
    val secondPrompt: String? = null,
    val turn2ClosingNpcReply: String = "",
    val legacy: Boolean = false,
    val rubric: BehavioralRubric = BehavioralRubric()
)

data class StaticReadingBlock(
    val type: String = "text",
    val text: String = ""
)

data class StaticReadingPage(
    val pageNumber: Int = 1,
    val blocks: List<StaticReadingBlock> = emptyList()
)

data class StaticReadingSessionSpec(
    val dayNumber: Int = 2,
    val practiceNumber: Int = 1,
    val taskCode: String = "",
    val title: String = "",
    val pageNumbers: List<Int> = emptyList(),
    val instructions: String = "",
    val plannedMinutes: Int = 30,
    val postForm: String = "POST_SESSION",
    val activeDialogue: Boolean = false
)

data class StaticReadingCatalogData(
    val schemaVersion: String = "1.0",
    val protocolVersion: String = "",
    val arm: String = "STATIC_READING",
    val materialVersion: String = "",
    val title: String = "",
    val author: String = "",
    val sourceFile: String = "",
    val sourceSha256: String = "",
    val releaseStatus: String = "",
    val displayNotice: String = "",
    val instructions: String = "",
    val sessions: List<StaticReadingSessionSpec> = emptyList(),
    val pages: List<StaticReadingPage> = emptyList()
)

@Component
class TrialScriptCatalog {
    private val objectMapper: ObjectMapper = jacksonObjectMapper()
    private var controlScriptsByDay: Map<Int, ControlScriptScenario> = emptyMap()
    private var controlScriptsByPractice: Map<Int, ControlScriptScenario> = emptyMap()
    private var behavioralTasksByTimepoint: Map<String, BehavioralTaskDefinition> = emptyMap()
    private var behavioralTasksByKey: Map<String, BehavioralTaskDefinition> = emptyMap()
    private var behavioralTasksByScenarioCode: Map<String, BehavioralTaskDefinition> = emptyMap()
    private var allBehavioralTasksList: List<BehavioralTaskDefinition> = emptyList()
    private var staticReadingCatalog: StaticReadingCatalogData? = null
    private var staticReadingSessionsByDay: Map<Int, StaticReadingSessionSpec> = emptyMap()
    private var staticReadingSessionsByPractice: Map<Int, StaticReadingSessionSpec> = emptyMap()
    private var staticReadingSessionsByTaskCode: Map<String, StaticReadingSessionSpec> = emptyMap()
    private var staticReadingPagesByNumber: Map<Int, StaticReadingPage> = emptyMap()

    @PostConstruct
    fun init() {
        load()
    }

    fun load() {
        val controlResource = ClassPathResource("trial/control_scripts.json")
        if (controlResource.exists()) {
            controlResource.inputStream.use { input ->
                val list: List<ControlScriptScenario> = objectMapper.readValue(
                    input,
                    object : TypeReference<List<ControlScriptScenario>>() {}
                )
                controlScriptsByDay = list.associateBy { it.dayNumber }
                controlScriptsByPractice = list.associateBy { it.practiceNumber }
            }
        }

        val tasksResource = ClassPathResource("trial/behavioral_tasks.json")
        if (tasksResource.exists()) {
            tasksResource.inputStream.use { input ->
                val list: List<BehavioralTaskDefinition> = objectMapper.readValue(
                    input,
                    object : TypeReference<List<BehavioralTaskDefinition>>() {}
                )
                allBehavioralTasksList = list
                val active = list.filter { !it.legacy }
                behavioralTasksByTimepoint = active.associateBy { it.timepoint.trim().uppercase() }
                behavioralTasksByKey = active
                    .filter { !it.taskKey.isNullOrBlank() }
                    .associateBy { it.taskKey!!.trim().uppercase() }
                behavioralTasksByScenarioCode = list.associateBy { it.scenarioCode.trim().uppercase() }
            }
        }

        val readingResource = ClassPathResource("trial/static_reading.json")
        if (readingResource.exists()) {
            readingResource.inputStream.use { input ->
                val data: StaticReadingCatalogData = objectMapper.readValue(
                    input,
                    StaticReadingCatalogData::class.java
                )
                staticReadingCatalog = data
                staticReadingSessionsByDay = data.sessions.associateBy { it.dayNumber }
                staticReadingSessionsByPractice = data.sessions.associateBy { it.practiceNumber }
                staticReadingSessionsByTaskCode = data.sessions.associateBy { it.taskCode.trim().uppercase() }
                staticReadingPagesByNumber = data.pages.associateBy { it.pageNumber }
            }
        }
    }

    fun getStaticReadingCatalog(): StaticReadingCatalogData? {
        if (staticReadingCatalog == null) load()
        return staticReadingCatalog
    }

    fun getStaticReadingSessionByPractice(practiceNumber: Int): StaticReadingSessionSpec? {
        if (staticReadingSessionsByPractice.isEmpty()) load()
        return staticReadingSessionsByPractice[practiceNumber]
    }

    fun getStaticReadingSessionByDay(dayNumber: Int): StaticReadingSessionSpec? {
        if (staticReadingSessionsByDay.isEmpty()) load()
        return staticReadingSessionsByDay[dayNumber]
    }

    fun getStaticReadingSessionByTaskCode(taskCode: String): StaticReadingSessionSpec? {
        if (staticReadingSessionsByTaskCode.isEmpty()) load()
        return staticReadingSessionsByTaskCode[taskCode.trim().uppercase()]
    }

    fun getStaticReadingPages(pageNumbers: List<Int>): List<StaticReadingPage> {
        if (staticReadingPagesByNumber.isEmpty()) load()
        return pageNumbers.mapNotNull { staticReadingPagesByNumber[it] }
    }

    fun getControlScriptByDay(dayNumber: Int): ControlScriptScenario? {
        if (controlScriptsByDay.isEmpty()) load()
        return controlScriptsByDay[dayNumber]
    }

    fun getControlScriptByPractice(practiceNumber: Int): ControlScriptScenario? {
        if (controlScriptsByPractice.isEmpty()) load()
        return controlScriptsByPractice[practiceNumber]
    }

    fun getAllControlScripts(): List<ControlScriptScenario> {
        if (controlScriptsByDay.isEmpty()) load()
        return controlScriptsByDay.values.sortedBy { it.dayNumber }
    }

    fun getBehavioralTask(timepoint: String): BehavioralTaskDefinition? {
        if (behavioralTasksByTimepoint.isEmpty()) load()
        return behavioralTasksByTimepoint[timepoint.trim().uppercase()]
    }

    fun getBehavioralTaskByKey(taskKey: String): BehavioralTaskDefinition? {
        if (behavioralTasksByKey.isEmpty()) load()
        return behavioralTasksByKey[taskKey.trim().uppercase()]
    }

    fun getBehavioralTaskByScenarioCode(scenarioCode: String): BehavioralTaskDefinition? {
        if (behavioralTasksByScenarioCode.isEmpty()) load()
        return behavioralTasksByScenarioCode[scenarioCode.trim().uppercase()]
    }

    fun getAllBehavioralTasks(): List<BehavioralTaskDefinition> {
        if (allBehavioralTasksList.isEmpty()) load()
        return allBehavioralTasksList.sortedBy { it.dayNumber }
    }
}
