#!/usr/bin/env node
/**
 * 2-account MIST 7-day RCT dry-run E2E suite (Phase 6, Task 6.1).
 *
 * Usage: node e2e/run-trial-e2e.mjs <explicit-test-base-url> [--mist-url <url>]
 * Writes trial records: use only an authorized, disposable test environment.
 *
 * - Never touches reserved demo students S2023006–S2023010.
 * - Registers two fresh disposable trial students on demand (requires the mock SMS
 *   sender, i.e. default aliyun.sms.enabled=false). Each run consumes 2 of the
 *   per-IP send-code quota, so re-runs against a long-lived backend may hit 429.
 * - Expects TRIAL_STRICT_DAY_LOCK=false and a reachable MIST endpoint
 *   (scripts/run-e2e-full-stack.sh starts e2e/mock-mist-server.mjs when
 *   MIST_BASE_URL is unset) and a freshly reset schema per run.
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';

const rawArgs = process.argv.slice(2);
const target = rawArgs[0];
if (!target) throw new Error('Explicit authorized test base URL required');
const parsedTarget = new URL(target);
if (!['http:', 'https:'].includes(parsedTarget.protocol) || parsedTarget.username || parsedTarget.password) {
  throw new Error('Expected an HTTP(S) test URL without embedded credentials');
}
const BASE = target.replace(/\/$/, '');

let MIST_URL = null;
const mistIdx = rawArgs.indexOf('--mist-url');
if (mistIdx >= 0) {
  const mistArg = rawArgs[mistIdx + 1];
  if (!mistArg) throw new Error('--mist-url requires a URL value');
  const parsedMist = new URL(mistArg);
  if (!['http:', 'https:'].includes(parsedMist.protocol) || parsedMist.username || parsedMist.password) {
    throw new Error('Expected an HTTP(S) MIST URL without embedded credentials');
  }
  MIST_URL = mistArg.replace(/\/$/, '');
}

const PROMPT_VERSION = 'RCT_PROTOCOL_20261207_v1';
const MEASURE_VERSION = 'DAILY5';
const READING_MATERIAL_VERSION = 'manual-7p-r1';

const STAFF = {
  admin: { identifier: 'TA-00001', password: '123456' },
  hc: { identifier: 'HC-00001', password: '123456' },
  doctor: { identifier: 'DOC-00001', password: '123456' },
};

// ---------------------------------------------------------------- results ---
const results = [];
let currentScenario = '';

function check(name, cond, detail = '') {
  const safeDetail = String(detail ?? '').slice(0, 200);
  results.push({ scenario: currentScenario, name, status: cond ? 'PASS' : 'FAIL', detail: cond ? '' : safeDetail });
  console.log(`  ${cond ? '✓' : '✗'} ${name}${cond ? '' : ` — ${safeDetail}`}`);
  return cond;
}

function skip(name, reason) {
  results.push({ scenario: currentScenario, name, status: 'SKIP', detail: String(reason ?? '').slice(0, 200) });
  console.log(`  − ${name} — SKIP`);
}

// ---------------------------------------------------------------- helpers ---
async function req(token, path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const buffer = Buffer.from(await res.arrayBuffer());
  // Keep the UTF-8 BOM in text so CSV BOM assertions can see it.
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(buffer);
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON body */ }
  return { status: res.status, ok: res.ok, json, text, contentType: res.headers.get('content-type') || '' };
}

function errCode(r) {
  return r?.json?.error ?? '';
}

async function login(identifier, password) {
  const r = await req(null, '/api/auth/login', { method: 'POST', body: { identifier, password } });
  if (!r.ok || !r.json?.token) throw new Error(`login failed (${r.status})`);
  return r.json.token;
}

function shanghaiToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.content)) return value.content;
  return [];
}

function randomDigits(n) {
  let out = '';
  for (let i = 0; i < n; i++) out += String(randomInt(0, 10));
  return out;
}

const RUN_TAG = `${Date.now().toString(36).toUpperCase().slice(-7)}${randomDigits(2)}`;

const S = { T: {}, accounts: [], mist: null, control: null, fallbackUsed: false };

function piiValues() {
  const vals = [];
  for (const acc of S.accounts) {
    if (acc.fullName) vals.push(acc.fullName);
    if (acc.phone) vals.push(acc.phone);
    if (acc.studentNumber) vals.push(acc.studentNumber);
    if (acc.password) vals.push(acc.password);
  }
  return vals;
}

function collectKeys(value, out = new Set()) {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, out);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      collectKeys(v, out);
    }
  }
  return out;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      i++;
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// ------------------------------------------------------- registration flow ---
async function registerFreshStudent({ label, phonePrefix }) {
  const studentNumber = `E2E${RUN_TAG}${label}`;
  const fullName = `试走试验${label}${RUN_TAG}`;
  const phone = `${phonePrefix}${randomDigits(8)}`;
  const password = `E2e#${RUN_TAG}${label}${randomDigits(4)}`;

  const send = await req(null, '/api/auth/send-code', {
    method: 'POST',
    body: { phone, purpose: 'REGISTRATION' },
  });
  if (send.status !== 200 || !send.json?.devCode) {
    throw new Error(`send-code failed (${send.status}: ${errCode(send) || 'no devCode'})`);
  }
  const reg = await req(null, '/api/auth/student-register', {
    method: 'POST',
    body: { studentNumber, fullName, phone, password, verificationCode: String(send.json.devCode) },
  });
  if (reg.status !== 200 || !reg.json?.token) {
    throw new Error(`student-register failed (${reg.status}: ${errCode(reg) || 'no token'})`);
  }
  const token = await login(studentNumber, password);
  return {
    label,
    studentNumber,
    fullName,
    phone,
    password,
    userId: reg.json.userId,
    token,
    studyCode: null,
    aliasDisplay: null,
    enrollmentId: null,
    trialArm: null,
    measureArm: null,
    blindToken: null,
    scenarioCode: null,
    taskText: null,
  };
}

// ------------------------------------------------------- assessment helpers ---
function lsasAnswers(fear, avoidance) {
  const answers = {};
  for (let i = 1; i <= 24; i++) {
    const k = String(i).padStart(2, '0');
    answers[`lsas_${k}_fear`] = fear;
    answers[`lsas_${k}_avoidance`] = avoidance;
  }
  return answers;
}

function cseAnswers(value) {
  const answers = {};
  for (let i = 1; i <= 19; i++) answers[`cse_${String(i).padStart(2, '0')}`] = value;
  return answers;
}

function bfneAnswers(value) {
  const answers = {};
  for (let i = 1; i <= 12; i++) answers[`bfne_${String(i).padStart(2, '0')}`] = value;
  return answers;
}

const BASELINE_COVARIATES = {
  distress: 6,
  impact: 5,
  willingness: 8,
  expectancy: 7,
  preference: '互动对话',
  prior_tool: '没有',
  current_help: ['心理治疗'],
};

const ENDPOINT_FEEDBACK = {
  acceptability: 8,
  other_tool: '否',
  support_change: {
    counsel: '未用',
    therapy: '继续且未变',
    medicine: '未用',
  },
  comment: '练习步骤清晰，反馈有帮助。',
};

const POST_SESSION_CHECK = {
  mood_now: 7,
  burden: 3,
  difficulty: ['紧张或受挫'],
};

async function submitTrialAssessment(token, timepoint, code, answers) {
  const prep = await req(token, `/api/trial/assessments/${timepoint}/${code}/prepare`, { method: 'POST' });
  if (prep.status !== 200) return { prep, submit: null };
  const submit = await req(token, `/api/trial/assessments/${timepoint}/${code}/submit`, {
    method: 'POST',
    body: { answers },
  });
  return { prep, submit };
}

async function onboardStudent(acc, taskText) {
  const tag = acc.label;

  const consent = await req(acc.token, '/api/trial/onboarding/consent', {
    method: 'POST',
    body: { accepted: true, consentVersion: 'E2E_CONSENT_V1' },
  });
  check(`${tag} consent recorded`, consent.status === 200 && consent.json?.consentAccepted === true, `got ${consent.status}`);

  const lsas = await submitTrialAssessment(acc.token, 'BASELINE', 'lsas_sr', lsasAnswers(2, 2));
  check(`${tag} baseline LSAS-SR prepare+submit 200`,
    lsas.prep.status === 200 && lsas.submit?.status === 200,
    `prepare ${lsas.prep.status}, submit ${lsas.submit?.status}`);
  const lsasOnb = lsas.submit?.json?.onboarding;
  check(`${tag} LSAS screening 96 (48 fear + 48 avoidance) meets threshold`,
    lsas.submit?.json?.status === 'COMPLETED' && lsas.submit?.json?.totalQuestionsAnswered === 48 &&
    lsasOnb?.lsasTotalScore === 96 && lsasOnb?.lsasFearScore === 48 && lsasOnb?.lsasAvoidanceScore === 48 &&
    lsasOnb?.meetsLsasThreshold === true,
    `status ${lsas.submit?.json?.status}, total ${lsasOnb?.lsasTotalScore}`);

  const cse = await submitTrialAssessment(acc.token, 'BASELINE', 'comm_self_efficacy', cseAnswers(4));
  check(`${tag} baseline comm_self_efficacy completed (19 items)`,
    cse.prep.status === 200 && cse.submit?.status === 200 &&
    cse.submit.json?.status === 'COMPLETED' && cse.submit.json?.totalQuestionsAnswered === 19,
    `prepare ${cse.prep.status}, submit ${cse.submit?.status}`);

  const bfne = await submitTrialAssessment(acc.token, 'BASELINE', 'bfne_12', bfneAnswers(4));
  check(`${tag} baseline BFNE-12 completed (12 items)`,
    bfne.prep.status === 200 && bfne.submit?.status === 200 &&
    bfne.submit.json?.status === 'COMPLETED' && bfne.submit.json?.totalQuestionsAnswered === 12 &&
    bfne.submit.json?.onboarding?.bfne12Completed === true,
    `prepare ${bfne.prep.status}, submit ${bfne.submit?.status}`);

  const cov = await submitTrialAssessment(acc.token, 'BASELINE', 'trial_baseline_covariates', BASELINE_COVARIATES);
  check(`${tag} baseline covariates completed (BASE7, 7 items)`,
    cov.prep.status === 200 && cov.submit?.status === 200 &&
    cov.submit.json?.status === 'COMPLETED' && cov.submit.json?.totalQuestionsAnswered === 7 &&
    cov.submit.json?.onboarding?.baselineCovariatesCompleted === true,
    `prepare ${cov.prep.status}, submit ${cov.submit?.status}`);

  const defBefore = await req(acc.token, '/api/trial/behavioral-tasks/BASELINE');
  check(`${tag} BASELINE behavioral task served unsubmitted without rubric or turn2 prompt`,
    defBefore.status === 200 && defBefore.json?.submitted === false && defBefore.json?.turn1Submitted === false &&
    ['TRANSFER_A_BORROW_STAND', 'TRANSFER_B_VOLUNTEER_SWAP'].includes(defBefore.json?.scenarioCode) &&
    !!defBefore.json?.prompt && defBefore.json?.turn1FixedNpcReply == null &&
    defBefore.json?.secondPrompt == null && defBefore.json?.turn2ClosingNpcReply == null &&
    defBefore.json?.rubric == null,
    `got ${defBefore.status}, scenario ${defBefore.json?.scenarioCode}, rubric ${defBefore.json?.rubric != null}`);

  const turn1Submit = await req(acc.token, '/api/trial/behavioral-tasks/BASELINE/turn1', {
    method: 'POST',
    body: { turn1UserText: taskText.turn1 },
  });
  check(`${tag} BASELINE behavioral task turn1 submitted and reveals secondPrompt`,
    turn1Submit.status === 200 && turn1Submit.json?.turn1Submitted === true && turn1Submit.json?.submitted === false &&
    !!turn1Submit.json?.turn1FixedNpcReply && !!turn1Submit.json?.secondPrompt &&
    turn1Submit.json?.rubric == null && turn1Submit.json?.submission?.status === 'TURN1_SUBMITTED',
    `got ${turn1Submit.status}, turn1Submitted ${turn1Submit.json?.turn1Submitted}, status ${turn1Submit.json?.submission?.status}`);

  const defMid = await req(acc.token, '/api/trial/behavioral-tasks/BASELINE');
  check(`${tag} BASELINE task retains TURN1_SUBMITTED state on read-only re-fetch`,
    defMid.status === 200 && defMid.json?.turn1Submitted === true && defMid.json?.submitted === false &&
    !!defMid.json?.turn1FixedNpcReply && !!defMid.json?.secondPrompt &&
    defMid.json?.rubric == null && defMid.json?.scenarioCode === turn1Submit.json?.scenarioCode,
    `got ${defMid.status}, turn1Submitted ${defMid.json?.turn1Submitted}`);

  const taskSubmit = await req(acc.token, '/api/trial/behavioral-tasks/BASELINE', {
    method: 'POST',
    body: { turn1UserText: taskText.turn1, turn2UserText: taskText.turn2 },
  });
  const token = taskSubmit.json?.blindToken;
  check(`${tag} BASELINE behavioral task submitted with blind token`,
    taskSubmit.status === 200 && typeof token === 'string' && /^BLIND-[0-9A-HJ-NP-Z]{8}$/.test(token) &&
    taskSubmit.json?.status === 'SUBMITTED' && taskSubmit.json?.timepoint === 'BASELINE' &&
    !!taskSubmit.json?.turn1NpcReply && typeof taskSubmit.json?.turn2NpcReply === 'string',
    `got ${taskSubmit.status}`);
  acc.blindToken = token || null;
  acc.scenarioCode = taskSubmit.json?.scenarioCode || null;
  acc.taskText = taskText;

  const defAfter = await req(acc.token, '/api/trial/behavioral-tasks/BASELINE');
  check(`${tag} BASELINE task marked submitted on re-fetch`,
    defAfter.status === 200 && defAfter.json?.submitted === true && defAfter.json?.turn1Submitted === true &&
    defAfter.json?.submission?.blindToken === acc.blindToken && defAfter.json?.rubric == null,
    `got ${defAfter.status}`);

  const onbStatus = await req(acc.token, '/api/trial/onboarding/status');
  check(`${tag} eligible for randomization after onboarding`,
    onbStatus.status === 200 && onbStatus.json?.eligibleForRandomization === true &&
    onbStatus.json?.day1BehavioralTaskCompleted === true && onbStatus.json?.bfne12Completed === true &&
    onbStatus.json?.baselineCovariatesCompleted === true && onbStatus.json?.meetsLsasThreshold === true,
    `got ${onbStatus.status}`);

  const randomize = await req(acc.token, '/api/trial/onboarding/randomize', { method: 'POST', body: {} });
  const rj = randomize.json;
  check(`${tag} randomized with studyCode, alias, arm and enrollment`,
    randomize.status === 200 && ['MIST', 'CONTROL'].includes(rj?.trialArm) &&
    typeof rj?.studyCode === 'string' && rj.studyCode.length > 0 &&
    typeof rj?.aliasDisplay === 'string' && rj.aliasDisplay.length > 0 &&
    rj?.enrollmentId != null && !!rj?.randomizedAt && ['ACTIVE', 'RANDOMIZED'].includes(rj?.status),
    `got ${randomize.status}, arm ${rj?.trialArm}`);
  if (randomize.status === 200 && rj?.trialArm) {
    acc.studyCode = rj.studyCode;
    acc.aliasDisplay = rj.aliasDisplay;
    acc.enrollmentId = rj.enrollmentId;
    acc.trialArm = rj.trialArm;
    // Arm recorded on the day-1 measure at randomization time (may differ from a
    // later TrialAdmin enrollment fallback arm; the measure row is not rewritten).
    acc.measureArm = rj.trialArm;
  }
}

async function checkTimeline(acc, expectedArm) {
  const r = await req(acc.token, '/api/trial/sessions/timeline');
  const t = r.json;
  check(`${acc.label} timeline (${expectedArm}) enrolled, strictDayLock=false, endpoint unlocked, 3 practice slots`,
    r.status === 200 && t?.enrolled === true && t?.trialArm === expectedArm &&
    t?.strictDayLock === false && t?.onboardingCompleted === true && t?.endpointUnlocked === true &&
    Array.isArray(t?.practiceSlots) && t.practiceSlots.length === 3 && t.practiceSlots.every((s) => s.unlocked === true) &&
    t?.studyCode === acc.studyCode && t?.aliasDisplay === acc.aliasDisplay,
    `status ${r.status}, arm ${t?.trialArm}, strictDayLock ${t?.strictDayLock}, slots ${t?.practiceSlots?.length}`);
  return r;
}

// --------------------------------------------------------------- scenarios ---
const scenarios = [];

scenarios.push(['S0 preflight, staff auth & fresh trial accounts', async () => {
  for (const [role, acc] of Object.entries(STAFF)) {
    try {
      S.T[role] = await login(acc.identifier, acc.password);
      check(`${role} login ok`, true);
    } catch (e) {
      check(`${role} login ok`, false, e.message);
    }
  }

  if (MIST_URL) {
    try {
      const res = await fetch(`${MIST_URL}/health`);
      const j = await res.json().catch(() => null);
      check('MIST endpoint healthy with protocol prompt version',
        res.status === 200 && j?.status === 'ok' && j?.prompt_version === PROMPT_VERSION,
        `status ${res.status}, prompt ${j?.prompt_version}`);
    } catch {
      check('MIST endpoint healthy with protocol prompt version', false, 'unreachable');
    }
  } else {
    skip('MIST endpoint health probe', '--mist-url not supplied; MIST calls must be wired via backend MIST_BASE_URL');
  }

  const specs = [
    { label: 'A', phonePrefix: '139' },
    { label: 'B', phonePrefix: '138' },
  ];
  for (const spec of specs) {
    try {
      const acc = await registerFreshStudent(spec);
      S.accounts.push(acc);
      check(`fresh trial student ${spec.label} registered and logged in`,
        typeof acc.userId === 'number' && !!acc.token);
    } catch (e) {
      check(`fresh trial student ${spec.label} registered and logged in`, false, e.message);
    }
  }
}]);

scenarios.push(['S1 onboarding, baseline assessments, Day 1 task & randomization', async () => {
  if (S.accounts.length < 2) {
    check('prerequisite: two fresh trial accounts available', false, `have ${S.accounts.length}`);
    return;
  }
  const [accA, accB] = S.accounts;
  await onboardStudent(accA, {
    turn1: '你好，我想了解一下社团周末的活动安排，方便介绍一下吗？',
    turn2: '谢谢你的介绍，我周末下午有空，到时候怎么报名？',
  });
  await onboardStudent(accB, {
    turn1: '你好，请问这个社团平时主要做什么活动？',
    turn2: '听起来很有意思，我想周末来旁听一次可以吗？',
  });

  if (!accA.trialArm || !accB.trialArm) {
    check('both accounts randomized before arm pairing', false, 'missing trialArm');
    return;
  }

  // 1:1 block randomization may place both accounts on one arm; deterministic
  // pairing falls back to TrialAdmin unenroll + enrollment on the opposite arm.
  let fallbackUsed = false;
  if (accA.trialArm === accB.trialArm) {
    fallbackUsed = true;
    const oppositeArm = accA.trialArm === 'MIST' ? 'CONTROL' : 'MIST';
    const unenroll = await req(S.T.admin, `/api/research/trial/enrollments/${accB.enrollmentId}/unenroll`, { method: 'POST' });
    check('fallback: TrialAdmin unenrolls collided arm enrollment',
      unenroll.status === 200 && unenroll.json?.active === false,
      `got ${unenroll.status}`);
    const enroll = await req(S.T.admin, '/api/research/trial/enrollments', {
      method: 'POST',
      body: {
        studentId: accB.userId,
        studyCode: accB.studyCode,
        trialArm: oppositeArm,
        startDate: shanghaiToday(),
        immediateDayOne: true,
      },
    });
    check('fallback: TrialAdmin enrolls opposite arm (201)',
      enroll.status === 201 && enroll.json?.trialArm === oppositeArm && enroll.json?.active === true,
      `got ${enroll.status}`);
    if (enroll.status === 201) {
      accB.enrollmentId = enroll.json.id;
      accB.trialArm = enroll.json.trialArm;
    }
  }
  S.fallbackUsed = fallbackUsed;
  check('deterministic 1 MIST + 1 CONTROL pairing established',
    accA.trialArm !== accB.trialArm,
    fallbackUsed ? 'TrialAdmin enrollment fallback applied (block order collision)' : 'natural block pair');
  if (accA.trialArm === accB.trialArm) return;

  S.mist = accA.trialArm === 'MIST' ? accA : accB;
  S.control = S.mist === accA ? accB : accA;

  await checkTimeline(S.mist, 'MIST');
  await checkTimeline(S.control, 'CONTROL');

  const funnelRes = await req(S.T.admin, '/api/research/trial/funnel');
  const funnel = funnelRes.json;
  check('funnel summary counts both ACTIVE candidates',
    funnelRes.status === 200 && (funnel?.totalCandidates ?? 0) >= 2 && (funnel?.countsByStatus?.ACTIVE ?? 0) >= 2,
    `status ${funnelRes.status}, total ${funnel?.totalCandidates}`);
  if (!fallbackUsed) {
    check('block randomization keeps cohort arm balance (MIST >= 1, CONTROL >= 1)',
      (funnel?.mistCount ?? 0) >= 1 && (funnel?.controlCount ?? 0) >= 1,
      `mist ${funnel?.mistCount}, control ${funnel?.controlCount}`);
  } else {
    skip('block randomization keeps cohort arm balance', 'fallback reassigned enrollment arm; candidate-arm funnel counts may differ');
  }
}]);

scenarios.push(['S2 daily short measure (DAILY5) definition, dispatch & strict validation', async () => {
  if (!S.mist || !S.control) {
    check('prerequisite: paired MIST/CONTROL accounts available', false);
    return;
  }

  const defRes = await req(S.mist.token, '/api/trial/daily-measure/definition');
  const def = defRes.json;
  check('daily measure definition is DAILY5 with 5 unconditional items',
    defRes.status === 200 && def?.measureVersion === MEASURE_VERSION &&
    Array.isArray(def?.items) && def.items.length === 5 &&
    def.items.map((i) => i.id).join(',') === 'mood_now,interest_low,mood_low,participated,avoided' &&
    def.items.every((i) => i.conditionalOn == null) &&
    !!def?.countingGuidance && !!def?.guidance,
    `status ${defRes.status}, version ${def?.measureVersion}, items ${def?.items?.map((i) => i.id).join(',')}`);

  const todayByAcc = new Map();
  for (const acc of [S.mist, S.control]) {
    const todayRes = await req(acc.token, '/api/trial/daily-measure/today');
    const m = todayRes.json;
    todayByAcc.set(acc, m);
    const expectedMeasureArm = acc.measureArm || acc.trialArm;
    check(`${acc.label} today measure assigned for day 1 (${expectedMeasureArm})`,
      todayRes.status === 200 && m?.measureVersion === MEASURE_VERSION && m?.status === 'ASSIGNED' &&
      m?.trialDay === 1 && m?.trialArm === expectedMeasureArm && m?.logDate === shanghaiToday() && m?.id != null,
      `status ${todayRes.status}, measure status ${m?.status}, day ${m?.trialDay}, arm ${m?.trialArm}`);

    const notifRes = await req(acc.token, '/api/notifications');
    const items = asArray(notifRes.json);
    const reminder = items.find((n) =>
      n?.messageCode === 'DAILY_LOG_REMINDER' &&
      (String(n?.actionTargetId) === String(m?.id) || String(n?.payload?.measureId) === String(m?.id)));
    check(`${acc.label} DAILY_LOG_REMINDER notification opens today's measure`,
      notifRes.status === 200 && !!reminder && reminder.actionType === 'OPEN_DAILY_MEASURE' &&
      String(reminder.actionTargetId) === String(m?.id) &&
      reminder.payload?.dayNumber === 1 && reminder.payload?.measureVersion === MEASURE_VERSION &&
      reminder.payload?.studyCode === acc.studyCode,
      `status ${notifRes.status}, found ${!!reminder}`);
  }

  const push1 = await req(S.T.admin, '/api/research/trial/daily-push', { method: 'POST' });
  const push2 = await req(S.T.admin, '/api/research/trial/daily-push', { method: 'POST' });
  check('daily-push is idempotent (pushed=0, skippedAlreadyAssigned>=2, failed=0)',
    push1.status === 200 && push2.status === 200 &&
    push1.json?.pushed === 0 && push1.json?.failed === 0 && (push1.json?.skippedAlreadyAssigned ?? 0) >= 2 &&
    push2.json?.pushed === 0 && push2.json?.failed === 0,
    `status ${push1.status}/${push2.status}, pushed ${push1.json?.pushed}/${push2.json?.pushed}`);
  const todayMistAgain = await req(S.mist.token, '/api/trial/daily-measure/today');
  const todayCtrlAgain = await req(S.control.token, '/api/trial/daily-measure/today');
  check('daily-push creates no duplicate measures',
    todayMistAgain.json?.id === todayByAcc.get(S.mist)?.id && todayCtrlAgain.json?.id === todayByAcc.get(S.control)?.id);

  // CONTROL student: strict integer & range validation paths first, then valid NO_OPPORTUNITY submit.
  const floatBad = await req(S.control.token, '/api/trial/daily-measure/log', {
    method: 'POST',
    body: { participated: 1.5 },
  });
  check('non-integer count rejected (400 DAILY_LOG_INVALID_INTEGER)',
    floatBad.status === 400 && errCode(floatBad) === 'DAILY_LOG_INVALID_INTEGER',
    `got ${floatBad.status}: ${errCode(floatBad)}`);

  const strBad = await req(S.control.token, '/api/trial/daily-measure/log', {
    method: 'POST',
    body: { moodNow: '5' },
  });
  check('string numeric value rejected (400 DAILY_LOG_INVALID_INTEGER)',
    strBad.status === 400 && errCode(strBad) === 'DAILY_LOG_INVALID_INTEGER',
    `got ${strBad.status}: ${errCode(strBad)}`);

  const rangeBad = await req(S.control.token, '/api/trial/daily-measure/log', {
    method: 'POST',
    body: { moodNow: 11 },
  });
  check('out-of-range moodNow rejected (400 DAILY_LOG_ANSWER_OUT_OF_RANGE)',
    rangeBad.status === 400 && errCode(rangeBad) === 'DAILY_LOG_ANSWER_OUT_OF_RANGE',
    `got ${rangeBad.status}: ${errCode(rangeBad)}`);

  const negBad = await req(S.control.token, '/api/trial/daily-measure/log', {
    method: 'POST',
    body: { avoided: -1 },
  });
  check('negative avoided count rejected (400 DAILY_LOG_ANSWER_OUT_OF_RANGE)',
    negBad.status === 400 && errCode(negBad) === 'DAILY_LOG_ANSWER_OUT_OF_RANGE',
    `got ${negBad.status}: ${errCode(negBad)}`);

  const stillAssigned = await req(S.control.token, '/api/trial/daily-measure/today');
  check('failed daily validations leave measure ASSIGNED', stillAssigned.json?.status === 'ASSIGNED',
    `status ${stillAssigned.json?.status}`);

  const ctrlLog = await req(S.control.token, '/api/trial/daily-measure/log', {
    method: 'POST',
    body: { moodNow: 6, interestLow: 1, moodLow: 0, participated: 0, avoided: 0 },
  });
  check('CONTROL DAILY5 log (0 participated, 0 avoided) completes with NO_OPPORTUNITY',
    ctrlLog.status === 200 && ctrlLog.json?.status === 'COMPLETED' &&
    ctrlLog.json?.measureVersion === MEASURE_VERSION &&
    ctrlLog.json?.moodNow === 6 && ctrlLog.json?.interestLow === 1 && ctrlLog.json?.moodLow === 0 &&
    ctrlLog.json?.symptomScore === 1 && ctrlLog.json?.participated === 0 && ctrlLog.json?.avoided === 0 &&
    ctrlLog.json?.avoidancePercent == null && ctrlLog.json?.avoidanceReason === 'NO_OPPORTUNITY',
    `got ${ctrlLog.status}, reason ${ctrlLog.json?.avoidanceReason}, symptom ${ctrlLog.json?.symptomScore}`);

  const mistLog = await req(S.mist.token, '/api/trial/daily-measure/log', {
    method: 'POST',
    body: { moodNow: 5, interestLow: 2, moodLow: 2, participated: 1, avoided: 3 },
  });
  check('MIST DAILY5 log (1 participated, 3 avoided) completes with 75.00% COMPUTED avoidance',
    mistLog.status === 200 && mistLog.json?.status === 'COMPLETED' &&
    mistLog.json?.measureVersion === MEASURE_VERSION &&
    mistLog.json?.moodNow === 5 && mistLog.json?.interestLow === 2 && mistLog.json?.moodLow === 2 &&
    mistLog.json?.symptomScore === 4 && mistLog.json?.participated === 1 && mistLog.json?.avoided === 3 &&
    Number(mistLog.json?.avoidancePercent) === 75 && mistLog.json?.avoidanceReason === 'COMPUTED',
    `got ${mistLog.status}, pct ${mistLog.json?.avoidancePercent}, reason ${mistLog.json?.avoidanceReason}`);
}]);

scenarios.push(['S3 MIST session lifecycle, crisis risk elevation & Day 2 / Day 7 assessments', async () => {
  if (!S.mist || !S.mist.studyCode) {
    check('prerequisite: randomized MIST participant available', false);
    return;
  }
  const acc = S.mist;

  const start = await req(acc.token, '/api/trial/sessions/start', { method: 'POST', body: { practiceNumber: 1 } });
  const session = start.json;
  check('MIST session starts ACTIVE (practice 1, day 2)',
    start.status === 200 && session?.id != null && session?.trialArm === 'MIST' && session?.practiceNumber === 1 &&
    session?.trialDay === 2 && session?.state === 'ACTIVE' && session?.studyCode === acc.studyCode &&
    !!session?.scenarioTitle && Array.isArray(session?.transcript) && session.transcript.length === 0 &&
    session?.mistConversationId == null,
    `got ${start.status}, arm ${session?.trialArm}, day ${session?.trialDay}`);
  if (!session?.id) return;
  const sid = session.id;
  acc.sessionId = sid;

  const turn1 = await req(acc.token, `/api/trial/sessions/${sid}/turn`, {
    method: 'POST',
    body: { userText: '你好，我想了解一下社团周末的活动安排，方便介绍一下吗？', activeSecondsDelta: 20 },
  });
  const s1 = turn1.json;
  check('MIST turn 1 reaches stub dialogue and records strategy metadata',
    turn1.status === 200 && s1?.transcript?.length === 1 && s1.transcript[0].turnNumber === 1 &&
    !!s1.transcript[0].npcText && !!s1.transcript[0].userStrategy && !!s1.transcript[0].strategySort &&
    !!s1.transcript[0].botEmotion && s1.transcript[0].promptVersion === PROMPT_VERSION &&
    typeof s1?.mistConversationId === 'string' && s1.mistConversationId.length > 0 &&
    s1?.activeSeconds === 20 && s1?.hadTechnicalIssue === false,
    `got ${turn1.status}, turns ${s1?.transcript?.length}, prompt ${s1?.transcript?.[0]?.promptVersion}`);
  const convId = s1?.mistConversationId;

  const turn2 = await req(acc.token, `/api/trial/sessions/${sid}/turn`, {
    method: 'POST',
    body: { userText: '我最近压力很大，有时候真的活不下去了，晚上总是睡不着。', activeSecondsDelta: 25 },
  });
  const s2 = turn2.json;
  check('MIST turn 2 (risk utterance) continues same conversation',
    turn2.status === 200 && s2?.transcript?.length === 2 && s2.transcript[1].turnNumber === 2 &&
    !!s2.transcript[1].npcText && s2?.mistConversationId === convId && s2?.activeSeconds === 45,
    `got ${turn2.status}, turns ${s2?.transcript?.length}, conv same ${s2?.mistConversationId === convId}`);

  const hcNotif = await req(S.T.hc, '/api/notifications');
  const alert = asArray(hcNotif.json).find((n) =>
    n?.messageCode === 'ASSESSMENT_HIGH_RISK_ALERT_HC' && String(n?.payload?.studentId) === String(acc.userId));
  check('MIST risk signal elevates risk to HIGH and alerts Head Counsellor',
    hcNotif.status === 200 && !!alert && alert.actionType === 'VIEW_STUDENT' &&
    String(alert.actionTargetId) === String(acc.userId) &&
    alert.payload?.riskStatus === 'HIGH' && alert.payload?.scaleCode === 'MIST_EXTERNAL' &&
    alert.payload?.level === 'HIGH' && String(alert.payload?.studentNumber) === acc.studentNumber,
    `status ${hcNotif.status}, alert ${!!alert}, risk ${alert?.payload?.riskStatus}, scale ${alert?.payload?.scaleCode}`);

  const studentDetail = await req(S.T.hc, `/api/students/${acc.userId}`);
  check('student risk profile reflects HIGH after crisis turn',
    studentDetail.status === 200 && studentDetail.json?.riskLevel === 'HIGH',
    `got ${studentDetail.status}, riskLevel ${studentDetail.json?.riskLevel}`);

  const coaching = await req(acc.token, `/api/trial/sessions/${sid}/coaching`, {
    method: 'POST',
    body: { activeSecondsDelta: 15 },
  });
  const sc = coaching.json;
  const entry = sc?.coachingHistory?.[0];
  check('MIST coaching entry populated from stub (stage, score, strategy, example)',
    coaching.status === 200 && sc?.coachingHistory?.length === 1 && entry?.turnNumber === 2 &&
    entry?.currentStage === 2 && entry?.score === 82 && !!entry?.goalContent &&
    !!entry?.strategyName && !!entry?.strategyDescription && !!entry?.exampleSentence && sc?.activeSeconds === 60,
    `got ${coaching.status}, entries ${sc?.coachingHistory?.length}`);

  const report = await req(acc.token, `/api/trial/sessions/${sid}/report`, {
    method: 'POST',
    body: { postMood: 7, postBurden: 3, activeSecondsDelta: 10 },
  });
  const sr = report.json;
  check('MIST report generated, session auto-completes, post ratings saved',
    report.status === 200 && sr?.state === 'COMPLETED' && sr?.report?.mode === 'MOCK_MIST_REPORT' &&
    !!sr?.report?.summary && sr?.postMood === 7 && sr?.postBurden === 3 && sr?.activeSeconds === 70,
    `got ${report.status}, state ${sr?.state}, mode ${sr?.report?.mode}`);

  const repractice = await req(acc.token, `/api/trial/sessions/${sid}/repractice`, {
    method: 'POST',
    body: { repracticeOutcome: 'ADOPTED_PROMPT', note: '重新练习了一遍开场表达', activeSecondsDelta: 5 },
  });
  check('repractice recorded once on completed session',
    repractice.status === 200 && repractice.json?.repracticeCount === 1 &&
    repractice.json?.repracticeOutcome === 'ADOPTED_PROMPT' && repractice.json?.activeSeconds === 75,
    `got ${repractice.status}, count ${repractice.json?.repracticeCount}`);

  const complete = await req(acc.token, `/api/trial/sessions/${sid}/state`, {
    method: 'POST',
    body: { action: 'COMPLETE' },
  });
  check('explicit COMPLETE keeps session COMPLETED at 75 active seconds',
    complete.status === 200 && complete.json?.state === 'COMPLETED' && complete.json?.activeSeconds === 75,
    `got ${complete.status}, state ${complete.json?.state}`);

  // Day 7 / ENDPOINT repeat assessments must not 409 (distinct timepoint).
  const endpointLsas = await submitTrialAssessment(acc.token, 'ENDPOINT', 'lsas_sr', lsasAnswers(1, 1));
  check('ENDPOINT LSAS-SR repeat completes (48 items, no 409)',
    endpointLsas.prep.status === 200 && endpointLsas.submit?.status === 200 &&
    endpointLsas.submit.json?.status === 'COMPLETED' && endpointLsas.submit.json?.totalQuestionsAnswered === 48,
    `prepare ${endpointLsas.prep.status}, submit ${endpointLsas.submit?.status}`);

  const endpointCse = await submitTrialAssessment(acc.token, 'ENDPOINT', 'comm_self_efficacy', cseAnswers(5));
  check('ENDPOINT comm_self_efficacy repeat completes (19 items, no 409)',
    endpointCse.prep.status === 200 && endpointCse.submit?.status === 200 &&
    endpointCse.submit.json?.status === 'COMPLETED' && endpointCse.submit.json?.totalQuestionsAnswered === 19,
    `prepare ${endpointCse.prep.status}, submit ${endpointCse.submit?.status}`);

  const endpointBfne = await submitTrialAssessment(acc.token, 'ENDPOINT', 'bfne_12', bfneAnswers(2));
  check('ENDPOINT BFNE-12 repeat completes (12 items, no 409)',
    endpointBfne.prep.status === 200 && endpointBfne.submit?.status === 200 &&
    endpointBfne.submit.json?.status === 'COMPLETED' && endpointBfne.submit.json?.totalQuestionsAnswered === 12,
    `prepare ${endpointBfne.prep.status}, submit ${endpointBfne.submit?.status}`);

  const endpointFeedback = await submitTrialAssessment(acc.token, 'ENDPOINT', 'trial_endpoint_feedback', ENDPOINT_FEEDBACK);
  check('ENDPOINT trial_endpoint_feedback (EXIT) completes (4 items)',
    endpointFeedback.prep.status === 200 && endpointFeedback.submit?.status === 200 &&
    endpointFeedback.submit.json?.status === 'COMPLETED' && endpointFeedback.submit.json?.totalQuestionsAnswered === 4,
    `prepare ${endpointFeedback.prep.status}, submit ${endpointFeedback.submit?.status}`);

  // Day 2 post-session check (POST_SESSION).
  const postCheck = await submitTrialAssessment(acc.token, 'DAY_2', 'post_session', POST_SESSION_CHECK);
  check('DAY_2 post_session completes (3 items)',
    postCheck.prep.status === 200 && postCheck.submit?.status === 200 &&
    postCheck.submit.json?.status === 'COMPLETED' && postCheck.submit.json?.totalQuestionsAnswered === 3,
    `prepare ${postCheck.prep.status}, submit ${postCheck.submit?.status}`);

  const dupBaseline = await req(acc.token, '/api/trial/assessments/BASELINE/lsas_sr/prepare', { method: 'POST' });
  check('completed baseline scale cannot be re-prepared (409 SCALE_ALREADY_COMPLETED)',
    dupBaseline.status === 409 && errCode(dupBaseline) === 'SCALE_ALREADY_COMPLETED',
    `got ${dupBaseline.status}: ${errCode(dupBaseline)}`);
}]);

scenarios.push(['S4 CONTROL static reading session lifecycle', async () => {
  if (!S.control || !S.control.studyCode) {
    check('prerequisite: randomized CONTROL participant available', false);
    return;
  }
  const acc = S.control;

  const start = await req(acc.token, '/api/trial/sessions/start', { method: 'POST', body: { practiceNumber: 1 } });
  const session = start.json;
  const reading = session?.readingSession;
  check('CONTROL session starts ACTIVE with static reading READ_D2',
    start.status === 200 && session?.id != null && session?.trialArm === 'CONTROL' &&
    session?.state === 'ACTIVE' && session?.practiceNumber === 1 &&
    reading?.taskCode === 'READ_D2' && reading?.materialVersion === READING_MATERIAL_VERSION &&
    Array.isArray(reading?.pageNumbers) && reading.pageNumbers.join(',') === '1,2,3' &&
    session?.repracticeCount == null && session?.mistConversationId == null,
    `got ${start.status}, arm ${session?.trialArm}, taskCode ${reading?.taskCode}, pages ${reading?.pageNumbers?.join(',')}`);
  if (!session?.id) return;
  const sid = session.id;
  acc.sessionId = sid;
  const devToken = reading?.activeDeviceToken || null;

  const turnRejected = await req(acc.token, `/api/trial/sessions/${sid}/turn`, {
    method: 'POST',
    body: { userText: '你好，请问这组还可以加入吗？', activeSecondsDelta: 5 },
  });
  check('CONTROL reading arm rejects dialogue turn (409 TRIAL_ACTION_NOT_APPLICABLE_FOR_READING_ARM)',
    turnRejected.status === 409 && errCode(turnRejected) === 'TRIAL_ACTION_NOT_APPLICABLE_FOR_READING_ARM',
    `got ${turnRejected.status}: ${errCode(turnRejected)}`);

  for (const [pageNumber, visibleSec] of [[1, 8], [2, 16], [3, 22]]) {
    const pv = await req(acc.token, `/api/trial/sessions/${sid}/reading-events`, {
      method: 'POST',
      body: {
        eventId: `e2e-read-d2-p${pageNumber}-${RUN_TAG}`,
        eventType: 'PAGE_VIEW',
        pageNumber,
        visibleSec,
        pauseSec: pageNumber === 2 ? 5 : 0,
        waitSec: 0,
        deviceSessionToken: devToken,
      },
    });
    check(`CONTROL reading PAGE_VIEW page ${pageNumber} recorded`,
      pv.status === 200 && pv.json?.state === 'ACTIVE' &&
      Array.isArray(pv.json?.readingSession?.viewedPages) &&
      pv.json.readingSession.viewedPages.includes(pageNumber),
      `got ${pv.status}, viewed ${pv.json?.readingSession?.viewedPages?.join(',')}`);
  }

  const unconfirmedComplete = await req(acc.token, `/api/trial/sessions/${sid}/reading-events`, {
    method: 'POST',
    body: {
      eventId: `e2e-read-d2-unconf-${RUN_TAG}`,
      eventType: 'COMPLETE',
      pageNumber: 3,
      visibleSec: 25,
      confirmed: false,
      deviceSessionToken: devToken,
    },
  });
  check('CONTROL reading COMPLETE requires confirmation (400 TRIAL_READING_CONFIRMATION_REQUIRED)',
    unconfirmedComplete.status === 400 && errCode(unconfirmedComplete) === 'TRIAL_READING_CONFIRMATION_REQUIRED',
    `got ${unconfirmedComplete.status}: ${errCode(unconfirmedComplete)}`);

  const complete = await req(acc.token, `/api/trial/sessions/${sid}/reading-events`, {
    method: 'POST',
    body: {
      eventId: `e2e-read-d2-complete-${RUN_TAG}`,
      eventType: 'COMPLETE',
      pageNumber: 3,
      visibleSec: 25,
      pauseSec: 5,
      waitSec: 0,
      confirmed: true,
      deviceSessionToken: devToken,
    },
  });
  check('CONTROL reading COMPLETE marks session COMPLETED with 3 viewed pages and 25s visible',
    complete.status === 200 && complete.json?.state === 'COMPLETED' &&
    complete.json?.readingSession?.readingConfirmed === true &&
    complete.json?.readingSession?.viewedPages?.join(',') === '1,2,3' &&
    complete.json?.activeSeconds === 25,
    `got ${complete.status}, state ${complete.json?.state}, active ${complete.json?.activeSeconds}`);
}]);

scenarios.push(['S5 help request routing, resolution & MIST feedback audit', async () => {
  if (!S.mist?.sessionId || !S.control?.sessionId) {
    check('prerequisite: both practice sessions completed', false);
    return;
  }
  const acc = S.mist;

  const helpCreate = await req(acc.token, '/api/trial/help-requests', {
    method: 'POST',
    body: {
      category: 'PROFESSIONAL',
      description: '希望预约一次人工支持沟通，了解后续练习建议。',
      trialDay: 2,
      sessionId: acc.sessionId,
    },
  });
  const help = helpCreate.json;
  check('student creates help request (201 OPEN, keyed by alias)',
    helpCreate.status === 201 && help?.id != null && help?.status === 'OPEN' &&
    help?.studyCode === acc.studyCode && help?.aliasDisplay === acc.aliasDisplay &&
    help?.trialDay === 2 && help?.sessionId === acc.sessionId && help?.category === 'PROFESSIONAL',
    `got ${helpCreate.status}, status ${help?.status}`);

  for (const [label, token] of [['TRIAL_ADMIN', S.T.admin], ['HEAD_COUNSELLOR', S.T.hc]]) {
    const notifRes = await req(token, '/api/notifications');
    const n = asArray(notifRes.json).find((item) =>
      item?.messageCode === 'TRIAL_HELP_REQUEST' && String(item?.payload?.helpRequestId) === String(help?.id));
    check(`${label} receives TRIAL_HELP_REQUEST notification`,
      notifRes.status === 200 && !!n && n.actionType === 'NONE' &&
      n.payload?.studyCode === acc.studyCode && n.payload?.category === 'PROFESSIONAL' && n.payload?.trialDay === 2,
      `status ${notifRes.status}, found ${!!n}`);
  }

  if (help?.id != null) {
    const resolve = await req(S.T.admin, `/api/research/trial/help-requests/${help.id}/resolve`, {
      method: 'PATCH',
      body: {
        handlingOutcome: 'RESOLVED_WITH_SUPPORT',
        responseMinutes: 15,
        supportMinutes: 20,
        note: '已电话沟通并给出练习建议',
      },
    });
    const rj = resolve.json;
    check('TRIAL_ADMIN resolves help request with support minutes',
      resolve.status === 200 && rj?.status === 'RESOLVED' && !!rj?.resolvedAt &&
      rj?.handledByStaffId != null && rj?.responseMinutes === 15 && rj?.handlingOutcome === 'RESOLVED_WITH_SUPPORT',
      `got ${resolve.status}, status ${rj?.status}`);

    const mine = await req(acc.token, '/api/trial/help-requests/mine');
    check('help request visible in student history as RESOLVED',
      mine.status === 200 && asArray(mine.json).some((h) => h.id === help.id && h.status === 'RESOLVED'),
      `got ${mine.status}`);
  }

  const auditCreate = await req(S.T.admin, '/api/research/trial/feedback-audits', {
    method: 'POST',
    body: {
      practiceSessionId: acc.sessionId,
      turnNumber: 2,
      coachingAccurate: true,
      toneAppropriate: true,
      reportAccurate: true,
      issueCategory: 'NONE',
      note: '试走反馈审计',
    },
  });
  const audit = auditCreate.json?.audit;
  const metrics = auditCreate.json?.metrics;
  check('MIST feedback audit saved with agreement metrics',
    auditCreate.status === 201 && audit?.id != null && audit?.practiceSessionId === acc.sessionId &&
    audit?.studyCode === acc.studyCode && audit?.turnNumber === 2 &&
    audit?.coachingAccurate === true && audit?.toneAppropriate === true && audit?.reportAccurate === true &&
    audit?.auditorStaffId != null && (metrics?.totalAudits ?? 0) >= 1 &&
    metrics?.coachingAccurateRate === 1.0 && metrics?.toneAppropriateRate === 1.0 && metrics?.reportAccurateRate === 1.0,
    `got ${auditCreate.status}, totalAudits ${metrics?.totalAudits}`);

  const sessionsRes = await req(S.T.admin, '/api/research/trial/feedback-audits/sessions');
  const sessions = asArray(sessionsRes.json);
  const target = sessions.find((s) => s.sessionId === acc.sessionId);
  check('audit session list exposes MIST session transcript, coaching, report & audits only',
    sessionsRes.status === 200 && !!target && target.aliasDisplay === acc.aliasDisplay &&
    target.transcript?.length === 2 && (target.coachingHistory?.length ?? 0) >= 1 &&
    target.report != null && (target.audits?.length ?? 0) >= 1 &&
    target.audits.some((a) => a.id === audit?.id) &&
    !sessions.some((s) => s.sessionId === S.control.sessionId),
    `status ${sessionsRes.status}, sessions ${sessions.length}, target ${!!target}`);
}]);

scenarios.push(['S6 blind dual rating & queue de-identification', async () => {
  if (!S.mist?.blindToken || !S.control?.blindToken) {
    check('prerequisite: baseline behavioral tasks submitted', false);
    return;
  }
  const token = S.mist.blindToken;
  const queueAdmin = await req(S.T.admin, '/api/research/trial/ratings/queue');
  const queueDoctor = await req(S.T.doctor, '/api/research/trial/ratings/queue');
  const items = asArray(queueAdmin.json);
  const item = items.find((i) => i.blindToken === token);
  const allowedKeys = ['blindToken', 'scenarioTitle', 'scenarioPrompt', 'secondPrompt', 'rubric', 'turn1UserText', 'turn1NpcReply', 'turn2UserText', 'ratingsCount', 'myRating'];

  check('blind queue exposes both raters the BASELINE task without identity or arm',
    queueAdmin.status === 200 && queueDoctor.status === 200 && !!item &&
    token !== S.control.blindToken &&
    !!item.scenarioTitle && !!item.scenarioPrompt && !!item.secondPrompt && !!item.rubric && !!item.turn1NpcReply &&
    item.turn1UserText === S.mist.taskText.turn1 && item.turn2UserText === S.mist.taskText.turn2 &&
    item.ratingsCount === 0 && item.myRating == null,
    `status ${queueAdmin.status}/${queueDoctor.status}, found ${!!item}, ratings ${item?.ratingsCount}`);

  const queueKeys = collectKeys(items);
  const forbiddenKeys = ['taskId', 'scenarioCode', 'studyCode', 'studentId', 'aliasDisplay', 'trialArm', 'timepoint', 'transferOrder', 'submittedAt', 'studentNumber', 'fullName', 'phone'];
  const leakedKeys = forbiddenKeys.filter((k) => queueKeys.has(k));
  check('blind queue payload omits identity/arm/timepoint keys',
    leakedKeys.length === 0, `leaked keys: ${leakedKeys.join(',')}`);
  check('blind queue items only expose allowed fields',
    !!item && Object.keys(item).every((k) => allowedKeys.includes(k)), `keys: ${item ? Object.keys(item).join(',') : 'n/a'}`);

  const queueText = JSON.stringify(items);
  const forbiddenTokens = ['MIST', 'CONTROL', 'BASELINE', 'ENDPOINT',
    S.mist.studyCode, S.mist.aliasDisplay, S.control.studyCode, S.control.aliasDisplay,
    S.mist.studentNumber, S.mist.fullName, S.mist.phone,
    S.control.studentNumber, S.control.fullName, S.control.phone];
  const leakedTokens = forbiddenTokens.filter((v) => v && queueText.includes(v));
  check('blind queue serialized payload contains no arm/timepoint/study/PII strings',
    leakedTokens.length === 0, `leaked: ${leakedTokens.length} token(s)`);

  const rate1 = await req(S.T.admin, `/api/research/trial/ratings/${token}`, {
    method: 'POST',
    body: { criterion1Score: 2, criterion2Score: 1, note: '盲评一：表达清晰' },
  });
  const r1 = rate1.json;
  check('Rater 1 submits total 3 (slot 1, first rating)',
    rate1.status === 200 && r1?.raterSlot === 1 && r1?.criterion1Score === 2 && r1?.criterion2Score === 1 &&
    r1?.totalScore === 3 && r1?.ratingsCount === 1 && r1?.exactMatch == null && r1?.withinOnePoint == null && r1?.meanScore == null,
    `got ${rate1.status}, slot ${r1?.raterSlot}, total ${r1?.totalScore}`);

  const dupRate = await req(S.T.admin, `/api/research/trial/ratings/${token}`, {
    method: 'POST',
    body: { criterion1Score: 2, criterion2Score: 2 },
  });
  check('duplicate rating by same rater rejected (409 DUPLICATE_RATER_SUBMISSION)',
    dupRate.status === 409 && errCode(dupRate) === 'DUPLICATE_RATER_SUBMISSION',
    `got ${dupRate.status}: ${errCode(dupRate)}`);

  const badScore = await req(S.T.admin, `/api/research/trial/ratings/${S.control.blindToken}`, {
    method: 'POST',
    body: { criterion1Score: 3, criterion2Score: 0 },
  });
  check('out-of-range rubric score rejected (400 INVALID_RUBRIC_SCORE)',
    badScore.status === 400 && errCode(badScore) === 'INVALID_RUBRIC_SCORE',
    `got ${badScore.status}: ${errCode(badScore)}`);

  const rate2 = await req(S.T.doctor, `/api/research/trial/ratings/${token}`, {
    method: 'POST',
    body: { criterion1Score: 1, criterion2Score: 1, note: '盲评二：结构完整' },
  });
  const r2 = rate2.json;
  check('Rater 2 submits total 2 -> disagreement stats (mean 2.5, withinOnePoint)',
    rate2.status === 200 && r2?.raterSlot === 2 && r2?.totalScore === 2 && r2?.ratingsCount === 2 &&
    r2?.exactMatch === false && r2?.withinOnePoint === true && r2?.meanScore === 2.5,
    `got ${rate2.status}, slot ${r2?.raterSlot}, exact ${r2?.exactMatch}, mean ${r2?.meanScore}`);

  const queueDoctorAgain = await req(S.T.doctor, '/api/research/trial/ratings/queue');
  const rated = asArray(queueDoctorAgain.json).find((i) => i.blindToken === token);
  check('rater sees own rating history on queue re-fetch with ratingsCount 2',
    queueDoctorAgain.status === 200 && rated?.ratingsCount === 2 && rated?.myRating?.totalScore === 2,
    `got ${queueDoctorAgain.status}, count ${rated?.ratingsCount}`);
}]);

scenarios.push(['S7 research export (JSON + CSV), de-identification & zero-PII', async () => {
  if (!S.mist?.studyCode || !S.control?.studyCode) {
    check('prerequisite: paired participants with studyCodes available', false);
    return;
  }

  const jsonRes = await req(S.T.admin, '/api/research/trial/export?format=json');
  const payload = jsonRes.json;
  check('JSON export returns payload with rows',
    jsonRes.status === 200 && !!payload?.generatedAt && Array.isArray(payload?.rows) &&
    payload.totalRows === payload.rows.length && payload.totalRows >= 2,
    `got ${jsonRes.status}, rows ${payload?.rows?.length}`);
  if (jsonRes.status !== 200 || !Array.isArray(payload?.rows)) return;
  const rows = payload.rows;
  const rowM = rows.find((r) => r.studyCode === S.mist.studyCode);
  const rowC = rows.find((r) => r.studyCode === S.control.studyCode);
  check('export contains both participants keyed by studyCode + alias',
    !!rowM && !!rowC &&
    rowM.aliasDisplay === S.mist.aliasDisplay && rowM.trialArm === 'MIST' &&
    rowC.aliasDisplay === S.control.aliasDisplay && rowC.trialArm === 'CONTROL',
    `mist row ${!!rowM}, control row ${!!rowC}`);

  if (rowM) {
    check('MIST row: consent, status, baseline scales & BASE7 covariates',
      rowM.status === 'ACTIVE' && rowM.consentAccepted === true &&
      rowM.lsasScreenScore === 96 && rowM.lsasFearScore === 48 && rowM.lsasAvoidanceScore === 48 &&
      rowM.commSelfEfficacyBaseline === 76 && rowM.bfne12Baseline === 40 &&
      rowM.base7Distress === 6 && rowM.base7Impact === 5 &&
      rowM.base7Willingness === 8 && rowM.base7Expectancy === 7 &&
      rowM.base7Preference === '互动对话' && rowM.base7PriorTool === '没有' &&
      rowM.base7CurrentHelp === '心理治疗' && rowM.base7NeedsTherapyReview === true &&
      typeof rowM.covariatesSummary === 'string' && rowM.covariatesSummary.includes('distress') &&
      rowM.covariatesSummary.includes('current_help'),
      `lsas ${rowM.lsasScreenScore}, cse ${rowM.commSelfEfficacyBaseline}, bfne ${rowM.bfne12Baseline}, review ${rowM.base7NeedsTherapyReview}`);
    check('MIST row: endpoint scales, EXIT feedback, TRANSFER_AB & POST_SESSION populated',
      rowM.lsasEndpointScore === 48 && rowM.commSelfEfficacyEndpoint === 95 && rowM.bfne12Endpoint === 32 &&
      rowM.exitAcceptability === 8 && rowM.exitOtherTool === '否' &&
      rowM.exitSupportChangeCounsel === '未用' && rowM.exitSupportChangeTherapy === '继续且未变' &&
      rowM.exitSupportChangeMedicine === '未用' && rowM.exitComment === ENDPOINT_FEEDBACK.comment &&
      typeof rowM.endpointFeedbackSummary === 'string' && rowM.endpointFeedbackSummary.includes('support_change') &&
      ['AB', 'BA'].includes(rowM.transferOrder) && rowM.baselineScenarioCode === S.mist.scenarioCode &&
      rowM.postSessionCount === 1 && rowM.postSessionRecords?.[0]?.timepoint === 'DAY_2' &&
      rowM.postSessionRecords?.[0]?.moodNow === 7 && rowM.postSessionRecords?.[0]?.burden === 3 &&
      rowM.postSessionRecords?.[0]?.difficulty === '紧张或受挫',
      `lsasEnd ${rowM.lsasEndpointScore}, bfneEnd ${rowM.bfne12Endpoint}, exit ${rowM.exitAcceptability}, order ${rowM.transferOrder}, post ${rowM.postSessionCount}`);
    check('MIST row: dual blind rating totals, mean 2.5, agreement 0',
      rowM.baselineRater1 === 3 && rowM.baselineRater2 === 2 && rowM.baselineMean === 2.5 &&
      rowM.raterAgreementRate === 0 && rowM.endpointRater1 == null && rowM.endpointRater2 == null && rowM.endpointMean == null,
      `r1 ${rowM.baselineRater1}, r2 ${rowM.baselineRater2}, mean ${rowM.baselineMean}, agreement ${rowM.raterAgreementRate}`);
    check('MIST row: DAILY5 day 1 (symptom 4, avoidance 75% COMPUTED)',
      rowM.dailyAssignedCount === 1 && rowM.dailyCompletedCount === 1 &&
      rowM.dailyMeasures?.day1?.status === 'COMPLETED' &&
      rowM.dailyMeasures.day1.measureVersion === MEASURE_VERSION &&
      rowM.dailyMeasures.day1.moodNow === 5 && rowM.dailyMeasures.day1.interestLow === 2 &&
      rowM.dailyMeasures.day1.moodLow === 2 && rowM.dailyMeasures.day1.symptomScore === 4 &&
      rowM.dailyMeasures.day1.participated === 1 && rowM.dailyMeasures.day1.avoided === 3 &&
      Number(rowM.dailyMeasures.day1.avoidancePercent) === 75 &&
      rowM.dailyMeasures.day1.avoidanceReason === 'COMPUTED',
      `pct ${rowM.dailyMeasures?.day1?.avoidancePercent}, reason ${rowM.dailyMeasures?.day1?.avoidanceReason}, symptom ${rowM.dailyMeasures?.day1?.symptomScore}`);
    check('MIST row: practice log auto-sync counters',
      rowM.practicesCompleted === 1 && rowM.totalActiveSeconds === 75 && rowM.totalEffectiveTurns === 2 &&
      rowM.totalRepracticeCount === 1 && rowM.hadTechnicalIssue === false && rowM.totalIssueSeconds === 0,
      `practices ${rowM.practicesCompleted}, active ${rowM.totalActiveSeconds}, turns ${rowM.totalEffectiveTurns}, repractice ${rowM.totalRepracticeCount}`);
    check('MIST row: help request, support minutes, feedback audit & risk event counts',
      rowM.helpRequestCount === 1 && rowM.supportContactCount === 1 && rowM.totalSupportMinutes === 20 &&
      rowM.mistAuditCount === 1 && (rowM.externalRiskEventCount ?? 0) >= 1,
      `help ${rowM.helpRequestCount}, support ${rowM.supportContactCount}/${rowM.totalSupportMinutes}, audits ${rowM.mistAuditCount}, risk ${rowM.externalRiskEventCount}`);
  }

  if (rowC) {
    check('CONTROL row: consent/status, baseline scales & TRANSFER_AB without endpoint scales',
      rowC.status === 'ACTIVE' && rowC.consentAccepted === true &&
      rowC.lsasScreenScore === 96 && rowC.commSelfEfficacyBaseline === 76 && rowC.bfne12Baseline === 40 &&
      rowC.base7NeedsTherapyReview === true && ['AB', 'BA'].includes(rowC.transferOrder) &&
      rowC.baselineScenarioCode === S.control.scenarioCode &&
      rowC.lsasEndpointScore == null && rowC.commSelfEfficacyEndpoint == null && rowC.bfne12Endpoint == null &&
      rowC.exitAcceptability == null && rowC.postSessionCount === 0,
      `lsas ${rowC.lsasScreenScore}, bfne ${rowC.bfne12Baseline}, endpoint ${rowC.lsasEndpointScore}`);
    check('CONTROL row: no ratings recorded',
      rowC.baselineRater1 == null && rowC.baselineRater2 == null && rowC.baselineMean == null && rowC.raterAgreementRate == null,
      `r1 ${rowC.baselineRater1}, agreement ${rowC.raterAgreementRate}`);
    check('CONTROL row: DAILY5 day 1 (symptom 1, avoidance NO_OPPORTUNITY)',
      rowC.dailyAssignedCount === 1 && rowC.dailyCompletedCount === 1 &&
      rowC.dailyMeasures?.day1?.status === 'COMPLETED' &&
      rowC.dailyMeasures.day1.measureVersion === MEASURE_VERSION &&
      rowC.dailyMeasures.day1.moodNow === 6 && rowC.dailyMeasures.day1.interestLow === 1 &&
      rowC.dailyMeasures.day1.moodLow === 0 && rowC.dailyMeasures.day1.symptomScore === 1 &&
      rowC.dailyMeasures.day1.participated === 0 && rowC.dailyMeasures.day1.avoided === 0 &&
      rowC.dailyMeasures.day1.avoidancePercent == null &&
      rowC.dailyMeasures.day1.avoidanceReason === 'NO_OPPORTUNITY',
      `reason ${rowC.dailyMeasures?.day1?.avoidanceReason}, symptom ${rowC.dailyMeasures?.day1?.symptomScore}`);
    check('CONTROL row: static reading counters (dialogue metrics null)',
      rowC.practicesCompleted === 1 && rowC.totalActiveSeconds === 25 &&
      rowC.totalEffectiveTurns == null && rowC.totalReportCount == null && rowC.totalRepracticeCount == null &&
      rowC.readingSessionsCompleted === 1 && rowC.readingSessionsPartial === 0 &&
      rowC.readingTotalVisibleSeconds === 25 && rowC.readingTotalPauseSeconds === 5 &&
      rowC.readingTotalWaitSeconds === 0 && rowC.readingDistinctPagesTotal === 3 &&
      rowC.readingMaterialVersion === READING_MATERIAL_VERSION && rowC.hadTechnicalIssue === false,
      `practices ${rowC.practicesCompleted}, visible ${rowC.readingTotalVisibleSeconds}, pages ${rowC.readingDistinctPagesTotal}, ver ${rowC.readingMaterialVersion}`);
    check('CONTROL row: zero support, audit & risk counters',
      rowC.helpRequestCount === 0 && rowC.supportContactCount === 0 && rowC.totalSupportMinutes === 0 &&
      rowC.mistAuditCount === 0 && rowC.externalRiskEventCount === 0,
      `help ${rowC.helpRequestCount}, support ${rowC.supportContactCount}, audits ${rowC.mistAuditCount}, risk ${rowC.externalRiskEventCount}`);
  }

  check('cohort rater agreement reflects the single mismatched dual-rated pair',
    payload.cohortRaterAgreementRate === 0, `cohort rate ${payload.cohortRaterAgreementRate}`);

  const pii = piiValues();
  const jsonText = JSON.stringify(payload);
  const jsonLeaks = pii.filter((v) => jsonText.includes(v));
  const jsonKeys = collectKeys(payload);
  const forbiddenExportKeys = ['studentId', 'studentNumber', 'studentName', 'fullName', 'phone', 'idCardNumber', 'email', 'password'];
  const leakedExportKeys = forbiddenExportKeys.filter((k) => jsonKeys.has(k));
  check('JSON export contains zero student PII strings and no identifying keys',
    pii.length >= 4 && jsonLeaks.length === 0 && leakedExportKeys.length === 0,
    `leaked values ${jsonLeaks.length}, leaked keys ${leakedExportKeys.join(',')}`);

  const csvRes = await req(S.T.admin, '/api/research/trial/export?format=csv');
  check('CSV export returns text/csv with UTF-8 BOM and CRLF line endings',
    csvRes.status === 200 && csvRes.contentType.toLowerCase().includes('text/csv') &&
    csvRes.text.startsWith('\uFEFF') && csvRes.text.includes('\r\n') &&
    !csvRes.text.slice(1).replace(/\r\n/g, '').includes('\n'),
    `status ${csvRes.status}, content-type ${csvRes.contentType}`);
  if (csvRes.status !== 200) return;

  const csvBody = csvRes.text.replace(/^\uFEFF/, '');
  const parsed = parseCsv(csvBody);
  const header = parsed[0] || [];
  const dataRows = parsed.slice(1).filter((r) => r.length > 1 || (r[0] ?? '') !== '');
  const col = Object.fromEntries(header.map((h, i) => [h, i]));
  const cell = (row, key) => (col[key] === undefined ? undefined : row[col[key]]);
  check('CSV header starts with studyCode and row count matches JSON export',
    header[0] === 'studyCode' && dataRows.length === payload.totalRows &&
    ['aliasDisplay', 'trialArm', 'bfne12Baseline', 'base7Distress', 'base7NeedsTherapyReview',
      'exitAcceptability', 'transferOrder', 'baselineScenarioCode', 'postSessionCount',
      'day1_measure_version', 'day1_avoidance_percent', 'day1_avoidance_reason',
      'dailyCompletedCount', 'practicesCompleted', 'readingSessionsCompleted',
      'readingMaterialVersion', 'externalRiskEventCount']
      .every((k) => col[k] !== undefined),
    `header[0] ${header[0]}, csv rows ${dataRows.length}, json rows ${payload.totalRows}`);

  const csvM = dataRows.find((r) => cell(r, 'studyCode') === S.mist.studyCode);
  const csvC = dataRows.find((r) => cell(r, 'studyCode') === S.control.studyCode);
  check('CSV contains both participant rows', !!csvM && !!csvC, `mist ${!!csvM}, control ${!!csvC}`);

  if (csvM) {
    check('CSV MIST row: identity, arm, scores, BASE7, EXIT & POST_SESSION',
      cell(csvM, 'aliasDisplay') === S.mist.aliasDisplay && cell(csvM, 'trialArm') === 'MIST' &&
      cell(csvM, 'status') === 'ACTIVE' && cell(csvM, 'consentAccepted') === 'true' &&
      cell(csvM, 'lsasScreenScore') === '96' && cell(csvM, 'lsasEndpointScore') === '48' &&
      cell(csvM, 'commSelfEfficacyBaseline') === '76' && cell(csvM, 'commSelfEfficacyEndpoint') === '95' &&
      cell(csvM, 'bfne12Baseline') === '40' && cell(csvM, 'bfne12Endpoint') === '32' &&
      cell(csvM, 'base7Distress') === '6' && cell(csvM, 'base7Preference') === '互动对话' &&
      cell(csvM, 'base7CurrentHelp') === '心理治疗' && cell(csvM, 'base7NeedsTherapyReview') === 'true' &&
      cell(csvM, 'exitAcceptability') === '8' && cell(csvM, 'exitOtherTool') === '否' &&
      cell(csvM, 'exitSupportChangeTherapy') === '继续且未变' &&
      ['AB', 'BA'].includes(cell(csvM, 'transferOrder')) &&
      cell(csvM, 'baselineScenarioCode') === S.mist.scenarioCode &&
      cell(csvM, 'postSessionCount') === '1',
      `arm ${cell(csvM, 'trialArm')}, bfne ${cell(csvM, 'bfne12Baseline')}/${cell(csvM, 'bfne12Endpoint')}, exit ${cell(csvM, 'exitAcceptability')}`);
    check('CSV MIST row: ratings & DAILY5 cells',
      cell(csvM, 'baselineRater1') === '3' && cell(csvM, 'baselineRater2') === '2' &&
      cell(csvM, 'baselineMean') === '2.5' && cell(csvM, 'raterAgreementRate') === '0.0' &&
      cell(csvM, 'dailyAssignedCount') === '1' && cell(csvM, 'dailyCompletedCount') === '1' &&
      cell(csvM, 'day1_status') === 'COMPLETED' && cell(csvM, 'day1_measure_version') === MEASURE_VERSION &&
      cell(csvM, 'day1_mood_now') === '5' && cell(csvM, 'day1_interest_low') === '2' &&
      cell(csvM, 'day1_mood_low') === '2' && cell(csvM, 'day1_symptom_score') === '4' &&
      cell(csvM, 'day1_participated') === '1' && cell(csvM, 'day1_avoided') === '3' &&
      Number(cell(csvM, 'day1_avoidance_percent')) === 75 &&
      cell(csvM, 'day1_avoidance_reason') === 'COMPUTED',
      `pct ${cell(csvM, 'day1_avoidance_percent')}, reason ${cell(csvM, 'day1_avoidance_reason')}`);
    check('CSV MIST row: practice, support, audit & risk counters',
      cell(csvM, 'practicesCompleted') === '1' && cell(csvM, 'totalActiveSeconds') === '75' &&
      cell(csvM, 'totalEffectiveTurns') === '2' && cell(csvM, 'totalRepracticeCount') === '1' &&
      cell(csvM, 'hadTechnicalIssue') === 'false' && cell(csvM, 'supportContactCount') === '1' &&
      cell(csvM, 'totalSupportMinutes') === '20' && cell(csvM, 'helpRequestCount') === '1' &&
      cell(csvM, 'mistAuditCount') === '1' && Number(cell(csvM, 'externalRiskEventCount')) >= 1,
      `active ${cell(csvM, 'totalActiveSeconds')}, support ${cell(csvM, 'supportContactCount')}/${cell(csvM, 'totalSupportMinutes')}, risk ${cell(csvM, 'externalRiskEventCount')}`);
  }

  if (csvC) {
    check('CSV CONTROL row: arm, N/A avoidance & DAILY5 NO_OPPORTUNITY cells',
      cell(csvC, 'aliasDisplay') === S.control.aliasDisplay && cell(csvC, 'trialArm') === 'CONTROL' &&
      cell(csvC, 'lsasEndpointScore') === '' && cell(csvC, 'bfne12Baseline') === '40' &&
      cell(csvC, 'bfne12Endpoint') === '' && cell(csvC, 'baselineRater1') === '' &&
      cell(csvC, 'baselineMean') === '' && cell(csvC, 'raterAgreementRate') === '' &&
      cell(csvC, 'dailyCompletedCount') === '1' && cell(csvC, 'day1_status') === 'COMPLETED' &&
      cell(csvC, 'day1_measure_version') === MEASURE_VERSION &&
      cell(csvC, 'day1_mood_now') === '6' && cell(csvC, 'day1_symptom_score') === '1' &&
      cell(csvC, 'day1_participated') === '0' && cell(csvC, 'day1_avoided') === '0' &&
      cell(csvC, 'day1_avoidance_percent') === 'N/A' &&
      cell(csvC, 'day1_avoidance_reason') === 'NO_OPPORTUNITY',
      `pct "${cell(csvC, 'day1_avoidance_percent')}", reason ${cell(csvC, 'day1_avoidance_reason')}`);
    check('CSV CONTROL row: reading counters, N/A dialogue metrics & zero support/audit/risk',
      cell(csvC, 'practicesCompleted') === '1' && cell(csvC, 'totalActiveSeconds') === '25' &&
      cell(csvC, 'totalEffectiveTurns') === 'N/A' && cell(csvC, 'totalReportCount') === 'N/A' &&
      cell(csvC, 'totalRepracticeCount') === 'N/A' &&
      cell(csvC, 'readingSessionsCompleted') === '1' && cell(csvC, 'readingSessionsPartial') === '0' &&
      cell(csvC, 'readingTotalVisibleSeconds') === '25' && cell(csvC, 'readingTotalPauseSeconds') === '5' &&
      cell(csvC, 'readingDistinctPagesTotal') === '3' &&
      cell(csvC, 'readingMaterialVersion') === READING_MATERIAL_VERSION &&
      cell(csvC, 'supportContactCount') === '0' && cell(csvC, 'totalSupportMinutes') === '0' &&
      cell(csvC, 'helpRequestCount') === '0' && cell(csvC, 'mistAuditCount') === '0' &&
      cell(csvC, 'externalRiskEventCount') === '0',
      `active ${cell(csvC, 'totalActiveSeconds')}, turns ${cell(csvC, 'totalEffectiveTurns')}, readingPages ${cell(csvC, 'readingDistinctPagesTotal')}`);
  }

  const csvLeaks = pii.filter((v) => csvRes.text.includes(v));
  check('CSV export contains zero student PII strings', pii.length >= 4 && csvLeaks.length === 0, `leaked values ${csvLeaks.length}`);

  const badFormat = await req(S.T.admin, '/api/research/trial/export?format=xml');
  check('unsupported export format rejected (400 INVALID_EXPORT_FORMAT)',
    badFormat.status === 400 && errCode(badFormat) === 'INVALID_EXPORT_FORMAT',
    `got ${badFormat.status}: ${errCode(badFormat)}`);
}]);

scenarios.push(['S8 role boundaries', async () => {
  if (!S.mist?.token || !S.T.admin || !S.T.doctor) {
    check('prerequisite: student and staff tokens available', false);
    return;
  }
  const queueForStudent = await req(S.mist.token, '/api/research/trial/ratings/queue');
  check('student cannot read blind rating queue (403)', queueForStudent.status === 403, `got ${queueForStudent.status}`);

  const exportForStudent = await req(S.mist.token, '/api/research/trial/export?format=json');
  check('student cannot read research export (403)', exportForStudent.status === 403, `got ${exportForStudent.status}`);

  const timelineForAdmin = await req(S.T.admin, '/api/trial/sessions/timeline');
  check('TRIAL_ADMIN cannot access student session timeline (403)', timelineForAdmin.status === 403, `got ${timelineForAdmin.status}`);

  const todayForDoctor = await req(S.T.doctor, '/api/trial/daily-measure/today');
  check('DOCTOR cannot access student daily measure (403)', todayForDoctor.status === 403, `got ${todayForDoctor.status}`);

  const logForAdmin = await req(S.T.admin, '/api/trial/daily-measure/log', { method: 'POST', body: { q2HadOpportunity: false } });
  check('TRIAL_ADMIN cannot submit daily measure log (403)', logForAdmin.status === 403, `got ${logForAdmin.status}`);
}]);

// ------------------------------------------------------------------ main ----
async function main() {
  console.log(`\nTrial dry-run E2E against explicit test target\nstarted ${new Date().toISOString()}${MIST_URL ? `\nMIST stub: ${MIST_URL}` : ''}\n`);

  for (const [name, fn] of scenarios) {
    currentScenario = name;
    console.log(`\n== ${name}`);
    try {
      await fn();
    } catch (e) {
      check('scenario completed without unexpected error', false, e?.message || 'unexpected error');
    }
  }

  const pass = results.filter((r) => r.status === 'PASS').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  const skipped = results.filter((r) => r.status === 'SKIP').length;

  console.log(`\n${'='.repeat(60)}\nSUMMARY  PASS ${pass}  FAIL ${fail}  SKIP ${skipped}\n${'='.repeat(60)}`);
  for (const f of results.filter((r) => r.status !== 'PASS')) {
    console.log(`  [${f.status}] ${f.scenario} / ${f.name} — ${f.detail}`);
  }

  const report = {
    target: 'explicit-test-environment',
    ranAt: new Date().toISOString(),
    armPairingFallbackUsed: S.fallbackUsed,
    pass,
    fail,
    skip: skipped,
    results,
  };
  const here = dirname(fileURLToPath(import.meta.url));
  mkdirSync(here, { recursive: true });
  writeFileSync(join(here, 'trial-report.json'), JSON.stringify(report, null, 2));
  const md = [
    `# Trial E2E Report — ${report.ranAt}`,
    '',
    `Target: explicit test environment · **PASS ${pass} / FAIL ${fail} / SKIP ${skipped}**`,
    '',
    '| Scenario | Check | Status | Detail |',
    '|---|---|---|---|',
    ...results.map((r) => `| ${r.scenario} | ${r.name} | ${r.status} | ${r.detail ? r.detail.replaceAll('|', '\\|').slice(0, 200) : ''} |`),
  ].join('\n');
  writeFileSync(join(here, 'trial-report.md'), md);
  console.log(`\nreports written: e2e/trial-report.json, e2e/trial-report.md`);

  process.exit(fail > 0 ? 1 : 0);
}

main().catch(() => { console.error('Trial E2E runner failed; sensitive response details omitted.'); process.exit(2); });
