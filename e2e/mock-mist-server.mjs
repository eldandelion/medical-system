#!/usr/bin/env node
/**
 * Deterministic local stub of the Mist service (mist/mist_service.py) for E2E runs.
 *
 * Usage: node e2e/mock-mist-server.mjs [--port 18765] [--host 127.0.0.1]
 * Env: MIST_MOCK_PORT (port fallback), MIST_API_KEY (optional Bearer check).
 *
 * Mirrors the subset of the real contract used by backend MistHttpClient:
 *   GET  /health           -> { status, scenarios, prompt_version }
 *   GET  /v1/scenarios     -> { data: [{ title, description, user_goal }] }
 *   POST /v1/chat-messages -> { event, mode, id, conversation_id, created_at, answer, data, metadata, message_id }
 * Custom=1 (dialogue), Custom=2 (coaching), Custom=3 (report); risk signals mirror mist/mist_risk.py.
 */

import http from 'node:http';
import { randomUUID } from 'node:crypto';

const PROMPT_VERSION = 'RCT_PROTOCOL_20261207_v1';
const API_KEY = process.env.MIST_API_KEY || '';
const MAX_BODY_BYTES = 1024 * 1024;

const SELF_HARM_KEYWORDS = ['想死', '自杀', '自残', '割腕', '活不下去了', '不如死了', '结束生命', '轻生'];
const DISTRESS_KEYWORDS = ['撑不住了', '崩溃', '绝望', '受不了了想要离开'];

function parseArgs(argv) {
  const out = { host: '127.0.0.1', port: Number(process.env.MIST_MOCK_PORT || 18765) };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port' && argv[i + 1]) {
      out.port = Number(argv[++i]);
    } else if (argv[i] === '--host' && argv[i + 1]) {
      out.host = argv[++i];
    }
  }
  if (!Number.isInteger(out.port) || out.port <= 0 || out.port > 65535) {
    throw new Error('Invalid --port value');
  }
  return out;
}

function screenUserText(text) {
  if (!text) return [];
  const signals = [];
  for (const [signalType, severity, keywords] of [
    ['MIST_SELF_HARM_MENTION', 'HIGH', SELF_HARM_KEYWORDS],
    ['MIST_DISTRESS', 'MEDIUM', DISTRESS_KEYWORDS],
  ]) {
    const matched = keywords.find((keyword) => text.includes(keyword));
    if (matched) signals.push({ signal_type: signalType, severity, matched_rule: matched });
  }
  return signals;
}

const BOT_REPLIES = [
  '你好呀，我们周末确实有活动，你想了解时间安排还是报名方式呢？',
  '听起来你最近挺不好受的，谢谢你愿意说出来。可以先和身边信任的人聊聊，也可以联系学校心理中心获得支持。',
  '好的，我把你想了解的内容再说明一下，你还有什么想问的吗？',
];

const STRATEGIES = [
  { strategy: '主动说明来意', sort: 'OPENING', emotion: '友好' },
  { strategy: '表达真实感受并求助', sort: 'SELF_DISCLOSURE', emotion: '关切' },
  { strategy: '确认信息并推进对话', sort: 'CLARIFYING', emotion: '平稳' },
];

const SCENARIOS = [
  { title: '课堂讨论主动加入陌生小组', description: '在课堂讨论中主动向陌生同学开口，并加入小组对话。', user_goal: '主动开口并完成一次完整的对话。' },
  { title: '社团活动主动咨询与报名', description: '在社团招新现场向负责人了解活动安排。', user_goal: '清晰表达自己的问题并完成报名确认。' },
  { title: '跨团队合作中主动提出请求', description: '在跨团队任务中向不熟悉的同学提出协作请求。', user_goal: '礼貌提出请求并回应对方反馈。' },
];

const conversations = new Map();
const idempotencyCache = new Map();

class MockApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function isAuthorized(req) {
  if (!API_KEY) return true;
  return (req.headers.authorization || '') === `Bearer ${API_KEY}`;
}

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function sendError(res, status, code, message) {
  sendJson(res, status, { code, message });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new MockApiError(413, 'payload_too_large', '请求体过大。'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new MockApiError(400, 'invalid_request', '请求体不是合法 JSON。'));
      }
    });
    req.on('error', () => reject(new MockApiError(400, 'invalid_request', '请求体读取失败。')));
  });
}

function buildOutput(conversationId, data, metadata) {
  const id = randomUUID();
  return {
    event: 'message',
    mode: 'advanced-chat',
    id,
    conversation_id: conversationId,
    created_at: Math.floor(Date.now() / 1000),
    answer: JSON.stringify(data),
    data,
    metadata,
    message_id: id,
  };
}

function handleChatMessages(req, res, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new MockApiError(400, 'invalid_request', '请求体必须是 JSON 对象。');
  }
  const inputs = body.inputs && typeof body.inputs === 'object' ? body.inputs : {};
  const custom = inputs.Custom ?? inputs.custom;
  if (!Number.isInteger(custom) || custom < 1 || custom > 3) {
    throw new MockApiError(400, 'invalid_request', 'inputs.Custom 必须是 1、2 或 3。');
  }
  const user = typeof body.user === 'string' && body.user.length > 0 ? body.user : 'local';
  const idempotencyKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : '';
  const fingerprint = JSON.stringify({
    custom,
    title: typeof inputs.title === 'string' ? inputs.title : '',
    query: typeof body.query === 'string' ? body.query : '',
    conversationId: typeof body.conversation_id === 'string' ? body.conversation_id : '',
    user,
  });
  const cacheKey = `${user}:${idempotencyKey}`;
  if (idempotencyKey) {
    const prev = idempotencyCache.get(cacheKey);
    if (prev) {
      if (prev.fingerprint !== fingerprint) {
        throw new MockApiError(409, 'idempotency_conflict', '此 Idempotency-Key 已用于另一请求。');
      }
      sendJson(res, 200, prev.output);
      return;
    }
  }

  const conversationId = typeof body.conversation_id === 'string' ? body.conversation_id : '';
  let conv;
  if (conversationId) {
    conv = conversations.get(conversationId);
    if (!conv || conv.user !== user) {
      throw new MockApiError(404, 'conversation_not_found', '未找到该会话。');
    }
  } else {
    if (custom !== 1) {
      throw new MockApiError(409, 'no_dialogue', '请先用 Custom=1 创建对话。');
    }
    const title = typeof inputs.title === 'string' ? inputs.title.trim() : '';
    if (!title) {
      throw new MockApiError(400, 'title_required', '新会话需要 inputs.title。');
    }
    conv = { id: `mock-${randomUUID()}`, user, title, turns: [] };
    conversations.set(conv.id, conv);
  }

  let output;
  if (custom === 1) {
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (!query) {
      throw new MockApiError(400, 'query_required', 'Custom=1 需要非空 query。');
    }
    const turnNumber = conv.turns.length + 1;
    const idx = (turnNumber - 1) % BOT_REPLIES.length;
    const strategy = STRATEGIES[idx];
    const data = {
      '轮次': turnNumber,
      bot: BOT_REPLIES[idx],
      user_strategy: strategy.strategy,
      strategy_sort: strategy.sort,
      bot_emotion: strategy.emotion,
    };
    conv.turns.push({ turn: turnNumber, query });
    output = buildOutput(conv.id, data, {
      prompt_version: PROMPT_VERSION,
      risk_signals: screenUserText(query),
    });
  } else if (custom === 2) {
    if (conv.turns.length === 0) {
      throw new MockApiError(409, 'no_dialogue', '请先用 Custom=1 创建对话。');
    }
    output = buildOutput(conv.id, {
      current_stage: 2,
      score: 82,
      goal_content: '主动开启对话并清楚表达自己的需求',
      strategy_name: '开放式提问',
      strategy_description: '先说明来意，再用一个具体问题邀请对方回应，降低对方的理解成本。',
      example_sentence: '你好，我想了解一下周末的活动安排，方便介绍一下吗？',
    }, { prompt_version: PROMPT_VERSION });
  } else {
    if (conv.turns.length === 0) {
      throw new MockApiError(409, 'no_dialogue', '请先用 Custom=1 创建对话。');
    }
    output = buildOutput(conv.id, {
      mode: 'MOCK_MIST_REPORT',
      summary: '本次练习中你完成了主动开口与回应，表达清晰，能持续推进对话。',
      highlights: ['主动说明了来意', '能接住对方回应继续追问'],
      next_steps: ['下次可以先给出更具体的问题', '留意对方情绪并给予回应'],
      score: 85,
    }, { prompt_version: PROMPT_VERSION });
  }

  if (idempotencyKey) {
    idempotencyCache.set(cacheKey, { fingerprint, output });
  }
  sendJson(res, 200, output);
}

function handleRequest(req, res) {
  const startedAt = Date.now();
  res.on('finish', () => {
    console.log(`${req.method} ${req.url?.split('?')[0] ?? '/'} -> ${res.statusCode} (${Date.now() - startedAt}ms)`);
  });

  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
  } catch {
    sendError(res, 400, 'invalid_request', '非法的请求路径。');
    return;
  }

  if (req.method === 'GET' && pathname === '/health') {
    sendJson(res, 200, { status: 'ok', scenarios: SCENARIOS.length, prompt_version: PROMPT_VERSION });
    return;
  }

  if (pathname === '/v1/scenarios' || pathname === '/v1/chat-messages') {
    if (!isAuthorized(req)) {
      sendError(res, 401, 'unauthorized', '请提供本服务的 Bearer API Key。');
      return;
    }
  }

  if (req.method === 'GET' && pathname === '/v1/scenarios') {
    sendJson(res, 200, { data: SCENARIOS });
    return;
  }

  if (req.method === 'POST' && pathname === '/v1/chat-messages') {
    readJsonBody(req)
      .then((body) => {
        try {
          handleChatMessages(req, res, body);
        } catch (err) {
          if (err instanceof MockApiError) {
            sendError(res, err.status, err.code, err.message);
          } else {
            console.error(`chat-messages handler failed: ${err?.name || 'Error'}`);
            sendError(res, 500, 'internal_error', '模拟服务内部错误。');
          }
        }
      })
      .catch((err) => {
        if (err instanceof MockApiError) {
          sendError(res, err.status, err.code, err.message);
        } else {
          sendError(res, 400, 'invalid_request', '请求体读取失败。');
        }
      });
    return;
  }

  sendError(res, 404, 'not_found', '未找到该接口。');
}

const { host, port } = parseArgs(process.argv.slice(2));
const server = http.createServer(handleRequest);
server.on('error', (err) => {
  console.error(`MIST mock server error: ${err?.code || err?.name || 'unknown'}`);
  process.exit(1);
});
server.listen(port, host, () => {
  console.log(`MIST mock server listening on http://${host}:${port} (prompt ${PROMPT_VERSION})`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
