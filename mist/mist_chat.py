"""Interactive terminal client for the local Mist service."""

import argparse
import json
import os
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from uuid import uuid4


PAGE_SIZE = 12


class ClientError(Exception):
    pass


def request_json(base_url, path, api_key, body=None, request_key=None):
    payload = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    request = Request(base_url + path, data=payload, headers={"Accept": "application/json"})
    if payload is not None:
        request.add_header("Content-Type", "application/json")
    if api_key:
        request.add_unredirected_header("Authorization", "Bearer " + api_key)
    if request_key:
        request.add_header("Idempotency-Key", request_key)
    if payload is None:
        timeout = 10
    else:
        mode = body.get("inputs", {}).get("Custom")
        timeout = {1: 900, 2: 360}.get(mode, 180)
    try:
        with urlopen(request, timeout=timeout) as response:
            return json.load(response)
    except HTTPError as error:
        with error:
            try:
                details = json.load(error)
            except ValueError:
                details = {}
        message = details.get("message") if isinstance(details, dict) else None
        raise ClientError(message or f"服务返回 HTTP {error.code}。") from None
    except (URLError, OSError) as error:
        raise ClientError(f"无法连接 Mist 服务 {base_url}（{error}）。") from None
    except ValueError:
        raise ClientError("Mist 服务返回的内容无法解析。") from None


def choose_scene(scenes):
    indexed = list(enumerate(scenes, 1))
    matches = indexed
    page = 0
    while True:
        pages = max(1, (len(matches) + PAGE_SIZE - 1) // PAGE_SIZE)
        print(f"\n场景  第 {page + 1}/{pages} 页，共 {len(matches)} 个")
        for number, scene in matches[page * PAGE_SIZE:(page + 1) * PAGE_SIZE]:
            print(f"{number:>3}  {scene['title']}")
        choice = input("编号或标题关键词（n 下一页，p 上一页，/all 全部，/quit 退出）> ").strip()
        if choice == "/quit":
            return None
        if choice == "n":
            page = min(page + 1, pages - 1)
        elif choice == "p":
            page = max(0, page - 1)
        elif choice == "/all":
            matches, page = indexed, 0
        elif choice.isdecimal() and len(choice) <= len(str(len(scenes))):
            number = int(choice)
            if 1 <= number <= len(scenes):
                return scenes[number - 1]
            print("请输入有效的场景编号。")
        elif choice:
            keyword = choice.casefold()
            matches = [(number, scene) for number, scene in indexed if keyword in scene["title"].casefold()]
            page = 0
            if len(matches) == 1:
                return matches[0][1]
            if not matches:
                print("没有匹配的标题。试试其他关键词，或输入 /all 查看全部。")


def print_report(report):
    print("\n综合报告")
    for strength in report[0].values():
        print(f"- {strength}")
    for row in report[1:]:
        print(f"\n{row['dimension']}  {row['score']}/10")
        print(row["justification"])
        print(f"建议  {row['suggestion']}")


def chat(scene, send, user):
    print(f"\n{scene['title']}\n{scene['description']}")
    print(f"目标  {scene['user_goal']}")
    print("输入发言开始。/hint 要建议，/report 结束并复盘，/scene 换场景，/quit 退出。")
    conversation_id = ""
    pending = None
    while True:
        query = input("\n你> ").strip()
        if not query:
            continue
        if query == "/quit":
            return False
        if query == "/scene":
            return True
        custom = {"/hint": 2, "/report": 3}.get(query, 1)
        if custom == 1 and query.startswith("/"):
            print("可用命令  /hint  /report  /scene  /quit")
            continue
        if custom != 1 and not conversation_id:
            print("先和 NPC 对话一轮。")
            continue

        request_input = {"Custom": custom}
        if not conversation_id:
            request_input["title"] = scene["title"]
        message = {"inputs": request_input, "conversation_id": conversation_id, "user": user}
        if custom == 1:
            message["query"] = query
        # A manual retry of identical input reuses the key if the response was lost.
        if pending is None or pending[0] != message:
            pending = (message, str(uuid4()))
        try:
            response = send("/v1/chat-messages", *pending)
        except ClientError as error:
            print(error, file=sys.stderr)
            continue
        pending = None
        conversation_id = response["conversation_id"]
        result = response["data"]
        if custom == 1:
            print(f"NPC> {result['bot']}")
        elif custom == 2:
            print(f"教练  第 {result['current_stage']} 阶段 · {result['goal_content']}")
            print(f"{result['strategy_name']}  {result['strategy_description']}")
            print(f"可以试着说  {result['example_sentence']}")
        else:
            print_report(result)
            return True


def main():
    parser = argparse.ArgumentParser(description="在终端选择 Mist 场景并练习对话。")
    parser.add_argument("--url", default=os.environ.get("MIST_URL", "http://127.0.0.1:8765"), help="Mist 服务地址")
    parser.add_argument("--user", default="terminal", help="会话所属用户")
    args = parser.parse_args()
    base_url = args.url.rstrip("/")
    try:
        parts = urlsplit(base_url)
        valid_url = parts.scheme in ("http", "https") and parts.hostname and not parts.query and not parts.fragment
    except ValueError:
        valid_url = False
    if not valid_url:
        parser.error("--url 需要一个 HTTP 或 HTTPS 服务地址")
    api_key = os.environ.get("MIST_API_KEY", "").strip()

    def send(path, body=None, request_key=None):
        return request_json(base_url, path, api_key, body, request_key)

    try:
        scenes = send("/v1/scenarios")["data"]
        if not scenes:
            raise ClientError("当前服务没有可用场景。")
        while (scene := choose_scene(scenes)) is not None:
            if not chat(scene, send, args.user):
                break
    except (EOFError, KeyboardInterrupt):
        print()
    except ClientError as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
