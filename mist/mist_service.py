"""Serve the three Mist agents as a standalone HTTP application."""

import argparse
import getpass
import hashlib
import hmac
import json
import logging
import math
import os
import ssl
import subprocess
import sys
import time
from pathlib import Path
from typing import Annotated, Literal
from uuid import uuid4

import httpx
import uvicorn
from fastapi import Depends, FastAPI, Header, Request
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

from build_mist import ROOT, load_catalog
from mist_risk import screen_user_text
from mist_runtime import (
    BASE_URL, FEEDBACK_FIELDS, MODEL, PROMPT_VERSION, assemble_turn, complete_feedback, dumps, finish, goal_for,
    prepare, read_stage_success, required_strings, stage_after_judgment, validate_completion, validate_reflection,
)
from mist_store import IdempotencyConflict, Session, SessionStore, WriteConflict
from mist_workflow_prompts import (
    feedback_payload, load_workflow_prompts, read_perception, read_reflection, read_strategy_class,
    reflection_payload, render_payload, reply_payload, report_payload, role_values,
    stage_judge_payload, strategy_payload,
)


LOGGER = logging.getLogger("uvicorn.error")
DEFAULT_LLM_STAGE_TIMEOUT_SECONDS = 45.0
DEFAULT_LLM_CONNECT_TIMEOUT_SECONDS = 10.0
DEFAULT_LLM_RETRY_BACKOFF_SECONDS = 0.5
LLM_STAGE_TIMEOUT_ENV = "MIST_LLM_STAGE_TIMEOUT_SECONDS"
SYSTEM_CA_BUNDLES = (
    Path("/etc/pki/tls/certs/ca-bundle.crt"),
    Path("/etc/ssl/certs/ca-certificates.crt"),
    Path("/etc/ssl/cert.pem"),
)
ERROR_STATUS = {
    "unknown_scenario": 404,
    "scenario_changed": 409,
    "session_finished": 409,
    "no_dialogue": 409,
    "model_request_failed": 502,
    "invalid_model_output": 502,
    "invalid_upstream_response": 502,
}


class ChatInputs(BaseModel):
    custom: int = Field(alias="Custom", strict=True, ge=1, le=3, description="1 对话，2 辅导，3 综合报告")
    title: str = Field(default="", max_length=256, description="新会话的场景标题，续聊可省略")


class ChatMessage(BaseModel):
    inputs: ChatInputs
    query: str = Field(default="", max_length=16000, description="Custom=1 时必填")
    conversation_id: str = Field(default="", max_length=64, description="首次留空，后续使用服务返回的 ID")
    user: str = Field(default="local", min_length=1, max_length=256)
    response_mode: Literal["blocking", "streaming"] = "blocking"


class ApiError(Exception):
    def __init__(self, status_code, code, message):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def axonhub_tls_context():
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_default_certs()
    if not os.environ.get("SSL_CERT_FILE") and not os.environ.get("SSL_CERT_DIR"):
        # Conda can use its own CA store and miss certificates trusted by the host.
        for bundle in SYSTEM_CA_BUNDLES:
            if bundle.is_file():
                context.load_verify_locations(cafile=str(bundle))
                break
    return context


def is_transient_http_status(status_code: int) -> bool:
    return status_code == 429 or 500 <= status_code < 600


def resolve_llm_stage_timeout() -> float:
    raw = os.getenv(LLM_STAGE_TIMEOUT_ENV, "").strip()
    if not raw:
        return DEFAULT_LLM_STAGE_TIMEOUT_SECONDS
    value = float(raw)
    if not math.isfinite(value) or value <= 0 or value > 300:
        raise ValueError(f"{LLM_STAGE_TIMEOUT_ENV} must be a finite number in (0, 300]")
    return value


class AxonHub:
    def __init__(
        self,
        client: httpx.Client,
        api_key: str,
        base_url: str = BASE_URL,
        model: str = MODEL,
        retry_backoff_seconds: float = DEFAULT_LLM_RETRY_BACKOFF_SECONDS,
    ):
        self.client = client
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.retry_backoff_seconds = retry_backoff_seconds

    def _log_stage_event(self, event: str, phase: str, error_label: str, attempt: int, started: float):
        latency_ms = int((time.monotonic() - started) * 1000)
        LOGGER.warning(
            "AxonHub stage %s (phase=%s, error=%s, attempt=%s, latency_ms=%s)",
            event, phase, error_label, attempt, latency_ms,
        )

    def __call__(self, payload, phase: str = "unknown"):
        if self.model != MODEL:
            parsed = json.loads(payload)
            parsed["model"] = self.model
            payload = dumps(parsed)
        encoded = payload.encode("utf-8")
        headers = {
            "Content-Type": "application/json",
            "Accept": "text/event-stream, application/json",
            "Authorization": f"Bearer {self.api_key}",
        }
        url = f"{self.base_url}/chat/completions"
        for attempt in (1, 2):
            started = time.monotonic()
            try:
                with self.client.stream(
                    "POST",
                    url,
                    content=encoded,
                    headers=headers,
                    follow_redirects=False,
                ) as response:
                    if not response.is_success:
                        error_label = f"HTTP_{response.status_code}"
                        if is_transient_http_status(response.status_code) and attempt == 1:
                            self._log_stage_event("retry", phase, error_label, attempt, started)
                            time.sleep(self.retry_backoff_seconds)
                            continue
                        self._log_stage_event("failed", phase, error_label, attempt, started)
                        return response.status_code, ""
                    content_type = response.headers.get("content-type", "").split(";", 1)[0].strip().lower()
                    if content_type == "text/event-stream":
                        lines = []
                        for line in response.iter_lines():
                            lines.append(line)
                            if line.startswith("data:") and line[5:].strip() == "[DONE]":
                                break
                        body = "\n".join(lines)
                    else:
                        response.read()
                        body = response.text
                    return response.status_code, body
            except httpx.TimeoutException as error:
                error_name = type(error).__name__
                if attempt == 1:
                    self._log_stage_event("retry", phase, error_name, attempt, started)
                    time.sleep(self.retry_backoff_seconds)
                    continue
                self._log_stage_event("failed", phase, error_name, attempt, started)
                raise ApiError(504, "model_timeout", "AxonHub 请求超时，本轮未保存。") from None
            except httpx.RequestError as error:
                if "CERTIFICATE_VERIFY_FAILED" in str(error):
                    self._log_stage_event("failed", phase, "model_tls_error", attempt, started)
                    raise ApiError(502, "model_tls_error", "无法验证 AxonHub 的证书，本轮未保存。") from None
                error_name = type(error).__name__
                if attempt == 1:
                    self._log_stage_event("retry", phase, error_name, attempt, started)
                    time.sleep(self.retry_backoff_seconds)
                    continue
                self._log_stage_event("failed", phase, error_name, attempt, started)
                raise ApiError(502, "model_unavailable", "无法连接 AxonHub，本轮未保存。") from None


def model_result(model, payload, phase, process):
    payload = json.loads(payload)
    payload["stream"] = True
    for attempt in (1, 2):
        status, body = model(dumps(payload), phase=phase)
        result = process(status, body)
        answer = json.loads(result["answer"])
        error = answer.get("error") if isinstance(answer, dict) else None
        if error not in ("invalid_model_output", "invalid_upstream_response"):
            return result

        reason = answer["validation"]
        LOGGER.warning("AxonHub response rejected (phase=%s, attempt=%s, stream=%s): %s",
                       phase, attempt, payload["stream"], reason)
        if attempt == 2 or reason == "response refused or filtered":
            return result
        if error == "invalid_upstream_response":
            payload["stream"] = not payload["stream"]
        elif reason == "model did not finish the response":
            payload["max_tokens"] = 3000


def checked_answer(answer):
    data = json.loads(answer)
    if isinstance(data, dict) and "error" in data:
        code = data["error"]
        raise ApiError(ERROR_STATUS.get(code, 400), code, data["message"])
    return data


def dialogue_stage(model, payload, phase, validator):
    def process(status, body):
        data, error = validate_completion(status, body, validator)
        return {"answer": error or dumps(data)}

    result = model_result(model, payload, phase, process)
    return checked_answer(result["answer"])


def run_dialogue(model, prompts, step, scene, state, history, query):
    values = role_values(scene, state, history, query)
    user_tom = dialogue_stage(
        model, render_payload(prompts["LLM Perception"], values), "perception", read_perception,
    )
    classification = dialogue_stage(
        model, render_payload(prompts["strategy_class"], values), "strategy_class", read_strategy_class,
    )
    reflection = dialogue_stage(
        model, reflection_payload(prompts, values, state, user_tom, classification), "reflection",
        lambda data: read_reflection(data, state, classification),
    )
    chosen = dialogue_stage(
        model, strategy_payload(prompts, values, reflection["strategy_sort"]), "strategy_selection",
        lambda data: validate_reflection(
            {"npc_tom": reflection["npc_tom"], "strategy_id": data.get("strategy")}, reflection["strategy_sort"],
        ),
    )
    reply = dialogue_stage(
        model, reply_payload(prompts, values, chosen), "reply",
        lambda data: required_strings(data, ("response_text",)),
    )
    perception = {**reflection, "user_tom": user_tom, "user_strategy": classification}
    new_state, turn, answer = assemble_turn(
        perception, chosen, reply["response_text"], step["context"], state, len(history) + 1, query,
    )
    return {"write": "turn", "state": new_state, "turn": turn, "answer": dumps(answer)}


def run_coaching(model, prompts, step, scene, state, history):
    success = dialogue_stage(
        model, stage_judge_payload(prompts, scene, state["stage"], history), "stage_judgment",
        read_stage_success,
    )
    next_stage = stage_after_judgment(state, success)
    advice = dialogue_stage(
        model, feedback_payload(prompts, scene, goal_for(scene, next_stage), history), "feedback",
        lambda data: required_strings(data, FEEDBACK_FIELDS),
    )
    new_state, answer = complete_feedback({**advice, "is_success": success}, step["context"], state, len(history))
    return {"write": "state", "state": new_state, "turn": {}, "answer": dumps(answer)}


def run_message(catalog, store, model, prompts, message, request_key):
    if model is None:
        raise ApiError(503, "llm_unconfigured", "AXONHUB_API_KEY 未配置，模型服务暂不可用。")
    fingerprint = ""
    if request_key:
        request = message.model_dump(exclude={"response_mode"})
        fingerprint = hashlib.sha256(dumps(request).encode("utf-8")).hexdigest()
        previous = store.replay(message.user, request_key, fingerprint)
        if previous is not None:
            return previous

    custom = message.inputs.custom
    title = message.inputs.title.strip()
    if message.conversation_id:
        session = store.load(message.conversation_id, message.user)
        if session is None:
            raise ApiError(404, "conversation_not_found", "未找到该会话。")
        title = title or session.state["scene_title"]
    else:
        if custom != 1:
            raise ApiError(409, "no_dialogue", "请先用 Custom=1 创建对话。")
        if not title:
            raise ApiError(400, "title_required", "新会话需要 inputs.title。")
        session = Session(str(uuid4()), message.user, None, {}, [])

    state, history = session.state, session.history
    step = prepare(catalog, custom, title, message.query, state, history)
    answer = step["answer"]
    if step["call_model"] == "yes":
        scene = catalog[step["context"]["scene_title"]]
        if custom == 1:
            result = run_dialogue(model, prompts, step, scene, state, history, message.query)
        elif custom == 2:
            result = run_coaching(model, prompts, step, scene, state, history)
        else:
            result = model_result(
                model, report_payload(prompts, scene, history), "report",
                lambda status, body: finish(status, body, step["context"], state, history, message.query),
            )
        answer = result["answer"]
        state = result["state"]
        if result["write"] == "turn":
            history = [*history, result["turn"]]

    data = checked_answer(answer)

    metadata = {"prompt_version": PROMPT_VERSION}
    if custom == 1:
        metadata["risk_signals"] = screen_user_text(message.query)

    output = {
        "event": "message",
        "mode": "advanced-chat",
        "id": str(uuid4()),
        "conversation_id": session.conversation_id,
        "created_at": int(time.time()),
        "answer": answer,
        "data": data,
        "metadata": metadata,
    }
    output["message_id"] = output["id"]
    return store.save(session, state, history, output, request_key, fingerprint)


def stream_result(output):
    yield f"data: {dumps(output)}\n\n"
    end = {
        "event": "message_end",
        "conversation_id": output["conversation_id"],
        "message_id": output["message_id"],
        "metadata": output["metadata"],
    }
    yield f"data: {dumps(end)}\n\n"


def create_app(model, store, catalog, api_key=""):
    app = FastAPI(title="Mist 沟通训练 API", version="1.0.0")
    bearer = HTTPBearer(auto_error=False)
    workflow_prompts = load_workflow_prompts()

    def authorize(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
        if api_key and (credentials is None or not hmac.compare_digest(credentials.credentials.encode(), api_key.encode())):
            raise ApiError(401, "unauthorized", "请提供本服务的 Bearer API Key。")

    @app.exception_handler(ApiError)
    async def api_error_handler(_request: Request, error: ApiError):
        return JSONResponse({"code": error.code, "message": error.message}, status_code=error.status_code)

    @app.get("/health", summary="服务健康检查")
    def health():
        return {"status": "ok", "scenarios": len(catalog), "prompt_version": PROMPT_VERSION}

    @app.get("/v1/scenarios", dependencies=[Depends(authorize)], summary="可用场景")
    def scenarios():
        return {"data": [{
            "title": title,
            "description": scene["scenario_info"]["description"],
            "user_goal": scene["user_goal"],
        } for title, scene in catalog.items()]}

    @app.post("/v1/chat-messages", dependencies=[Depends(authorize)], summary="调用角色对话、辅导或复盘")
    def chat_messages(
        message: ChatMessage,
        request_key: Annotated[str | None, Header(alias="Idempotency-Key", min_length=1, max_length=128)] = None,
    ):
        try:
            output = run_message(catalog, store, model, workflow_prompts, message, request_key)
        except IdempotencyConflict:
            raise ApiError(409, "idempotency_conflict", "此 Idempotency-Key 已用于另一请求。") from None
        except WriteConflict:
            raise ApiError(409, "conversation_conflict", "会话已有更新，请在上一请求完成后重试。") from None
        if message.inputs.custom == 1 and "score" in output["data"]:
            # Older idempotency records can contain the former public score field.
            output["data"].pop("score")
            output["answer"] = dumps(output["data"])
        if message.response_mode == "streaming":
            return StreamingResponse(stream_result(output), media_type="text/event-stream")
        return output

    return app


def start_detached(args, axonhub_key):
    log_path = args.db.expanduser().resolve().with_name("service.log")
    log_path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    command = [
        sys.executable, "-B", str(Path(__file__).resolve()),
        "--host", args.host, "--port", str(args.port), "--db", str(args.db),
    ]
    with log_path.open("ab") as log:
        offset = log.tell()
        process = subprocess.Popen(
            command, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
            start_new_session=True, env={**os.environ, "AXONHUB_API_KEY": axonhub_key},
        )

    deadline = time.monotonic() + 15
    startup_seen = False
    with log_path.open("rb") as log:
        log.seek(offset)
        while process.poll() is None and time.monotonic() < deadline:
            for line in log:
                if f"Started server process [{process.pid}]".encode() in line:
                    startup_seen = True
                if startup_seen and b"Uvicorn running on " in line:
                    print(f"Mist 服务已在后台启动，PID {process.pid}。日志 {log_path}")
                    return 0
            time.sleep(0.1)

    if process.poll() is None:
        process.terminate()
    print(f"Mist 服务启动失败，请查看日志 {log_path}", file=sys.stderr)
    return 1


def allow_unconfigured_llm():
    return os.getenv("MIST_ALLOW_UNCONFIGURED_LLM", "").strip().lower() in ("1", "true", "yes")


def build_parser():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--db", type=Path, default=ROOT / ".mist" / "sessions.sqlite3")
    parser.add_argument("--detach", action="store_true", help="在后台运行并将日志写到数据库所在目录")
    return parser


def resolve_axonhub_key(parser, *, interactive=True):
    axonhub_key = os.getenv("AXONHUB_API_KEY", "").strip()
    allow_unconfigured = allow_unconfigured_llm()
    if not axonhub_key and interactive and sys.stdin.isatty() and not allow_unconfigured:
        axonhub_key = getpass.getpass("AxonHub API key: ").strip()
    if not axonhub_key and not allow_unconfigured:
        parser.error("set AXONHUB_API_KEY before starting the service")
    return axonhub_key


def main(argv=None):
    parser = build_parser()
    args = parser.parse_args(argv)

    axonhub_key = resolve_axonhub_key(parser)
    if args.detach:
        return start_detached(args, axonhub_key)

    store = SessionStore(args.db)
    catalog = load_catalog()
    api_key = os.getenv("MIST_API_KEY", "")
    if not axonhub_key:
        LOGGER.warning("Starting Mist service with MIST_ALLOW_UNCONFIGURED_LLM enabled and no AXONHUB_API_KEY")
        app = create_app(None, store, catalog, api_key)
        uvicorn.run(app, host=args.host, port=args.port)
        return 0

    base_url = os.getenv("MIST_LLM_BASE_URL", "").strip() or BASE_URL
    model = os.getenv("MIST_LLM_MODEL", "").strip() or MODEL
    stage_timeout = resolve_llm_stage_timeout()
    with httpx.Client(
        timeout=httpx.Timeout(stage_timeout, connect=DEFAULT_LLM_CONNECT_TIMEOUT_SECONDS),
        verify=axonhub_tls_context(),
    ) as client:
        app = create_app(AxonHub(client, axonhub_key, base_url=base_url, model=model), store, catalog, api_key)
        uvicorn.run(app, host=args.host, port=args.port)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
