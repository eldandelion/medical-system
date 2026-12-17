"""Pure Python logic embedded in the Dify Code nodes by build_mist.py."""

import json
import re


MODEL = "deepseek-v4.1-flash-1017"
BASE_URL = "https://axonhub.ai-role.cn/v1"
THINKING_EFFORT = "none"
PROMPT_VERSION = "RCT_PROTOCOL_20261207_v1"
STAGE_THRESHOLDS = (8, 6, 4, 2)
DISPLAY_FLOORS = (7, 6, 4, 2)
TOM_FIELDS = ("emotion", "belief", "intention")
FEEDBACK_FIELDS = ("strategy_name", "strategy_description", "example_sentence")
USER_CLASSES = ("High_Skill", "Neutral", "Low_Skill")


class ModelOutputError(ValueError):
    """A format error whose message contains only structural details."""


class UpstreamResponseError(ModelOutputError):
    """The HTTP body did not contain a complete completion response."""

EMOTIONS = "喜悦，狂喜，接纳，信任，敬佩，担忧，不安，恐惧，惊恐，意外，惊讶，震惊，低落，悲伤，悲痛，厌倦，厌恶，憎恶，恼火，愤怒，暴怒，平静，期待，警觉，乐观，顺从，敬畏，失望，悔恨，轻蔑，鄙视，羞愧，焦虑"
STRATEGIES = {
    "High_Resistance": {
        "HR_01": "HR_01.敌意拒绝: 直接攻击用户的观点、动机或人身。语气激烈，使用反问、讽刺或斥责。",
        "HR_02": "HR_02.冷漠蔑视:极短的回复，甚至无视。表现出不屑一顾，或者用‘忙碌’作为不想交流的理由。",
        "HR_03": "HR_03.权威封锁:引用规则、惯例、道德高地或不可抗力来拒绝。强调‘这事没得谈’。",
        "HR_04": "HR_04.讽刺挖苦：同意跟进对话，但全是反话。通过贬低用户的智商或动机来让用户知难而退。",
        "HR_05": "HR_05.否认与隔离：完全无视用户提出的事实，或者直接宣布对话无效。拒绝沟通，关闭心门。",
        "HR_06": "HR_06.投射性指责：承认问题存在，但坚决认为是对方的错，或者是环境的错，自己是受害者。",
        "HR_07": "HR_07.被动攻击: 表面答应或不正面反驳，但暗示自己不会配合，或阴阳怪气。",
    },
    "Ambivalence": {
        "MR_01": "MR_01.进取型博弈:提出一个略微过分的要求，看用户的反应，以此决定后续是进是退。",
        "MR_02": "MR_02.怀疑性质询：对用户的说法表示怀疑，要求提供证据、细节或担保。",
        "MR_03": "MR_03.拖延战术:既不答应也不拒绝。找借口推迟决策，观察事态发展，消耗用户耐心。",
        "MR_04": "MR_04.情感勒索:扮演弱者或受害者，通过引发用户的内疚感来获得谈判优势。",
        "MR_05": "MR_05.装傻充愣:假装没听懂用户的核心意图，避重就轻，让用户不得不反复解释。",
        "MR_06": "MR_06.理性反对:认可大方向，但指出具体的、合理的执行难点。这是最建设性的阻碍。",
        "MR_07": "MR_07.条件性兴趣:释放一点积极信号，诱导用户给出更多筹码。",
        "MR_08": "MR_08.交易性谈判：同意用户的部分请求，但必须附带条件。",
    },
    "Compliance": {
        "LR_01": "LR_01.热情达成:支持用户的提议。不仅同意，还表达赞赏和积极的情绪。",
        "LR_02": "LR_02.无奈依从:同意，但表现出是被说服的、或者为了大局而妥协的态度。",
        "LR_03": "LR_03.焦虑顺从:因为害怕后果而同意。表现出小心翼翼，反复确认不会出问题。",
        "LR_04": "LR_04.建设性完善:已经同意核心目标，主动提出优化建议，帮助用户把事情做得更好",
        "LR_05": "LR_05.互惠确认:确认交换条件。虽然同意，但强调这是一个‘交易’或‘人情’。",
    },
}




def dumps(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def error_answer(code, message):
    return dumps({"error": code, "message": message})


def goal_for(scene, stage):
    if stage == 5:
        return "完成"
    return scene["sub_goal"][f"sub_goal_{stage:02}"]


def dimension_names(scene):
    return [name.strip() for name in re.split("[,，、]", scene["dimensions"])]




def export_role_context(scene, state, history, query):
    profile = scene["llm_character_info"]
    score_options = {}
    for classification in USER_CLASSES:
        for intensity in ((0,) if classification == "Neutral" else (1, 2)):
            score, _, category = resistance(state, classification, intensity)
            score_options.setdefault(classification, {})[intensity] = {
                "score": score,
                "strategy_library": category,
                "strategy_ids": list(STRATEGIES[category]),
            }
    return {
        "scenario": scene["scenario_info"],
        "recent_turns": history[-5:],
        "latest_user_message": query,
        "npc_name": profile["name"],
        "previous_user_tom": state.get("user_tom", {}),
        "current_goal": goal_for(scene, state.get("stage", 1)),
        "npc_profile": profile,
        "npc_tom": state.get("npc_tom", profile["initial_tom"]),
        "score_options": score_options,
        "previous_strategy_id": state.get("strategy_id", ""),
        "emotion_choices": EMOTIONS,
        "strategy_choices": STRATEGIES,
    }


def export_coach_context(scene, state, history):
    stage = state["stage"]
    return {
        "scenario": scene["scenario_info"],
        "npc_name": scene["llm_character_info"]["name"],
        "current_goal": goal_for(scene, stage),
        "current_goal_rubric": scene["sub_goal_judge"][f"sub_goal_judge_{stage:02}"],
        "next_goal": goal_for(scene, stage + 1),
        "score_allows_advance": state["score"] <= STAGE_THRESHOLDS[stage - 1],
        "recent_turns": history[-5:-1],
        "latest_exchange": history[-1],
    }


def export_report_context(scene, state, history):
    return {
        "scenario": scene["scenario_info"],
        "npc_name": scene["llm_character_info"]["name"],
        "user_goal": scene["user_goal"],
        "current_stage": state["stage"],
        "stage_goals": scene["sub_goal"],
        "dimensions": dimension_names(scene),
        "rubric": scene["dimensions_judge"],
        "full_conversation": history,
    }


def chat_payload(messages, temperature, *, json_object=True, top_p=None):
    payload = {
        "model": MODEL,
        "reasoning_effort": THINKING_EFFORT,
        "stream": False,
        "max_tokens": 2000,
        "temperature": temperature,
        "messages": messages,
    }
    if json_object:
        payload["response_format"] = {"type": "json_object"}
    if top_p is not None:
        payload["top_p"] = top_p
    return dumps(payload)


def model_payload(system, model_context, temperature):
    return chat_payload([
        {"role": "system", "content": system},
        {"role": "user", "content": dumps(model_context)},
    ], temperature)


def prepare(catalog, custom, title, query, state, history, *, export_prompts=None):
    result = {"call_model": "no", "payload": "", "answer": "", "context": {}}
    if type(custom) not in (int, float) or custom not in (1, 2, 3):
        result["answer"] = error_answer("invalid_custom", "Custom 只接受 1、2 或 3。")
        return result

    requested_title = title.strip()
    scene_title = state.get("scene_title", requested_title)
    if scene_title != requested_title:
        result["answer"] = error_answer("scenario_changed", "本会话已绑定训练场景。切换场景时请新建会话。")
        return result
    scene = catalog.get(scene_title)
    if scene is None:
        result["answer"] = error_answer("unknown_scenario", "未找到该场景，请检查 title 是否与场景标题一致。")
        return result

    if state.get("report"):
        result["answer"] = (
            state["report"] if custom == 3 else error_answer("session_finished", "本次训练已结束，请新建会话开始训练。")
        )
        return result
    if custom != 1 and not history:
        result["answer"] = error_answer("no_dialogue", "请先用 Custom=1 完成至少一轮角色对话。")
        return result

    model_context = None
    if custom == 1:
        if not query.strip():
            result["answer"] = error_answer("empty_query", "请输入要对 NPC 说的话。")
            return result
        if export_prompts:
            model_context = export_role_context(scene, state, history, query)
    elif custom == 2:
        if state.get("feedback_turn") == len(history):
            result["answer"] = state["feedback"]
            return result
        if state["stage"] == 5:
            result["answer"] = dumps(completed_feedback(state["score"]))
            return result
        if export_prompts:
            model_context = export_coach_context(scene, state, history)
    elif export_prompts:
        model_context = export_report_context(scene, state, history)

    result["call_model"] = "yes"
    result["context"] = {
        "mode": int(custom),
        "scene_title": scene_title,
        "next_goal": goal_for(scene, state["stage"] + 1) if custom == 2 else "",
        "current_goal": goal_for(scene, state["stage"]) if custom == 2 else "",
        "dimensions": dimension_names(scene) if custom == 3 else [],
    }
    if model_context is not None:
        result["payload"] = model_payload(export_prompts[custom], model_context, 0.4 if custom == 1 else 0.2)
    return result


def required_strings(value, keys, label=""):
    if not isinstance(value, dict):
        raise ModelOutputError(f"{label or 'response'} must be an object")
    result = {}
    for key in keys:
        text = value.get(key)
        if not isinstance(text, str) or not text.strip():
            field = f"{label}.{key}" if label else key
            raise ModelOutputError(f"{field} must be a nonempty string")
        result[key] = text.strip()
    return result


def model_integer(value, field):
    if type(value) is int or (type(value) is float and value.is_integer()):
        return int(value)
    if isinstance(value, str) and re.fullmatch(r"[0-9]{1,2}", value.strip()):
        return int(value)
    raise ModelOutputError(f"{field} must be an integer")


def resistance_start(state, classification):
    streak = 0 if classification == "High_Skill" else state.get("streak", 0) + 1
    score = state.get("score", 8)
    return (score + 2, 0) if streak == 3 else (score, streak)


def resistance(state, classification, intensity):
    if classification not in USER_CLASSES or type(intensity) is not int:
        raise ModelOutputError("invalid user_strategy or intensity")
    if intensity not in ((0,) if classification == "Neutral" else (1, 2)):
        raise ModelOutputError("intensity does not match user_strategy")
    base_score, streak = resistance_start(state, classification)
    delta = {"High_Skill": -intensity, "Neutral": 0, "Low_Skill": intensity}[classification]
    score = min(10, max(0, base_score + delta))
    category = "High_Resistance" if score >= 8 else "Ambivalence" if score >= 4 else "Compliance"
    return score, streak, category


def normalize_user_strategy(strategy):
    for item in USER_CLASSES:
        if item.casefold() == strategy.casefold():
            return item
    raise ModelOutputError("invalid user strategy classification")


def validate_perception(data, state):
    user_tom = required_strings(data.get("user_tom"), TOM_FIELDS, "user_tom")
    user_strategy = required_strings(data, ("user_strategy",))["user_strategy"]
    classification = normalize_user_strategy(user_strategy)
    intensity = model_integer(data.get("intensity"), "intensity")
    score, streak, category = resistance(state, classification, intensity)
    return {
        "user_tom": user_tom, "user_strategy": classification, "intensity": intensity,
        "score": score, "streak": streak, "strategy_sort": category,
    }


def validate_reflection(data, category):
    npc_tom = required_strings(data.get("npc_tom"), TOM_FIELDS, "npc_tom")
    chosen = required_strings(data, ("strategy_id",))["strategy_id"]
    identifier = re.match(r"(HR|MR|LR)[_-]([0-9]{1,2})(?=$|[\s.:：])", chosen, re.IGNORECASE)
    strategy_id = f"{identifier[1].upper()}_{int(identifier[2]):02}" if identifier else ""
    strategy = STRATEGIES[category].get(strategy_id)
    if strategy is None:
        raise ModelOutputError(f"strategy_id must be selected from {category}")
    return {"npc_tom": npc_tom, "strategy_id": strategy_id, "strategy": strategy}


def assemble_turn(perception, reflection, bot, context, state, turn_number, query):
    user_tom, npc_tom = perception["user_tom"], reflection["npc_tom"]
    new_state = {
        **state,
        "scene_title": context["scene_title"],
        "stage": state.get("stage", 1),
        "score": perception["score"],
        "streak": perception["streak"],
        "strategy_id": reflection["strategy_id"],
        "npc_tom": npc_tom,
        "user_tom": user_tom,
    }
    turn = {"轮次": turn_number, "user": query, "bot": bot}
    answer = {
        "轮次": turn_number,
        "user_message": query,
        **{f"user_{key}": value for key, value in user_tom.items()},
        "user_strategy": perception["user_strategy"],
        **{f"bot_{key}": value for key, value in npc_tom.items()},
        "strategy_sort": perception["strategy_sort"],
        "strategy": reflection["strategy"],
        "bot": bot,
    }
    return new_state, turn, answer


def complete_turn(data, context, state, turn_number, query):
    perception = validate_perception(data, state)
    reflection = validate_reflection(data, perception["strategy_sort"])
    bot = required_strings(data, ("bot",))["bot"]
    return assemble_turn(perception, reflection, bot, context, state, turn_number, query)


def completed_feedback(score):
    return {
        "current_stage": 5,
        "score": score,
        "goal_content": "完成",
        "strategy_name": "确认后续行动",
        "strategy_description": "确认已达成的共识和后续行动，结束本次训练。",
        "example_sentence": "那我们就按刚才商量的做，之后再一起看看效果。",
    }


def read_stage_success(data):
    success = data.get("is_success")
    if isinstance(success, str):
        success = {"true": True, "false": False}.get(success.strip().lower())
    if type(success) is not bool:
        raise ModelOutputError("is_success must be boolean")
    return success


def stage_after_judgment(state, success):
    stage = state["stage"]
    if success and stage <= len(STAGE_THRESHOLDS) and state["score"] <= STAGE_THRESHOLDS[stage - 1]:
        return stage + 1
    return stage


def complete_feedback(data, context, state, turn_number):
    stage = stage_after_judgment(state, read_stage_success(data))
    score = state["score"]
    goal = context["next_goal"] if stage > state["stage"] else context["current_goal"]
    answer = {
        "current_stage": stage,
        "score": max(score, DISPLAY_FLOORS[stage - 1]) if stage < 5 else score,
        "goal_content": goal,
        **required_strings(data, FEEDBACK_FIELDS),
    }
    return {**state, "stage": stage, "feedback_turn": turn_number, "feedback": dumps(answer)}, answer


def report_score(value, legacy_last_dimension):
    scale = None
    if isinstance(value, str):
        match = re.fullmatch(r"([0-9]{1,3})(?:\s*/\s*(10|100))?\s*分?", value.strip())
        if not match:
            raise ModelOutputError("dimension score must be an integer")
        value = int(match[1])
        scale = int(match[2]) if match[2] else None
    score = model_integer(value, "dimension score")
    if legacy_last_dimension and (scale == 100 or (scale is None and score > 10)) and 0 <= score <= 100:
        return (score + 5) // 10
    if scale == 100 or not 0 <= score <= 10:
        raise ModelOutputError("dimension score must be between 0 and 10")
    return score


def complete_report(data, expected_names):
    legacy_array = isinstance(data, list)
    if legacy_array:
        strength_fields = ("strengths_01", "strengths_02", "strengths_03")
        strengths = list(required_strings(data[0] if data else None, strength_fields).values())
        dimensions = data[1:]
        # LLM 11's example repeats dimension one before listing dimensions two through four.
        if len(dimensions) == len(expected_names) + 1 and all(
            isinstance(row, dict) and row.get("dimension") == expected_names[0] for row in dimensions[:2]
        ):
            dimensions = [dimensions[0], *dimensions[2:]]
    else:
        strengths = data.get("strengths")
        dimensions = data.get("dimensions")
    if not isinstance(strengths, list) or len(strengths) != 3 or any(
        not isinstance(item, str) or not item.strip() for item in strengths
    ):
        raise ModelOutputError("expected three nonempty strengths")
    if not isinstance(dimensions, list) or len(dimensions) != len(expected_names):
        raise ModelOutputError("invalid number of dimensions")
    answer = [{f"strengths_{index:02}": value.strip() for index, value in enumerate(strengths, 1)}]
    for index, (name, row) in enumerate(zip(expected_names, dimensions), 1):
        fields = required_strings(row, ("dimension", "justification", "suggestion"))
        if fields["dimension"] != name:
            raise ModelOutputError("invalid dimension name or order")
        score = report_score(row.get("score"), legacy_array and index == len(expected_names))
        answer.append({**fields, "score": score})
    return answer


def stream_completion(body):
    content = []
    finish_reason = None
    refused = False
    done = False
    saw_choice = False
    for line in body.splitlines():
        if not line.startswith("data:"):
            continue
        event = line[5:].strip()
        if event == "[DONE]":
            done = True
            break
        if not event:
            continue
        try:
            frame = json.loads(event)
        except ValueError:
            raise UpstreamResponseError("invalid JSON in upstream SSE event") from None
        choices = frame.get("choices", []) if isinstance(frame, dict) else None
        if not isinstance(choices, list) or (isinstance(frame, dict) and "error" in frame):
            raise UpstreamResponseError("upstream SSE returned an error event")
        for choice in choices:
            if not isinstance(choice, dict) or choice.get("index", 0) != 0:
                continue
            saw_choice = True
            delta = choice.get("delta")
            if isinstance(delta, dict):
                if isinstance(delta.get("content"), str):
                    content.append(delta["content"])
                refused = refused or bool(delta.get("refusal"))
            if choice.get("finish_reason") is not None:
                finish_reason = choice["finish_reason"]
    if not saw_choice or (not done and finish_reason is None):
        raise UpstreamResponseError("upstream SSE ended without a complete choice")
    return {"choices": [{
        "finish_reason": finish_reason,
        "message": {"content": "".join(content), "refusal": refused},
    }]}


def completion_envelope(body):
    body = body.strip().lstrip("\ufeff").strip()
    if body.startswith(("data:", "event:", "id:", "retry:", ":")):
        return stream_completion(body)
    try:
        return json.loads(body)
    except ValueError:
        if not body:
            reason = "empty upstream HTTP body"
        elif body.startswith("<"):
            reason = "upstream HTTP body contains markup"
        else:
            reason = "upstream HTTP body is not JSON or SSE"
        raise UpstreamResponseError(reason) from None


def response_object(body, *, allow_array=False):
    response = completion_envelope(body)
    choices = response.get("choices") if isinstance(response, dict) else None
    if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
        raise UpstreamResponseError("upstream response has no completion choice")
    choice = choices[0]
    message = choice.get("message")
    if choice.get("finish_reason") == "content_filter" or (isinstance(message, dict) and message.get("refusal")):
        raise ModelOutputError("response refused or filtered")
    if choice.get("finish_reason") not in (None, "stop"):
        raise ModelOutputError("model did not finish the response")
    data = message.get("content") if isinstance(message, dict) else None
    if isinstance(data, str):
        data = data.lstrip("\ufeff").strip()
        fenced = re.fullmatch(r"```(?:json)?[ \t]*\r?\n(.*?)```", data, re.IGNORECASE | re.DOTALL)
        if fenced:
            data = fenced[1]
        try:
            data = json.loads(data)
        except ValueError:
            raise ModelOutputError("completion content is not valid JSON") from None
    if not isinstance(data, dict) and not (allow_array and isinstance(data, list)):
        if allow_array:
            raise ModelOutputError("completion content must be a JSON object or array")
        raise ModelOutputError("completion content must be a JSON object")
    return data


def validate_completion(status_code, body, validator, *, allow_array=False):
    if not 200 <= status_code < 300:
        return None, error_answer("model_request_failed", f"模型接口返回 HTTP {status_code}，本轮未保存。")
    try:
        return validator(response_object(body, allow_array=allow_array)), ""
    except UpstreamResponseError as error:
        return None, dumps({
            "error": "invalid_upstream_response",
            "message": "AxonHub 未返回完整的模型响应，本轮未保存。请重试。",
            "validation": str(error),
        })
    except ModelOutputError as error:
        return None, dumps({
            "error": "invalid_model_output",
            "message": "模型返回未通过格式校验，本轮未保存。请重试。",
            "validation": str(error),
        })


def finish(status_code, body, context, state, history, query):
    def complete(data):
        mode = context["mode"]
        if mode == 1:
            new_state, turn, answer = complete_turn(data, context, state, len(history) + 1, query)
            return {"write": "turn", "state": new_state, "turn": turn, "answer": dumps(answer)}
        if mode == 2:
            new_state, answer = complete_feedback(data, context, state, len(history))
        else:
            answer = complete_report(data, context["dimensions"])
            new_state = {**state, "report": dumps(answer)}
        return {"write": "state", "state": new_state, "turn": {}, "answer": dumps(answer)}

    result, error = validate_completion(status_code, body, complete, allow_array=context["mode"] == 3)
    if error:
        return {"write": "none", "state": state, "turn": {}, "answer": error}
    return result
