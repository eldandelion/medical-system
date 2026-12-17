import json
import unittest
from pathlib import Path

import build_mist as builder
import mist_runtime as runtime
from data import data as source_scenes


FEEDBACK = {
    "is_success": True,
    "justification": "用户用平和语气邀请对方一起处理这件事。",
    "strategy_name": "落到行动",
    "strategy_description": "给出具体的下一步。",
    "example_sentence": "我们一起把下次的汇报分工确定下来，您看行吗？",
}


def envelope(payload):
    return runtime.dumps({"choices": [{"finish_reason": "stop", "message": {"content": runtime.dumps(payload)}}]})


def role_result(state, classification="High_Skill", intensity=2, row=None):
    _, _, category = runtime.resistance(state, classification, intensity)
    strategy_id = next(iter(runtime.STRATEGIES[category]))
    row = row or {}
    return {
        "user_strategy": classification,
        "intensity": intensity,
        "strategy_id": strategy_id,
        "bot": row.get("bot", "好，我们先把手头的事实和各自负责的工作过一遍。"),
        "user_tom": {name: row.get(f"user_{name}", "推断") for name in runtime.TOM_FIELDS},
        "npc_tom": {name: row.get(f"bot_{name}", "当前状态") for name in runtime.TOM_FIELDS},
    }


def report_result(scene):
    return {
        "strengths": ["关注事实", "能表达诉求", "愿意讨论下一步"],
        "dimensions": [{
            "dimension": name, "score": 7, "justification": "出现具体行为。", "suggestion": "补充一个例子。",
        } for name in runtime.dimension_names(scene)],
    }


class MistTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog = builder.load_catalog()
        cls.graph = builder.build(cls.catalog)["workflow"]["graph"]
        cls.nodes = {node["id"]: node["data"] for node in cls.graph["nodes"]}
        for name, id_ in (("prepare_node", builder.PREPARE), ("finish_node", builder.FINISH)):
            namespace = {}
            exec(compile(cls.nodes[id_]["code"], name, "exec"), namespace)
            setattr(cls, name, staticmethod(namespace["main"]))

    def setUp(self):
        self.title = "职场功劳争夺战"
        self.query = "陈卓，方便一起复盘这次项目的分工吗？"
        self.state = {}
        self.history = []

    def run_mode(self, custom, payload, title=None, status=200):
        request = self.prepare_node(custom, title or self.title, self.query, self.state, self.history)
        if request["call_model"] == "no":
            return json.loads(request["answer"])
        result = self.finish_node(status, envelope(payload), request["context"], self.state, self.history, self.query)
        if result["write"] != "none":
            self.state = result["state"]
        if result["write"] == "turn":
            self.history.append(result["turn"])
        return json.loads(result["answer"])

    def test_three_modes_and_completion(self):
        for turn, (score, stage) in enumerate(zip((6, 4, 2, 0), (2, 3, 4, 5)), 1):
            reply = self.run_mode(1, role_result(self.state))
            self.assertEqual((reply["轮次"], self.state["score"]), (turn, score))
            self.assertNotIn("score", reply)
            feedback = self.run_mode(2, FEEDBACK)
            self.assertEqual(feedback["current_stage"], stage)
            self.assertEqual(self.run_mode(2, None), feedback)
            self.assertEqual(len(self.history), turn)
        self.assertEqual(feedback["goal_content"], "完成")
        report = self.run_mode(3, report_result(self.catalog[self.title]))
        self.assertEqual(len(report), 5)
        self.assertEqual(report[1]["score"], 7)
        self.assertEqual(self.run_mode(3, None), report)
        self.assertEqual(self.run_mode(1, None)["error"], "session_finished")
        self.assertEqual(self.run_mode(2, None)["error"], "session_finished")

    def test_progress_requires_judgment_and_score(self):
        self.run_mode(1, role_result(self.state, "Low_Skill", 1))
        self.assertEqual(self.run_mode(2, FEEDBACK)["current_stage"], 1)
        self.run_mode(1, role_result(self.state))
        answer = self.run_mode(2, {**FEEDBACK, "is_success": False})
        self.assertEqual((answer["current_stage"], answer["score"]), (1, 7))
        self.run_mode(1, role_result(self.state))
        answer = self.run_mode(2, {**FEEDBACK, "is_success": False})
        self.assertEqual((answer["current_stage"], answer["score"], self.state["score"]), (1, 7, 5))

    def test_streak_triggers_on_third_round_and_resets_on_high_skill(self):
        self.run_mode(1, role_result(self.state))
        for classification, intensity, score, streak in (
            ("Neutral", 0, 6, 1), ("Low_Skill", 1, 7, 2), ("Neutral", 0, 9, 0),
            ("Neutral", 0, 9, 1), ("Neutral", 0, 9, 2), ("High_Skill", 1, 8, 0),
        ):
            self.run_mode(1, role_result(self.state, classification, intensity))
            self.assertEqual((self.state["score"], self.state["streak"]), (score, streak))

    def test_invalid_outputs_do_not_change_state(self):
        self.assertEqual(self.run_mode(2, None)["error"], "no_dialogue")
        self.assertEqual(self.run_mode(3, None)["error"], "no_dialogue")
        self.assertEqual(self.run_mode(4, None)["error"], "invalid_custom")
        self.assertEqual(self.run_mode(1, None, title="不存在")["error"], "unknown_scenario")
        self.assertEqual(self.run_mode(1, None, status=429)["error"], "model_request_failed")
        self.assertEqual(self.run_mode(1, {**role_result(self.state), "strategy_id": "HR_01"})["error"], "invalid_model_output")
        self.assertEqual((self.state, self.history), ({}, []))
        self.run_mode(1, role_result(self.state))
        self.assertEqual(self.run_mode(1, None, title="深夜游戏噪音冲突")["error"], "scenario_changed")
        self.assertEqual(self.run_mode(2, {**FEEDBACK, "is_success": "maybe"})["error"], "invalid_model_output")
        bad_report = report_result(self.catalog[self.title])
        bad_report["dimensions"][0]["score"] = 100
        self.assertEqual(self.run_mode(3, bad_report)["error"], "invalid_model_output")
        self.assertEqual(len(self.history), 1)
        self.assertEqual(self.state["stage"], 1)
        self.assertNotIn("report", self.state)

    def test_equivalent_model_json_formats_are_normalized(self):
        request = self.prepare_node(1, self.title, self.query, self.state, self.history)
        role = {**role_result(self.state), "intensity": "2", "strategy_id": "mr-01. 进取型博弈"}
        fenced = "```json\n" + runtime.dumps(role) + "\n```"
        body = runtime.dumps({"choices": [{"finish_reason": "stop", "message": {"content": fenced}}]})
        response = self.finish_node(200, body, request["context"], self.state, self.history, self.query)
        self.assertEqual(response["write"], "turn")
        self.assertEqual(response["state"]["strategy_id"], "MR_01")
        self.state, self.history = response["state"], [response["turn"]]
        self.assertEqual(self.run_mode(2, {**FEEDBACK, "is_success": "True"})["current_stage"], 2)
        report = report_result(self.catalog[self.title])
        report["dimensions"][0]["score"] = "7"
        self.assertEqual(self.run_mode(3, report)[1]["score"], 7)

    def test_catalog_normalization_and_transport(self):
        self.assertEqual(len(source_scenes), 28)
        self.assertEqual(list(self.catalog), [scene["scenario_info"]["title"] for scene in source_scenes])
        inactive_title = "未收录的测试场景"
        self.assertEqual(self.run_mode(1, None, title=inactive_title)["error"], "unknown_scenario")
        rubrics = builder.normalize_rubrics({
            "sub_goal_judge_01": "阶段一\n\nsub_goal_judge_02: 阶段二\nsub_goal_judge_03: 阶段三\nsub_goal_judge_04: 阶段四",
        })
        self.assertEqual(rubrics["sub_goal_judge_01"], "阶段一")
        self.assertEqual(rubrics["sub_goal_judge_04"], "阶段四")
        debt_rubrics = self.catalog["借钱后迟迟不还的朋友"]["sub_goal_judge"]
        self.assertIn("落实还款行动", debt_rubrics["sub_goal_judge_04"])
        request = self.prepare_node(1, self.title, self.query, {}, [])
        body = json.loads(request["payload"])
        self.assertEqual(body["model"], "deepseek-v4.1-flash-1017")
        self.assertEqual(body["reasoning_effort"], "none")
        self.assertEqual(body["response_format"], {"type": "json_object"})
        transport = self.nodes[builder.MODEL]
        self.assertEqual(transport["url"], "https://axonhub.ai-role.cn/v1/chat/completions")
        self.assertTrue(transport["ssl_verify"])
        self.assertEqual(transport["authorization"]["config"]["api_key"], "{{#env.AXONHUB_API_KEY#}}")

    def test_historical_turns_keep_wire_fields_and_history_shape(self):
        count_sessions = count_turns = count_empty_sessions = 0
        paths = sorted((Path(__file__).resolve().parent / "blog").rglob("*.json"))
        if not paths:
            self.skipTest("Optional historical mist/blog archive not present in repo")
        for path in paths:
            for session in json.loads(path.read_text(encoding="utf-8"))["sessions"]:
                count_sessions += 1
                title = session["scenario_title"]
                self.assertIn(title, self.catalog)
                self.assertEqual(len(session["full_conversation"]), len(session["dialogues"]))
                self.state, self.history = {}, []
                for turn, row in zip(session["full_conversation"], session["dialogues"]):
                    count_turns += 1
                    self.query = row["user_message"]
                    role = role_result(self.state, row["user_strategy"], 0 if row["user_strategy"] == "Neutral" else 1, row)
                    output = self.run_mode(1, role, title)
                    coach = self.run_mode(2, {"is_success": False, **{key: row[key] for key in runtime.FEEDBACK_FIELDS}}, title)
                    self.assertEqual(self.history[-1], turn)
                    self.assertEqual(set(output) | set(coach), set(row))
                if not self.history:
                    count_empty_sessions += 1
                    self.assertEqual(self.run_mode(3, None, title)["error"], "no_dialogue")
                    continue
                snapshot = json.loads(self.prepare_node(3, title, "生成总结", self.state, self.history)["payload"])
                self.assertEqual(json.loads(snapshot["messages"][1]["content"])["full_conversation"], session["full_conversation"])
                self.assertEqual(len(self.run_mode(3, report_result(self.catalog[title]), title)), 5)
        self.assertEqual((count_sessions, count_turns, count_empty_sessions), (75, 468, 16))


if __name__ == "__main__":
    unittest.main()
