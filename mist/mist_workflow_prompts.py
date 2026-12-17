"""Render the original Dify templates for the local Mist API."""

import re
from pathlib import Path

import yaml

from mist_runtime import (
    EMOTIONS, STRATEGIES, TOM_FIELDS, chat_payload, dumps, model_integer,
    normalize_user_strategy, required_strings, resistance, resistance_start,
)


STAGE_NODES = ("LLM 16", "LLM 17", "LLM 18", "LLM 19")
ROLE_NODES = ("LLM Perception", "strategy_class", "LLM Reflection", "LLM 15", "LLM mouth")
VARIABLE = re.compile(r"\{\{#([^#]+)#\}\}")


def load_workflow_prompts():
    workflow_path = Path(__file__).with_name("mist.yml")
    workflow = yaml.safe_load(workflow_path.read_text(encoding="utf-8"))["workflow"]
    nodes = {node["data"]["title"]: node["data"] for node in workflow["graph"]["nodes"]}
    return {name: nodes[name] for name in (*ROLE_NODES, *STAGE_NODES, "feedback", "LLM 11")}


def render_payload(node, values, *, json_object=True):
    messages = [{
        "role": template["role"],
        "content": VARIABLE.sub(lambda match: values[match[1]], template["text"]),
    } for template in node["prompt_template"]]
    parameters = node["model"]["completion_params"]
    return chat_payload(messages, parameters["temperature"], json_object=json_object, top_p=parameters.get("top_p"))


def scene_values(scene):
    return {
        "conversation.title": scene["scenario_info"]["title"],
        "conversation.scenario_description": scene["scenario_info"]["description"],
        "conversation.name": scene["llm_character_info"]["name"],
    }


def role_values(scene, state, history, query):
    profile = scene["llm_character_info"]
    npc_tom = state.get("npc_tom", profile["initial_tom"])
    user_tom = state.get("user_tom", {})
    previous_id = state.get("strategy_id", "")
    previous_strategy = next((library[previous_id] for library in STRATEGIES.values() if previous_id in library), "")
    return {
        **scene_values(scene),
        **{f"conversation.{key}": scene["scenario_info"][key] for key in ("time", "location")},
        **{f"conversation.{key}": profile[key] for key in ("role", "personality", "llm_goal", "private_knowledge")},
        **{f"conversation.{key}": npc_tom[key] for key in TOM_FIELDS},
        **{f"conversation.user_{key}": user_tom.get(key, "") for key in TOM_FIELDS},
        "conversation.last_history": dumps(history[-5:]),
        "conversation.strategy": previous_strategy,
        "conversation.emotion_space": EMOTIONS,
        "sys.query": query,
    }


def read_perception(data):
    fields = required_strings(data, tuple(f"user_{key}" for key in TOM_FIELDS))
    return {key: fields[f"user_{key}"] for key in TOM_FIELDS}


def read_strategy_class(data):
    return normalize_user_strategy(required_strings(data, ("user_strategy_sort",))["user_strategy_sort"])


def reflection_payload(prompts, values, state, user_tom, classification):
    score, _ = resistance_start(state, classification)
    return render_payload(prompts["LLM Reflection"], {
        **values,
        **{f"llm.structured_output.user_{key}": user_tom[key] for key in TOM_FIELDS},
        "conversation.score": str(score),
        "1765461971934.structured_output.user_strategy_sort": classification,
    })


def read_reflection(data, state, classification):
    npc_tom = required_strings(data.get("updated_self_tom"), TOM_FIELDS, "updated_self_tom")
    proposed = model_integer(data.get("adherence_score"), "adherence_score")
    intensities = (0,) if classification == "Neutral" else (1, 2)
    # Interpret the model's score using the local turn rules, including the streak adjustment.
    candidates = [resistance(state, classification, intensity) for intensity in intensities]
    score, streak, category = min(candidates, key=lambda option: abs(option[0] - proposed))
    return {"npc_tom": npc_tom, "score": score, "streak": streak, "strategy_sort": category}


def strategy_payload(prompts, values, category):
    return render_payload(prompts["LLM 15"], {
        **values,
        "1763965569284.main_strategy": "\n".join(STRATEGIES[category].values()),
    })


def reply_payload(prompts, values, reflection):
    return render_payload(prompts["LLM mouth"], {
        **values,
        **{f"conversation.{key}": reflection["npc_tom"][key] for key in TOM_FIELDS},
        "conversation.strategy": reflection["strategy"],
    })


def stage_judge_payload(prompts, scene, stage, history):
    goal = f"sub_goal_{stage:02}"
    rubric = f"sub_goal_judge_{stage:02}"
    return render_payload(prompts[STAGE_NODES[stage - 1]], {
        **scene_values(scene),
        f"conversation.{goal}": scene["sub_goal"][goal],
        f"conversation.{rubric}": scene["sub_goal_judge"][rubric],
        "conversation.last_history": dumps(history[-5:]),
        "sys.query": history[-1]["user"],
        "conversation.llm_response": history[-1]["bot"],
    })


def feedback_payload(prompts, scene, goal, history):
    return render_payload(prompts["feedback"], {
        **scene_values(scene),
        "conversation.goal_content": goal,
        "conversation.last_history": dumps(history[-5:]),
        "conversation.llm_response": history[-1]["bot"],
    })


def report_payload(prompts, scene, history):
    conversation = [{
        "轮次": turn["轮次"], "user_message": turn["user"], "bot_message": turn["bot"],
    } for turn in history]
    return render_payload(prompts["LLM 11"], {
        **scene_values(scene),
        "conversation.user_goal": scene["user_goal"],
        "conversation.dimensions": scene["dimensions"],
        "conversation.dimensions_judge": scene["dimensions_judge"],
        "conversation.conversation_history": dumps(conversation),
    }, json_object=False)
