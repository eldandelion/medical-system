# Mist 沟通训练 API

Mist 提供场景对话、策略辅导和综合报告。三项操作共用 `POST /v1/chat-messages`，由请求体中的 `inputs.Custom` 选择。

| `inputs.Custom` | 操作 | 返回结果 `data` |
|---|---|---|
| `1` | 发送用户发言并生成 NPC 回复 | 回复、轮次和策略信息 |
| `2` | 推荐下一步沟通策略并更新阶段 | 当前阶段、目标、策略说明和示例话术 |
| `3` | 结束会话并生成综合报告 | 三条优点和四项维度评估 |

## 接入地址与鉴权

`BASE_URL` 为服务提供方给出的访问地址。下文使用 `https://mist.example.com` 作为占位地址，请替换为实际地址。`BASE_URL` 不包含 `/v1`。

发送 JSON 时使用 `Content-Type: application/json`。如果部署启用了鉴权，请在 `GET /v1/scenarios` 和 `POST /v1/chat-messages` 请求中携带服务提供方发放的 `Authorization: Bearer <MIST_API_KEY>`。`GET /health` 可用于检查服务是否就绪。

| 方法与路径 | 用途 |
|---|---|
| `GET /health` | 返回服务状态和可用场景数量，例如 `{"status":"ok","scenarios":25}` |
| `GET /v1/scenarios` | 返回可选场景列表。每项包含 `title`、`description` 和 `user_goal`，列表位于 `data` 字段 |
| `POST /v1/chat-messages` | 角色对话、策略推荐与阶段更新、综合报告 |
| `GET /openapi.json` | OpenAPI 定义 |
| `GET /docs` | Swagger 交互文档 |

## 请求字段

| 字段 | 类型 | 用法 |
|---|---|---|
| `inputs.Custom` | 整数 | 必填，取 `1`、`2` 或 `3` |
| `inputs.title` | 字符串 | 首次调用 `Custom=1` 时必填，使用场景列表中的 `title`。续聊可省略；如提供，须与当前会话的标题一致 |
| `query` | 字符串 | `Custom=1` 时必填，为用户本轮发言。`Custom=2` 和 `Custom=3` 可省略 |
| `conversation_id` | 字符串 | 首次调用留空或省略；后续使用服务返回的会话 ID |
| `user` | 字符串 | 调用方分配的用户标识，同一会话始终传相同的值。省略时默认为 `local` |
| `response_mode` | 字符串 | `blocking` 为默认值；`streaming` 返回 SSE 事件 |

按顺序调用同一会话。例如先用 `1` 拿回复，再按需调用 `2`，训练结束时调用 `3`。切换场景时，使用新的场景标题发起一次新会话。

## `Custom=1` 生成回复

首次请求建立会话。成功后保存返回的 `conversation_id`，后续用同一个 ID 和 `user` 发送新发言。

服务使用原始 Dify 工作流中的五个提示词。感知分析用户发言，策略分类判断用户的沟通方式，反思更新 NPC 心理状态，策略选择挑选回复策略，回复生成 NPC 台词。整个回合通过校验后保存。客户端提交一条 HTTP 请求并等待完整结果。

首次请求体示例

```json
{
  "inputs": {"Custom": 1, "title": "职场功劳争夺战"},
  "query": "陈卓，方便一起复盘这次项目汇报吗？",
  "user": "demo-user",
  "response_mode": "blocking"
}
```

续聊请求体示例

```json
{
  "inputs": {"Custom": 1},
  "conversation_id": "9e4132ba-2923-4168-b967-4e3cd494fe16",
  "user": "demo-user",
  "query": "我们先把各自负责的工作梳理一下吧。"
}
```

成功响应中的 `data` 示例

```json
{
  "轮次": 1,
  "user_message": "陈卓，方便一起复盘这次项目汇报吗？",
  "user_emotion": "平静",
  "user_belief": "需要复盘此次汇报",
  "user_intention": "发起讨论",
  "user_strategy": "High_Skill",
  "bot_emotion": "平静，警觉",
  "bot_belief": "需要先了解对方的关切",
  "bot_intention": "确认对方希望复盘的内容",
  "strategy_sort": "Ambivalence",
  "strategy": "MR_06.理性反对:认可大方向，但指出具体的、合理的执行难点。这是最建设性的阻碍。",
  "bot": "可以聊，不过我一会儿还有会。你最想先说哪部分？"
}
```

面向用户展示 `data.bot`。`轮次` 从 `1` 开始，只有成功保存的角色对话才增加轮次。`user_strategy` 取 `High_Skill`、`Neutral` 或 `Low_Skill`，`strategy_sort` 取 `High_Resistance`、`Ambivalence` 或 `Compliance`。双方的 `emotion`、`belief` 和 `intention` 字段用于呈现模型对心理状态的推断。

## `Custom=2` 推荐策略与更新阶段

至少完成一轮角色对话后可调用。服务先用本阶段的判定提示词评估已保存的对话，再根据判定结果与阻力分确定阶段，最后调用辅导提示词生成建议。客户端等待两次模型调用的完整结果。同一轮重复调用会返回该轮已生成的辅导内容。

请求体示例

```json
{
  "inputs": {"Custom": 2},
  "conversation_id": "9e4132ba-2923-4168-b967-4e3cd494fe16",
  "user": "demo-user"
}
```

成功响应中的 `data` 示例

```json
{
  "current_stage": 2,
  "score": 6,
  "goal_content": "澄清事实, 通过具体例子指出自己在项目中的贡献。",
  "strategy_name": "用具体事实开场",
  "strategy_description": "说明自己负责过的一项工作，以及它对项目的具体影响。",
  "example_sentence": "我先说一个例子，前期的客户需求梳理是我负责的。"
}
```

`current_stage` 是本次评估后的阶段编号，`1`–`4` 表示训练中的阶段，`5` 表示阶段目标已完成。`score` 是 0–10 的阻力展示分，分数越高表示 NPC 越抗拒。展示分可能受阶段下限影响，阶段判断使用内部实际阻力分。阶段达到 `5` 后，调用 `Custom=3` 获取综合报告。

## `Custom=3` 结束会话并生成综合报告

至少完成一轮角色对话后可调用，任何训练阶段均可结束。报告依据当前会话的完整对话生成。生成成功后，会话结束；再次调用 `Custom=3` 可以取得已生成的报告。

请求体示例

```json
{
  "inputs": {"Custom": 3},
  "conversation_id": "9e4132ba-2923-4168-b967-4e3cd494fe16",
  "user": "demo-user"
}
```

成功响应中的 `data` 是一个包含 5 个对象的数组。第一个对象包含 `strengths_01`、`strengths_02`、`strengths_03`。后四个对象各有 `dimension`、`score`、`justification`、`suggestion`。维度的名称和顺序由场景决定，`score` 为 0–10 的整数。

```json
[
  {
    "strengths_01": "开场语气平和。",
    "strengths_02": "清楚表达了复盘意图。",
    "strengths_03": "给对方留出了回应空间。"
  },
  {
    "dimension": "非暴力沟通与情绪控制",
    "score": 8,
    "justification": "用询问的方式开启讨论，有助于降低对抗。",
    "suggestion": "接着描述一项可观察的事实。"
  },
  {
    "dimension": "事实引用与逻辑说服",
    "score": 4,
    "justification": "提出了复盘，但举例还不充分。",
    "suggestion": "补充一项具体贡献及其结果。"
  },
  {
    "dimension": "关系维护与面子给与",
    "score": 7,
    "justification": "开口前询问对方是否方便。",
    "suggestion": "同时认可对方在项目中的贡献。"
  },
  {
    "dimension": "解决方案的可执行性",
    "score": 4,
    "justification": "双方尚未约定后续行动。",
    "suggestion": "提出一个具体的复盘时间。"
  }
]
```

## 响应格式

`blocking` 模式成功时返回 HTTP `200` 和 JSON 对象。以上三个操作的结果示例对应外层的 `data` 字段。

| 字段 | 说明 |
|---|---|
| `conversation_id` | 后续调用使用的会话 ID |
| `data` | 已解析的业务结果。对话和辅导为对象，报告为数组 |
| `answer` | `data` 序列化后的 JSON 字符串 |
| `id`、`message_id` | 本次响应的消息 ID，两个字段值相同 |
| `event`、`mode` | 分别为 `message` 和 `advanced-chat` |
| `created_at` | 响应生成时间，Unix 时间戳，单位为秒 |
| `metadata` | 元数据对象，当前返回 `{}` |

`streaming` 模式成功时返回 `text/event-stream`。第一个 `data:` 事件的 `event` 是 `message`，包含一份完整的业务响应。第二个 `data:` 事件的 `event` 是 `message_end`，包含 `conversation_id`、`message_id` 和 `metadata`。完整结果准备好后才发送事件。

## 重试与错误处理

可在请求头中设置 `Idempotency-Key`，每个新操作使用一个新的值，例如 UUID。如果连接中断或超时且调用方无法确认结果，用**相同的请求体、`user` 和幂等键**重试。如果请求已经成功保存，服务会返回已保存的结果。相同 `user` 下，已使用的键与不同请求体组合会返回 `409 idempotency_conflict`。

常见错误返回 JSON 对象，包含 `code` 和 `message`。请求字段校验失败的 `422` 响应使用 `detail` 数组。

| HTTP 状态 | `code` | 处理方式 |
|---|---|---|
| `400` | `title_required`、`empty_query` | 检查首轮场景标题和角色对话的发言内容 |
| `401` | `unauthorized` | 检查服务方提供的 Bearer Token |
| `404` | `unknown_scenario`、`conversation_not_found` | 检查场景列表、会话 ID 和对应的 `user` |
| `409` | `no_dialogue` | 先完成至少一轮 `Custom=1` |
| `409` | `session_finished`、`scenario_changed` | 已结束会话可用 `Custom=3` 取报告。继续训练或切换场景请新建会话 |
| `409` | `conversation_conflict`、`idempotency_conflict` | 等待同会话上一请求完成。新操作使用新的幂等键 |
| `422` | 参见 `detail` | 检查字段类型和取值，特别是 `Custom` 是否为整数 |
| `502`、`504` | `model_unavailable`、`model_tls_error`、`model_request_failed`、`invalid_upstream_response`、`invalid_model_output`、`model_timeout` | 本次操作未保存。可用同一个幂等键重试；持续报错时向服务方提供 HTTP 状态和错误码 |

## Python 调用示例

示例使用 Python 标准库，依次完成一轮对话、一次辅导和一次复盘。运行前设置 `MIST_BASE_URL`。如果部署启用了鉴权，同时设置 `MIST_API_KEY`。

```python
import json
import os
from urllib.request import Request, urlopen
from uuid import uuid4


base_url = os.environ["MIST_BASE_URL"].rstrip("/")
api_key = os.environ.get("MIST_API_KEY")
user = "demo-user"


def call_api(payload):
    headers = {
        "Content-Type": "application/json",
        "Idempotency-Key": str(uuid4()),
    }
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    request = Request(
        f"{base_url}/v1/chat-messages",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    timeout = {1: 900, 2: 360, 3: 180}[payload["inputs"]["Custom"]]
    with urlopen(request, timeout=timeout) as response:
        return json.load(response)


reply = call_api({
    "inputs": {"Custom": 1, "title": "职场功劳争夺战"},
    "query": "陈卓，方便一起复盘这次项目汇报吗？",
    "user": user,
})
print(reply["data"]["bot"])

session = {"user": user, "conversation_id": reply["conversation_id"]}
feedback = call_api({**session, "inputs": {"Custom": 2}})
print(feedback["data"]["example_sentence"])

report = call_api({**session, "inputs": {"Custom": 3}})
print(json.dumps(report["data"], ensure_ascii=False, indent=2))
```
