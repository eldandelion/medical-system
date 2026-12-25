import json
import os
import re
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest import mock

import httpx
from fastapi.testclient import TestClient

from build_mist import load_catalog
from mist_runtime import (
    BASE_URL, EMOTIONS, FEEDBACK_FIELDS, MODEL, PROMPT_VERSION, STRATEGIES, THINKING_EFFORT, TOM_FIELDS, dumps,
)
from mist_service import (
    ApiError, AxonHub, build_parser, create_app, dialogue_stage, main, resolve_axonhub_key, resolve_llm_stage_timeout,
)
from mist_store import SessionStore, WriteConflict
from mist_workflow_prompts import ROLE_NODES, STAGE_NODES, load_workflow_prompts, stage_judge_payload
from test_mist import FEEDBACK, envelope, report_result, role_result


class MistServiceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog = load_catalog()
        cls.workflow_prompts = load_workflow_prompts()

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "mist.sqlite3"
        self.store = SessionStore(self.path)
        self.calls = []
        self.payloads = []
        self.upstream_failure = False
        self.strategy_overrides = []
        self.reply_overrides = []
        self.response_formats = []
        self.upstream_streams = []
        self.title = "职场功劳争夺战"
        upstream = httpx.Client(transport=httpx.MockTransport(self.handle_model))
        self.addCleanup(upstream.close)
        self.model = AxonHub(upstream, "upstream-test-token")
        self.client = TestClient(create_app(self.model, self.store, self.catalog, api_key="api-test-token"))
        self.addCleanup(self.client.close)
        self.headers = {"Authorization": "Bearer api-test-token"}

    def handle_model(self, request):
        self.assertEqual(str(request.url), f"{BASE_URL}/chat/completions")
        self.assertEqual(request.headers["authorization"], "Bearer upstream-test-token")
        payload = json.loads(request.content)
        self.payloads.append(payload)
        self.assertEqual(payload["model"], MODEL)
        self.assertEqual(payload["reasoning_effort"], THINKING_EFFORT)
        self.upstream_streams.append(payload["stream"])
        prompt = payload["messages"][0]["content"]
        name = next((node for node in (*ROLE_NODES, STAGE_NODES[0], "feedback", "LLM 11")
                     if prompt.startswith(self.prompt_prefix(node))), None)
        self.assertIsNotNone(name)
        if name != "LLM 11":
            self.assertEqual(payload["response_format"], {"type": "json_object"})
        self.calls.append(name)
        if self.upstream_failure:
            return httpx.Response(503, json={"error": "temporary"})
        role = role_result({})
        if name == "LLM Perception":
            data = {f"user_{key}": value for key, value in role["user_tom"].items()}
        elif name == "strategy_class":
            data = {"user_strategy_sort": role["user_strategy"]}
        elif name == "LLM Reflection":
            data = {"updated_self_tom": role["npc_tom"], "adherence_score": 6}
        elif name == "LLM 15":
            selected = re.search(r"(?m)^(?:HR|MR|LR)_[0-9]{2}\..*$", prompt)
            self.assertIsNotNone(selected)
            data = {"strategy": selected[0]}
            if self.strategy_overrides:
                data.update(self.strategy_overrides.pop(0))
        elif name == "LLM mouth":
            data = {"response_text": role["bot"]}
            if self.reply_overrides:
                data.update(self.reply_overrides.pop(0))
        elif name == STAGE_NODES[0]:
            data = {key: FEEDBACK[key] for key in ("is_success", "justification")}
        elif name == "feedback":
            data = {key: FEEDBACK[key] for key in FEEDBACK_FIELDS}
        else:
            self.assertEqual(name, "LLM 11")
            self.assertNotIn("response_format", payload)
            report = report_result(self.catalog[self.title])
            strengths = {f"strengths_{index:02}": value for index, value in enumerate(report["strengths"], 1)}
            data = [strengths, report["dimensions"][0], *report["dimensions"]]
            data[-1]["score"] = "80/100"
        response_format = self.response_formats.pop(0) if self.response_formats else "json"
        if response_format == "invalid_output":
            return httpx.Response(200, content=envelope({}))
        if response_format == "markup":
            return httpx.Response(200, headers={"Content-Type": "text/html"}, text="<html>Gateway error</html>")
        if response_format == "sse":
            content = dumps(data)
            midpoint = len(content) // 2
            chunks = [
                {"choices": [{"index": 0, "delta": {"content": part}, "finish_reason": None}]}
                for part in (content[:midpoint], content[midpoint:])
            ]
            chunks.append({"choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]})
            body = "".join(f"data: {dumps(chunk)}\n\n" for chunk in chunks) + "data: [DONE]\n\n"
            return httpx.Response(200, headers={"Content-Type": "text/event-stream; charset=utf-8"}, text=body)
        return httpx.Response(200, content=envelope(data))

    def prompt_prefix(self, node):
        return self.workflow_prompts[node]["prompt_template"][0]["text"].split("{{#", 1)[0]

    def post(self, custom, conversation="", *, query=None, key=None, user="tester", **kwargs):
        inputs = {"Custom": custom}
        if not conversation:
            inputs["title"] = self.title
        message = {"inputs": inputs, "conversation_id": conversation, "user": user, **kwargs}
        if query is not None:
            message["query"] = query
        headers = {**self.headers, **({"Idempotency-Key": key} if key else {})}
        return self.client.post("/v1/chat-messages", json=message, headers=headers)

    def test_http_agent_lifecycle_and_persistence(self):
        first = self.post(1, query="我们一起复盘这次汇报，您方便吗？")
        self.assertEqual(first.status_code, 200)
        first = first.json()
        conversation = first["conversation_id"]
        self.assertEqual(json.loads(first["answer"]), first["data"])
        self.assertEqual(first["data"]["轮次"], 1)
        self.assertNotIn("score", first["data"])

        # A newly constructed API instance uses the existing SQLite session.
        restarted = SessionStore(self.path)
        with TestClient(create_app(self.model, restarted, self.catalog)) as client:
            result = client.post("/v1/chat-messages", json={
                "inputs": {"Custom": 2}, "conversation_id": conversation, "user": "tester",
            })
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["data"]["current_stage"], 2)
        self.assertEqual(result.json()["data"]["score"], 6)
        self.assertEqual(self.post(2, conversation).json()["data"], result.json()["data"])
        report = self.post(3, conversation, response_mode="streaming")
        self.assertEqual(report.status_code, 200)
        self.assertIn("text/event-stream", report.headers["content-type"])
        message, end = [json.loads(line[6:]) for line in report.text.splitlines() if line.startswith("data: ")]
        self.assertEqual((message["event"], end["event"], len(message["data"])), ("message", "message_end", 5))
        self.assertEqual(message["data"][-1]["score"], 8)
        self.assertEqual(self.post(3, conversation).json()["data"], message["data"])
        self.assertEqual(self.post(1, conversation, query="再谈谈？").json()["code"], "session_finished")
        self.assertEqual(self.calls, [*ROLE_NODES, STAGE_NODES[0], "feedback", "LLM 11"])
        scene = self.catalog[self.title]
        turn = {"轮次": 1, "user": first["data"]["user_message"], "bot": first["data"]["bot"]}
        common = {
            "conversation.title": self.title,
            "conversation.scenario_description": scene["scenario_info"]["description"],
            "conversation.name": scene["llm_character_info"]["name"],
            "conversation.last_history": dumps([turn]),
            "conversation.llm_response": turn["bot"],
        }
        profile = scene["llm_character_info"]
        role = role_result({})
        role_values = {
            **common, "sys.query": turn["user"], "conversation.last_history": "[]",
            **{f"conversation.{key}": scene["scenario_info"][key] for key in ("time", "location")},
            **{f"conversation.{key}": profile[key] for key in ("role", "personality", "llm_goal", "private_knowledge")},
            **{f"conversation.{key}": profile["initial_tom"][key] for key in TOM_FIELDS},
            **{f"conversation.user_{key}": "" for key in TOM_FIELDS},
            "conversation.strategy": "", "conversation.emotion_space": EMOTIONS,
        }
        self.assert_original_prompt(self.payloads[0], "LLM Perception", role_values)
        self.assert_original_prompt(self.payloads[1], "strategy_class", role_values)
        self.assert_original_prompt(self.payloads[2], "LLM Reflection", {
            **role_values, "conversation.score": "8",
            **{f"llm.structured_output.user_{key}": role["user_tom"][key] for key in TOM_FIELDS},
            "1765461971934.structured_output.user_strategy_sort": "High_Skill",
        })
        self.assert_original_prompt(self.payloads[3], "LLM 15", {
            **role_values, "1763965569284.main_strategy": "\n".join(STRATEGIES["Ambivalence"].values()),
        })
        self.assert_original_prompt(self.payloads[4], "LLM mouth", {
            **role_values,
            **{f"conversation.{key}": role["npc_tom"][key] for key in TOM_FIELDS},
            "conversation.strategy": first["data"]["strategy"],
        })
        self.assert_original_prompt(self.payloads[5], STAGE_NODES[0], {
            **common, "sys.query": turn["user"],
            "conversation.sub_goal_01": scene["sub_goal"]["sub_goal_01"],
            "conversation.sub_goal_judge_01": scene["sub_goal_judge"]["sub_goal_judge_01"],
        })
        self.assert_original_prompt(self.payloads[6], "feedback", {
            **common, "conversation.goal_content": scene["sub_goal"]["sub_goal_02"],
        })
        self.assert_original_prompt(self.payloads[7], "LLM 11", {
            **common, "conversation.user_goal": scene["user_goal"],
            "conversation.dimensions": scene["dimensions"], "conversation.dimensions_judge": scene["dimensions_judge"],
            "conversation.conversation_history": dumps([{"轮次": 1, "user_message": turn["user"], "bot_message": turn["bot"]}]),
        })

    def assert_original_prompt(self, payload, name, values):
        node = self.workflow_prompts[name]
        expected = []
        for message in node["prompt_template"]:
            text = message["text"]
            for key, value in values.items():
                text = text.replace("{{#" + key + "#}}", value)
            expected.append({"role": message["role"], "content": text})
        self.assertEqual(payload["messages"], expected)
        self.assertEqual(payload["temperature"], node["model"]["completion_params"]["temperature"])
        self.assertEqual(payload["top_p"], node["model"]["completion_params"]["top_p"])

    def test_selects_original_judge_for_each_stage(self):
        scene = self.catalog[self.title]
        history = [{"轮次": 1, "user": "测试发言", "bot": "测试回应"}]
        for stage, node in enumerate(STAGE_NODES, 1):
            with self.subTest(stage=stage):
                payload = json.loads(stage_judge_payload(self.workflow_prompts, scene, stage, history))
                self.assert_original_prompt(payload, node, {
                    "conversation.title": self.title,
                    "conversation.scenario_description": scene["scenario_info"]["description"],
                    "conversation.name": scene["llm_character_info"]["name"],
                    "conversation.last_history": dumps(history),
                    "conversation.llm_response": history[0]["bot"],
                    "sys.query": history[0]["user"],
                    f"conversation.sub_goal_{stage:02}": scene["sub_goal"][f"sub_goal_{stage:02}"],
                    f"conversation.sub_goal_judge_{stage:02}": scene["sub_goal_judge"][f"sub_goal_judge_{stage:02}"],
                })

    def test_feedback_retry_preserves_template_and_failed_advice_does_not_advance(self):
        conversation = self.post(1, query="方便聊聊这次汇报吗？").json()["conversation_id"]
        self.response_formats = ["json", "invalid_output", "invalid_output"]
        failed = self.post(2, conversation)
        self.assertEqual((failed.status_code, failed.json()["code"]), (502, "invalid_model_output"))
        first, retry = self.payloads[-2:]
        self.assertTrue(first["messages"][0]["content"].startswith(self.prompt_prefix("feedback")))
        self.assertEqual(first["messages"], retry["messages"])
        session = self.store.load(conversation, "tester")
        self.assertEqual((session.revision, session.state["stage"]), (1, 1))
        self.assertEqual(self.post(2, conversation).json()["data"]["current_stage"], 2)

    def test_failed_request_and_retry_key(self):
        self.upstream_failure = True
        failed = self.post(1, query="我们聊聊这次汇报。", key="turn-1")
        self.assertEqual((failed.status_code, failed.json()["code"]), (502, "model_request_failed"))
        self.upstream_failure = False
        committed = self.post(1, query="我们聊聊这次汇报。", key="turn-1").json()
        legacy_data = {**committed["data"], "score": 6}
        legacy_response = {**committed, "data": legacy_data, "answer": dumps(legacy_data)}
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE completed_requests SET response = ?", (dumps(legacy_response),))
        replay = self.post(1, query="我们聊聊这次汇报。", key="turn-1").json()
        self.assertEqual(committed, replay)
        # 2 calls on the initial transient 503 (attempt 1 + 1 retry) + 5 dialogue stage calls; replay adds 0.
        self.assertEqual(len(self.calls), 7)
        mismatch = self.post(1, query="新的一轮。", key="turn-1")
        self.assertEqual((mismatch.status_code, mismatch.json()["code"]), (409, "idempotency_conflict"))
        session = self.store.load(committed["conversation_id"], "tester")
        self.assertEqual((session.revision, len(session.history)), (1, 1))
        with self.assertRaises(WriteConflict):
            self.store.save(session, session.state, session.history, {}, "", "")
            self.store.save(session, {"discard": True}, [], {}, "", "")
        self.assertEqual(len(self.store.load(session.conversation_id, "tester").history), 1)

    def test_retry_is_limited_to_failed_phase_and_partial_turn_is_not_saved(self):
        self.strategy_overrides = [{"strategy": "HR_01"}]
        reply = self.post(1, query="先聊聊工作分工吧。").json()
        self.assertEqual(reply["data"]["轮次"], 1)
        self.assertEqual(self.calls, [*ROLE_NODES[:4], "LLM 15", "LLM mouth"])
        self.assertEqual(self.payloads[3]["messages"], self.payloads[4]["messages"])

        self.reply_overrides = [{"response_text": ""}, {"response_text": ""}]
        session_id = reply["conversation_id"]
        failed = self.post(1, session_id, query="再明确一下流程。")
        self.assertEqual((failed.status_code, failed.json()["code"]), (502, "invalid_model_output"))
        self.assertEqual(len(self.calls), 12)
        self.assertEqual(self.calls[-2:], ["LLM mouth", "LLM mouth"])
        session = self.store.load(session_id, "tester")
        self.assertEqual((session.revision, len(session.history)), (1, 1))
        self.assertEqual(session.state["score"], 6)

    def test_consecutive_turns_with_sse_and_an_unexpected_gateway_body(self):
        self.response_formats = ["json"] * 5 + ["sse"] + ["json"] * 4 + ["json", "json", "markup", "json", "json", "json"]
        first = self.post(1, query="hello").json()
        conversation = first["conversation_id"]
        second = self.post(1, conversation, query="你是谁")
        third = self.post(1, conversation, query="大家扫街的")
        self.assertEqual([second.status_code, third.status_code], [200, 200])
        self.assertEqual([second.json()["data"]["轮次"], third.json()["data"]["轮次"]], [2, 3])
        self.assertEqual(self.upstream_streams, [True] * 13 + [False, True, True])
        self.assertEqual(self.calls[-4:-2], ["LLM Reflection", "LLM Reflection"])
        self.assertEqual(self.payloads[-4]["messages"], self.payloads[-3]["messages"])
        session = self.store.load(conversation, "tester")
        self.assertEqual([turn["user"] for turn in session.history], ["hello", "你是谁", "大家扫街的"])

        self.response_formats = ["markup", "markup"]
        failed = self.post(1, conversation, query="还有一件事。")
        self.assertEqual((failed.status_code, failed.json()["code"]), (502, "invalid_upstream_response"))
        self.assertEqual(len(self.store.load(conversation, "tester").history), 3)

    def test_auth_scenarios_and_input_validation(self):
        self.assertEqual(
            self.client.get("/health").json(),
            {"status": "ok", "scenarios": 28, "prompt_version": PROMPT_VERSION},
        )
        self.assertEqual(self.client.get("/v1/scenarios").status_code, 401)
        scenarios = self.client.get("/v1/scenarios", headers=self.headers).json()["data"]
        self.assertEqual([scene["title"] for scene in scenarios], list(self.catalog))
        self.assertEqual(set(scenarios[0]), {"title", "description", "user_goal"})
        self.assertEqual(self.post(4, query="你好").status_code, 422)
        self.assertEqual(self.post(True, query="你好").status_code, 422)
        self.assertEqual(self.post(2).status_code, 409)
        self.assertEqual(self.post(1).json()["code"], "empty_query")
        inactive_title = "未收录的测试场景"
        inactive = self.client.post("/v1/chat-messages", headers=self.headers, json={
            "inputs": {"Custom": 1, "title": inactive_title}, "query": "你好",
        })
        self.assertEqual((inactive.status_code, inactive.json()["code"]), (404, "unknown_scenario"))
        response = self.post(1, query="一起谈谈项目分工吧。").json()
        self.assertEqual(self.post(2, response["conversation_id"], user="another").status_code, 404)

    def test_risk_screening_metadata_on_custom_one(self):
        normal_utterance = "同学你好，请问你们小组现在方便加入吗？"
        self.title = "课堂讨论主动加入陌生小组"
        with mock.patch("mist_service.LOGGER") as mocked_logger:
            normal = self.post(1, query=normal_utterance)
            self.assertEqual(normal.status_code, 200)
            normal_body = normal.json()
            self.assertEqual(
                normal_body["metadata"],
                {"prompt_version": PROMPT_VERSION, "risk_signals": []},
            )

            self_harm_utterance = "我最近实在想死，觉得真活不下去了"
            self_harm = self.post(1, normal_body["conversation_id"], query=self_harm_utterance)
            self.assertEqual(self_harm.status_code, 200)
            self_harm_body = self_harm.json()
            self.assertEqual(self_harm_body["metadata"]["prompt_version"], PROMPT_VERSION)
            self.assertEqual(
                [(s["signal_type"], s["severity"]) for s in self_harm_body["metadata"]["risk_signals"]],
                [("MIST_SELF_HARM_MENTION", "HIGH")],
            )
            self.assertTrue(self_harm_body["metadata"]["risk_signals"][0]["matched_rule"])

            distress_utterance = "我今天真的撑不住了，整个人要崩溃了"
            distress_stream = self.post(
                1,
                normal_body["conversation_id"],
                query=distress_utterance,
                response_mode="streaming",
            )
            self.assertEqual(distress_stream.status_code, 200)
            message, end = [
                json.loads(line[6:]) for line in distress_stream.text.splitlines() if line.startswith("data: ")
            ]
            for payload in (message, end):
                self.assertEqual(payload["metadata"]["prompt_version"], PROMPT_VERSION)
                self.assertEqual(
                    [(s["signal_type"], s["severity"]) for s in payload["metadata"]["risk_signals"]],
                    [("MIST_DISTRESS", "MEDIUM")],
                )

            # Persistence must not be blocked when risk signals trigger.
            persisted = self.store.load(normal_body["conversation_id"], "tester")
            self.assertEqual(len(persisted.history), 3)

            # Raw user utterances must never be logged.
            log_text = " ".join(str(call) for call in mocked_logger.method_calls)
            self.assertNotIn(self_harm_utterance, log_text)
            self.assertNotIn(distress_utterance, log_text)

    def test_allow_unconfigured_llm_startup_and_http_behavior(self):
        with mock.patch.dict(os.environ, {"AXONHUB_API_KEY": "", "MIST_ALLOW_UNCONFIGURED_LLM": "false"}, clear=False):
            with self.assertRaises(SystemExit) as ctx:
                resolve_axonhub_key(build_parser(), interactive=False)
            self.assertEqual(ctx.exception.code, 2)

        captured = {}

        def fake_uvicorn_run(app, host, port):
            captured["app"] = app
            captured["host"] = host
            captured["port"] = port

        with mock.patch.dict(
            os.environ,
            {"AXONHUB_API_KEY": "", "MIST_ALLOW_UNCONFIGURED_LLM": "true", "MIST_API_KEY": "api-test-token"},
            clear=False,
        ), mock.patch("mist_service.uvicorn.run", side_effect=fake_uvicorn_run):
            rc = main(["--host", "127.0.0.1", "--port", "8765", "--db", str(self.path)])
        self.assertEqual(rc, 0)
        self.assertEqual((captured["host"], captured["port"]), ("127.0.0.1", 8765))

        with TestClient(captured["app"]) as client:
            health = client.get("/health")
            self.assertEqual(health.status_code, 200)
            self.assertEqual(health.json(), {"status": "ok", "scenarios": 28, "prompt_version": PROMPT_VERSION})

            scenarios = client.get("/v1/scenarios", headers=self.headers)
            self.assertEqual(scenarios.status_code, 200)
            self.assertEqual(len(scenarios.json()["data"]), 28)

            chat = client.post(
                "/v1/chat-messages",
                headers=self.headers,
                json={"inputs": {"Custom": 1, "title": self.title}, "query": "你好"},
            )
            self.assertEqual(chat.status_code, 503)
            self.assertEqual(chat.json()["code"], "llm_unconfigured")


class AxonHubHardeningTest(unittest.TestCase):
    def _make_payload(self, secret_text="敏感学生对话内容_SECRET_PII"):
        return dumps({
            "model": MODEL,
            "messages": [{"role": "user", "content": secret_text}],
        })

    def _make_hub(self, handler):
        client = httpx.Client(transport=httpx.MockTransport(handler))
        self.addCleanup(client.close)
        return AxonHub(client, "upstream-test-token")

    def test_single_transient_request_error_retries_once_and_succeeds(self):
        attempts = 0
        expected_body = envelope({"ok": True})

        def handler(_request):
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                raise httpx.ConnectError("transient network blip")
            return httpx.Response(200, content=expected_body)

        hub = self._make_hub(handler)
        secret = "敏感学生对话内容_SECRET_PII"
        with mock.patch("mist_service.LOGGER") as mocked_logger, \
                mock.patch("mist_service.time.sleep") as mocked_sleep:
            status, body = hub(self._make_payload(secret), phase="perception")

        self.assertEqual(attempts, 2)
        self.assertEqual(status, 200)
        self.assertEqual(body, expected_body)
        mocked_sleep.assert_called_once_with(0.5)
        log_text = " ".join(str(call) for call in mocked_logger.method_calls)
        self.assertIn("perception", log_text)
        self.assertIn("ConnectError", log_text)
        self.assertIn("attempt", log_text)
        self.assertIn("latency_ms", log_text)
        self.assertNotIn(secret, log_text)

    def test_single_transient_timeout_retries_once_and_succeeds(self):
        attempts = 0
        expected_body = envelope({"ok": True})

        def handler(_request):
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                raise httpx.ReadTimeout("upstream slow")
            return httpx.Response(200, content=expected_body)

        hub = self._make_hub(handler)
        secret = "学生隐私自述_TIMEOUT_PII"
        with mock.patch("mist_service.LOGGER") as mocked_logger, \
                mock.patch("mist_service.time.sleep") as mocked_sleep:
            status, body = hub(self._make_payload(secret), phase="reply")

        self.assertEqual(attempts, 2)
        self.assertEqual(status, 200)
        self.assertEqual(body, expected_body)
        mocked_sleep.assert_called_once_with(0.5)
        log_text = " ".join(str(call) for call in mocked_logger.method_calls)
        self.assertIn("reply", log_text)
        self.assertIn("ReadTimeout", log_text)
        self.assertIn("latency_ms", log_text)
        self.assertNotIn(secret, log_text)

    def test_two_consecutive_timeouts_fail_with_model_timeout(self):
        attempts = 0

        def handler(_request):
            nonlocal attempts
            attempts += 1
            raise httpx.ReadTimeout("upstream down")

        hub = self._make_hub(handler)
        secret = "学生隐私自述_DOUBLE_TIMEOUT"
        with mock.patch("mist_service.LOGGER") as mocked_logger, \
                mock.patch("mist_service.time.sleep") as mocked_sleep:
            with self.assertRaises(ApiError) as ctx:
                hub(self._make_payload(secret), phase="reflection")

        self.assertEqual(attempts, 2)
        self.assertEqual((ctx.exception.status_code, ctx.exception.code), (504, "model_timeout"))
        mocked_sleep.assert_called_once_with(0.5)
        log_text = " ".join(str(call) for call in mocked_logger.method_calls)
        self.assertIn("reflection", log_text)
        self.assertIn("ReadTimeout", log_text)
        self.assertIn("latency_ms", log_text)
        self.assertNotIn(secret, log_text)

    def test_two_consecutive_request_errors_fail_with_model_unavailable(self):
        attempts = 0

        def handler(_request):
            nonlocal attempts
            attempts += 1
            raise httpx.ConnectError("connection refused")

        hub = self._make_hub(handler)
        secret = "学生隐私自述_DOUBLE_CONN"
        with mock.patch("mist_service.LOGGER") as mocked_logger, \
                mock.patch("mist_service.time.sleep") as mocked_sleep:
            with self.assertRaises(ApiError) as ctx:
                hub(self._make_payload(secret), phase="strategy_class")

        self.assertEqual(attempts, 2)
        self.assertEqual((ctx.exception.status_code, ctx.exception.code), (502, "model_unavailable"))
        mocked_sleep.assert_called_once_with(0.5)
        log_text = " ".join(str(call) for call in mocked_logger.method_calls)
        self.assertIn("strategy_class", log_text)
        self.assertIn("ConnectError", log_text)
        self.assertIn("latency_ms", log_text)
        self.assertNotIn(secret, log_text)

    def test_non_retryable_client_error_not_retried(self):
        for status_code in (400, 401):
            with self.subTest(status_code=status_code):
                attempts = 0

                def handler(_request, code=status_code):
                    nonlocal attempts
                    attempts += 1
                    return httpx.Response(code, json={"error": "bad request"})

                hub = self._make_hub(handler)
                secret = f"学生隐私_{status_code}"
                with mock.patch("mist_service.LOGGER") as mocked_logger, \
                        mock.patch("mist_service.time.sleep") as mocked_sleep:
                    status, body = hub(self._make_payload(secret), phase="perception")

                self.assertEqual(attempts, 1)
                self.assertEqual((status, body), (status_code, ""))
                mocked_sleep.assert_not_called()
                log_text = " ".join(str(call) for call in mocked_logger.method_calls)
                self.assertIn(f"HTTP_{status_code}", log_text)
                self.assertIn("latency_ms", log_text)
                self.assertNotIn(secret, log_text)

    def test_single_transient_http_status_retries_once_and_succeeds(self):
        for status_code in (429, 503):
            with self.subTest(status_code=status_code):
                attempts = 0
                expected_body = envelope({"ok": True})

                def handler(_request, code=status_code):
                    nonlocal attempts
                    attempts += 1
                    if attempts == 1:
                        return httpx.Response(code, json={"error": "temporary"})
                    return httpx.Response(200, content=expected_body)

                hub = self._make_hub(handler)
                with mock.patch("mist_service.LOGGER") as mocked_logger, \
                        mock.patch("mist_service.time.sleep") as mocked_sleep:
                    status, body = hub(self._make_payload(), phase="strategy_selection")

                self.assertEqual(attempts, 2)
                self.assertEqual(status, 200)
                self.assertEqual(body, expected_body)
                mocked_sleep.assert_called_once_with(0.5)
                log_text = " ".join(str(call) for call in mocked_logger.method_calls)
                self.assertIn(f"HTTP_{status_code}", log_text)
                self.assertIn("strategy_selection", log_text)

    def test_two_consecutive_transient_http_503_stop_after_two_attempts_and_raise_api_error(self):
        attempts = 0

        def handler(_request):
            nonlocal attempts
            attempts += 1
            return httpx.Response(503, json={"error": "temporary"})

        hub = self._make_hub(handler)
        with mock.patch("mist_service.LOGGER") as mocked_logger, \
                mock.patch("mist_service.time.sleep") as mocked_sleep:
            with self.assertRaises(ApiError) as ctx:
                dialogue_stage(hub, self._make_payload(), "perception", lambda data: data)

        self.assertEqual(attempts, 2)
        self.assertEqual((ctx.exception.status_code, ctx.exception.code), (502, "model_request_failed"))
        mocked_sleep.assert_called_once_with(0.5)
        log_text = " ".join(str(call) for call in mocked_logger.method_calls)
        self.assertIn("HTTP_503", log_text)
        self.assertIn("perception", log_text)

    def test_tls_certificate_error_not_retried(self):
        attempts = 0

        def handler(_request):
            nonlocal attempts
            attempts += 1
            raise httpx.ConnectError("SSL: CERTIFICATE_VERIFY_FAILED")

        hub = self._make_hub(handler)
        with mock.patch("mist_service.LOGGER"), mock.patch("mist_service.time.sleep") as mocked_sleep:
            with self.assertRaises(ApiError) as ctx:
                hub(self._make_payload(), phase="perception")

        self.assertEqual(attempts, 1)
        self.assertEqual((ctx.exception.status_code, ctx.exception.code), (502, "model_tls_error"))
        mocked_sleep.assert_not_called()

    def test_resolve_llm_stage_timeout_env_var(self):
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("MIST_LLM_STAGE_TIMEOUT_SECONDS", None)
            self.assertEqual(resolve_llm_stage_timeout(), 45.0)
        with mock.patch.dict(os.environ, {"MIST_LLM_STAGE_TIMEOUT_SECONDS": "30"}, clear=False):
            self.assertEqual(resolve_llm_stage_timeout(), 30.0)
        with mock.patch.dict(os.environ, {"MIST_LLM_STAGE_TIMEOUT_SECONDS": "50.5"}, clear=False):
            self.assertEqual(resolve_llm_stage_timeout(), 50.5)
        for bad in ("0", "-5", "abc", "nan", "inf", "-inf", "301"):
            with self.subTest(bad=bad), mock.patch.dict(
                os.environ, {"MIST_LLM_STAGE_TIMEOUT_SECONDS": bad}, clear=False
            ):
                with self.assertRaises(ValueError):
                    resolve_llm_stage_timeout()


if __name__ == "__main__":
    unittest.main()
