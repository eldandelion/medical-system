#!/usr/bin/env node
/**
 * Full-stack browser role-crawl test across all Desktop and Mobile roles.
 * Drives real browser UI interactions with strict /api/ HTTP >= 400, request-failure,
 * and pageerror guards, plus RBAC endpoint boundary assertions.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { resolve } = require('node:path');
const { launchBrowser, createApiGuard } = require('./lib/browser.cjs');

function validateLoopbackEnv(name, { ensureTrailingSlash = false } = {}) {
  const raw = process.env[name];
  if (!raw) throw new Error(`Missing required environment variable: ${name}`);
  const u = new URL(raw);
  if (u.protocol !== 'http:' || u.hostname !== '127.0.0.1' || u.username || u.password) {
    throw new Error(`${name} must be an explicit http://127.0.0.1 URL without credentials`);
  }
  let normalized = u.toString();
  if (ensureTrailingSlash && !normalized.endsWith('/')) normalized += '/';
  return { raw: normalized, origin: u.origin };
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function installOriginGuard(page, allowedOrigins) {
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = req.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return req.continue();
    try {
      if (allowedOrigins.has(new URL(url).origin)) return req.continue();
    } catch {
      // Invalid URL blocked below
    }
    return req.abort();
  });
}

async function fillMdTextField(page, selector, value) {
  const input = await page.waitForSelector(selector, { timeout: 20000 });
  await input.click();
  await input.evaluate((el) => {
    el.value = '';
    el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  });
  await page.keyboard.type(value, { delay: 15 });
}

function waitForPostPath(page, suffix) {
  return page.waitForResponse((res) => {
    try {
      return new URL(res.url()).pathname.endsWith(suffix) && res.request().method() === 'POST';
    } catch {
      return false;
    }
  }, { timeout: 20000 });
}

async function clickByLabelOrText(page, selector, targetLabel, errorMessage) {
  await page.waitForFunction(
    (sel, target) => [...document.querySelectorAll(sel)].some((el) => el.textContent?.trim() === target),
    { timeout: 10000 },
    selector,
    targetLabel
  );
  await page.evaluate(
    (sel, target, err) => {
      const el = [...document.querySelectorAll(sel)].find((node) => node.textContent?.trim() === target);
      if (!el) throw new Error(err);
      el.click();
    },
    selector,
    targetLabel,
    errorMessage
  );
}

async function clickIconButton(page, selector, iconName, errorMessage) {
  await page.waitForFunction(
    (sel, icon) =>
      [...document.querySelectorAll(sel)].some((btn) => btn.querySelector('md-icon')?.textContent?.trim() === icon),
    { timeout: 10000 },
    selector,
    iconName
  );
  await page.evaluate(
    (sel, icon, err) => {
      const btn = [...document.querySelectorAll(sel)].find(
        (node) => node.querySelector('md-icon')?.textContent?.trim() === icon
      );
      if (!btn) throw new Error(err);
      btn.click();
    },
    selector,
    iconName,
    errorMessage
  );
}

async function openDesktopRole({ page, guard, desktopUrl, role, identifier, password }) {
  guard.setContext(`${role}:boot`);
  await page.goto(desktopUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('div[title][class*=rounded-full]', { timeout: 20000 });
  await guard.waitForApiIdle();

  guard.setContext(`${role}:login`);
  await page.click('div[title][class*=rounded-full]');
  await clickByLabelOrText(page, 'span', '添加其他账号', 'Account menu item 添加其他账号 absent');

  await fillMdTextField(page, 'md-outlined-text-field >>> input', identifier);
  const verifyPromise = waitForPostPath(page, '/api/auth/verify-identifier');
  await page.keyboard.press('Enter');
  const verifyRes = await verifyPromise;
  assert.equal(verifyRes.status(), 200, `${role} verify-identifier failed with ${verifyRes.status()}`);

  await fillMdTextField(page, 'md-outlined-text-field[type=password] >>> input', password);
  const loginPromise = waitForPostPath(page, '/api/auth/login');
  await page.keyboard.press('Enter');
  const loginRes = await loginPromise;
  assert.equal(loginRes.status(), 200, `${role} login failed with ${loginRes.status()}`);

  await guard.waitForApiIdle();
  await page.waitForSelector('aside div.cursor-pointer', { timeout: 20000 });
  await guard.waitForApiIdle();
}

async function clickSidebarTab(page, guard, role, label) {
  guard.setContext(`${role}:tab:${label}`);
  await page.waitForFunction(
    (targetLabel) => {
      const items = [...document.querySelectorAll('aside div.cursor-pointer')];
      const pool = items.length ? items : [...document.querySelectorAll('div.cursor-pointer')];
      return pool.some(
        (el) =>
          [...el.querySelectorAll('span:not(.material-symbols-outlined)')].some(
            (s) => s.textContent?.trim() === targetLabel
          ) || el.textContent?.trim().endsWith(targetLabel)
      );
    },
    { timeout: 15000 },
    label
  );

  await page.evaluate((targetLabel) => {
    const items = [...document.querySelectorAll('aside div.cursor-pointer')];
    const pool = items.length ? items : [...document.querySelectorAll('div.cursor-pointer')];
    const match = pool.find(
      (el) =>
        [...el.querySelectorAll('span:not(.material-symbols-outlined)')].some(
          (s) => s.textContent?.trim() === targetLabel
        ) || el.textContent?.trim().endsWith(targetLabel)
    );
    if (!match) throw new Error(`Sidebar tab not found: ${targetLabel}`);
    match.click();
  }, label);

  await guard.waitForApiIdle();
}

async function clickDetailTabs(page, guard, ctx, detailTabs) {
  if (!detailTabs.length) return;
  await page.waitForSelector('md-secondary-tab', { timeout: 3000 }).catch(() => null);
  for (const tabLabel of detailTabs) {
    guard.setContext(`${ctx}:detailTab:${tabLabel}`);
    const tabClicked = await page.evaluate((target) => {
      const tab = [...document.querySelectorAll('md-secondary-tab')].find((el) =>
        el.textContent?.includes(target)
      );
      if (!tab) return false;
      tab.click();
      return true;
    }, tabLabel);
    if (tabClicked) await guard.waitForApiIdle();
  }
}

async function clickFirstTableRowAndTabs(page, guard, ctx, detailTabs = [], { requireRow = false } = {}) {
  guard.setContext(ctx);
  const rowSelector = 'div.flex.items-center.px-6.py-3\\.5.cursor-pointer.group';
  await page.waitForSelector(rowSelector, { timeout: 3000 }).catch(() => null);
  const clicked = await page.evaluate((sel) => {
    const rows = document.querySelectorAll(sel);
    if (!rows.length) return false;
    rows[0].click();
    return true;
  }, rowSelector);

  if (!clicked) {
    assert.ok(!requireRow, `${ctx}: expected at least one table row, but found none`);
    return false;
  }

  await guard.waitForApiIdle();
  await clickDetailTabs(page, guard, ctx, detailTabs);

  const closeBtn = await page.$('button[aria-label="关闭"]');
  if (closeBtn) {
    guard.setContext(`${ctx}:closeDetail`);
    await closeBtn.click();
    await pause(300);
    await guard.waitForApiIdle();
  }
  return true;
}

async function clickSegmentedTab(page, guard, ctx, label) {
  guard.setContext(ctx);
  await page.waitForFunction(
    (target) => [...document.querySelectorAll('button')].some((b) => b.textContent?.trim().includes(target)),
    { timeout: 10000 },
    label
  );
  await page.evaluate((target) => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim().includes(target));
    if (!btn) throw new Error(`Segmented tab not found: ${target}`);
    btn.click();
  }, label);
  await guard.waitForApiIdle();
}

async function openAndCloseCompose(page, guard, role, fabLabel) {
  guard.setContext(`${role}:compose:${fabLabel}`);
  const fabSelector = 'aside md-fab, md-fab, md-branded-fab, button, md-filled-button, md-filled-tonal-button';
  await page.waitForFunction(
    (sel, target) =>
      [...document.querySelectorAll(sel)].some(
        (el) => el.getAttribute('aria-label') === target || el.getAttribute('label') === target || el.textContent?.includes(target)
      ),
    { timeout: 15000 },
    fabSelector,
    fabLabel
  );
  await page.evaluate(
    (sel, target) => {
      const el = [...document.querySelectorAll(sel)].find(
        (node) => node.getAttribute('aria-label') === target || node.getAttribute('label') === target || node.textContent?.includes(target)
      );
      if (!el) throw new Error(`Compose FAB not found: ${target}`);
      el.click();
    },
    fabSelector,
    fabLabel
  );
  await guard.waitForApiIdle();
  await clickIconButton(page, 'md-icon-button', 'close', 'Creation sheet close button absent');
  await pause(350);
  await guard.waitForApiIdle();
}

async function openProfileView(page, guard, role) {
  guard.setContext(`${role}:profile`);
  await page.waitForSelector('div[title][class*=rounded-full]', { timeout: 15000 });
  await page.click('div[title][class*=rounded-full]');
  await clickByLabelOrText(page, 'span, button', '管理您的账号', 'Profile trigger 管理您的账号 absent');
  await guard.waitForApiIdle();
  await clickIconButton(page, 'header md-icon-button', 'arrow_back', 'Profile FullScreenView back button absent');
  await pause(350);
  await guard.waitForApiIdle();
}

async function openMobileRole({ page, guard, mobileUrl, role, identifier, password }) {
  guard.setContext(`${role}:boot`);
  await page.goto(mobileUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('md-outlined-text-field[type=password]', { timeout: 20000 });

  guard.setContext(`${role}:login`);
  await page.evaluate((idVal, pwVal) => {
    const fields = [...document.querySelectorAll('md-outlined-text-field')];
    const idField = fields.find((f) => f.label === '学号 / 工号' || f.type === 'text');
    const pwField = fields.find((f) => f.type === 'password' || f.label === '登录密码');
    if (!idField || !pwField) throw new Error('Mobile login fields absent');
    idField.value = idVal;
    idField.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    pwField.value = pwVal;
    pwField.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  }, identifier, password);

  const loginPromise = waitForPostPath(page, '/api/auth/login');
  await page.evaluate(() => {
    const nextBtn = [...document.querySelectorAll('button, md-filled-button')].find((el) =>
      el.textContent?.trim().endsWith('下一步')
    );
    if (!nextBtn) throw new Error('Mobile login 下一步 button absent');
    nextBtn.click();
  });

  const loginRes = await loginPromise;
  assert.equal(loginRes.status(), 200, `${role} mobile login failed with ${loginRes.status()}`);
  await page.waitForSelector('md-navigation-tab', { timeout: 20000 });
  await guard.waitForApiIdle();
}

async function clickMobileNavTab(page, guard, role, label) {
  guard.setContext(`${role}:tab:${label}`);
  await page.waitForFunction(
    (target) =>
      [...document.querySelectorAll('md-navigation-tab')].some(
        (tab) => tab.getAttribute('label') === target || tab.label === target || tab.textContent?.includes(target)
      ),
    { timeout: 15000 },
    label
  );
  await page.evaluate((target) => {
    const tab = [...document.querySelectorAll('md-navigation-tab')].find(
      (node) => node.getAttribute('label') === target || node.label === target || node.textContent?.includes(target)
    );
    if (!tab) throw new Error(`Mobile navigation tab not found: ${target}`);
    tab.click();
  }, label);
  await guard.waitForApiIdle();
}

async function openAndCloseMobileProfile(page, guard, role) {
  guard.setContext(`${role}:profile`);
  await page.waitForSelector('header button[aria-label="个人中心"]', { timeout: 15000 });
  await page.evaluate(() => {
    const avatarBtn = document.querySelector('header button[aria-label="个人中心"]');
    if (!avatarBtn) throw new Error('Mobile top-bar profile avatar button not found');
    avatarBtn.click();
  });
  await guard.waitForApiIdle();
  await page.waitForSelector('div[role="dialog"][aria-label="个人信息"] md-icon-button[aria-label="返回"]', {
    timeout: 10000,
  });
  await page.evaluate(() => {
    const backBtn = document.querySelector(
      'div[role="dialog"][aria-label="个人信息"] md-icon-button[aria-label="返回"]'
    );
    if (!backBtn) throw new Error('Mobile profile back arrow not found');
    backBtn.click();
  });
  await guard.waitForApiIdle();
  await page.waitForFunction(
    () => !document.querySelector('div[role="dialog"][aria-label="个人信息"]'),
    { timeout: 10000 }
  );
}

function filterPostBootLogs(guard) {
  return guard.getLogs().filter((l) => !l.context.endsWith(':boot'));
}

async function crawlSystemAdmin({ page, guard }) {
  await clickSidebarTab(page, guard, 'SYSTEM_ADMIN', '控制面板');
  await clickSidebarTab(page, guard, 'SYSTEM_ADMIN', '用户管理');
  await clickFirstTableRowAndTabs(page, guard, 'SYSTEM_ADMIN:用户管理:detail', [], { requireRow: true });
  await clickSidebarTab(page, guard, 'SYSTEM_ADMIN', '转诊管理');
  await clickFirstTableRowAndTabs(
    page,
    guard,
    'SYSTEM_ADMIN:转诊管理:detail',
    ['转诊概览', '转诊进度', '量表数据', '诊疗反馈'],
    { requireRow: true }
  );
  await clickSidebarTab(page, guard, 'SYSTEM_ADMIN', '测评量表');
  await clickFirstTableRowAndTabs(page, guard, 'SYSTEM_ADMIN:测评量表:detail', ['概览', '量表题目']);
  await clickSegmentedTab(page, guard, 'SYSTEM_ADMIN:测评量表:指派历史', '指派历史');
  await clickSidebarTab(page, guard, 'SYSTEM_ADMIN', '学生管理');
  await clickFirstTableRowAndTabs(
    page,
    guard,
    'SYSTEM_ADMIN:学生管理:detail',
    ['临床概览', '量表数据', '档案记录'],
    { requireRow: true }
  );
  await clickSidebarTab(page, guard, 'SYSTEM_ADMIN', '基础数据');
  const categoryKeys = await page.evaluate(() =>
    [...document.querySelectorAll('md-filter-chip[data-category-key]')].map((el) =>
      el.getAttribute('data-category-key')
    )
  );
  for (const key of categoryKeys) {
    if (!key) continue;
    guard.setContext(`SYSTEM_ADMIN:基础数据:chip:${key}`);
    await page.evaluate((k) => document.querySelector(`md-filter-chip[data-category-key="${k}"]`)?.click(), key);
    await guard.waitForApiIdle();
  }
  await clickSidebarTab(page, guard, 'SYSTEM_ADMIN', '通知中心');
  await openAndCloseCompose(page, guard, 'SYSTEM_ADMIN', '新建转诊');
  await openProfileView(page, guard, 'SYSTEM_ADMIN');
}

async function crawlHeadCounsellor({ page, guard }) {
  await clickSidebarTab(page, guard, 'HEAD_COUNSELLOR', '控制面板');
  await clickSidebarTab(page, guard, 'HEAD_COUNSELLOR', '通知中心');
  await clickSidebarTab(page, guard, 'HEAD_COUNSELLOR', '学生管理');
  await clickFirstTableRowAndTabs(
    page,
    guard,
    'HEAD_COUNSELLOR:学生管理:detail',
    ['临床概览', '量表数据', '档案记录'],
    { requireRow: true }
  );
  await clickSidebarTab(page, guard, 'HEAD_COUNSELLOR', '人员管理');
  const hcLogs = filterPostBootLogs(guard);
  assert.ok(
    hcLogs.some((l) => l.method === 'GET' && l.pathname.endsWith('/api/teachers') && l.status === 200),
    'HEAD_COUNSELLOR 人员管理 did not receive GET /api/teachers 200'
  );
  await clickFirstTableRowAndTabs(
    page,
    guard,
    'HEAD_COUNSELLOR:人员管理:detail',
    ['基本资料', '负责学生'],
    { requireRow: true }
  );
  await clickSidebarTab(page, guard, 'HEAD_COUNSELLOR', '测评量表');
  await clickSegmentedTab(page, guard, 'HEAD_COUNSELLOR:测评量表:指派历史', '指派历史');
  await clickSidebarTab(page, guard, 'HEAD_COUNSELLOR', '转诊管理');
  await clickFirstTableRowAndTabs(
    page,
    guard,
    'HEAD_COUNSELLOR:转诊管理:detail',
    ['转诊概览', '转诊进度', '量表数据', '诊疗反馈'],
    { requireRow: true }
  );
  await openAndCloseCompose(page, guard, 'HEAD_COUNSELLOR', '发起转诊');
  await openProfileView(page, guard, 'HEAD_COUNSELLOR');
}

async function crawlTrialAdmin({ page, guard }) {
  await clickSidebarTab(page, guard, 'TRIAL_ADMIN', '控制面板');
  await clickSidebarTab(page, guard, 'TRIAL_ADMIN', '通知中心');
  await clickSidebarTab(page, guard, 'TRIAL_ADMIN', '人员管理');
  const taLogs = filterPostBootLogs(guard);
  assert.ok(
    taLogs.some((l) => l.method === 'GET' && l.pathname.endsWith('/api/doctors') && l.status === 200),
    'TRIAL_ADMIN 人员管理 did not receive GET /api/doctors 200'
  );
  assert.equal(
    taLogs.some((l) => l.pathname.endsWith('/api/teachers') || l.pathname.includes('/api/teachers/')),
    false,
    'TRIAL_ADMIN unexpectedly called /api/teachers'
  );
  await clickFirstTableRowAndTabs(page, guard, 'TRIAL_ADMIN:人员管理:detail', [], { requireRow: true });
  await clickSidebarTab(page, guard, 'TRIAL_ADMIN', '转诊管理');
  await clickFirstTableRowAndTabs(
    page,
    guard,
    'TRIAL_ADMIN:转诊管理:detail',
    ['转诊概览', '转诊进度', '量表数据', '诊疗反馈'],
    { requireRow: true }
  );
  await openProfileView(page, guard, 'TRIAL_ADMIN');
}

async function crawlDoctor({ page, guard }) {
  await clickSidebarTab(page, guard, 'DOCTOR', '控制面板');
  await clickSidebarTab(page, guard, 'DOCTOR', '通知中心');
  await clickSidebarTab(page, guard, 'DOCTOR', '转诊管理');
  await clickFirstTableRowAndTabs(page, guard, 'DOCTOR:转诊管理:detail', [
    '转诊概览',
    '转诊进度',
    '量表数据',
    '诊疗反馈',
  ]);
  await openProfileView(page, guard, 'DOCTOR');
}

async function crawlTeacher({ page, guard }) {
  await clickSidebarTab(page, guard, 'TEACHER', '控制面板');
  await clickSidebarTab(page, guard, 'TEACHER', '通知中心');
  await clickSidebarTab(page, guard, 'TEACHER', '学生管理');
  await clickFirstTableRowAndTabs(page, guard, 'TEACHER:学生管理:detail', [
    '临床概览',
    '量表数据',
    '档案记录',
  ]);
  await clickSidebarTab(page, guard, 'TEACHER', '测评量表');
  await clickSegmentedTab(page, guard, 'TEACHER:测评量表:指派历史', '指派历史');
  await clickSidebarTab(page, guard, 'TEACHER', '转诊管理');
  await clickFirstTableRowAndTabs(page, guard, 'TEACHER:转诊管理:detail', [
    '转诊概览',
    '转诊进度',
    '量表数据',
    '诊疗反馈',
  ]);
  await openAndCloseCompose(page, guard, 'TEACHER', '发起转诊');
  await openProfileView(page, guard, 'TEACHER');
}

async function crawlStudent({ page, guard }) {
  await clickSidebarTab(page, guard, 'STUDENT', '控制面板');
  await clickSidebarTab(page, guard, 'STUDENT', '通知中心');
  await clickSidebarTab(page, guard, 'STUDENT', '自我测评');
  await clickSidebarTab(page, guard, 'STUDENT', '我的记录');
  await clickFirstTableRowAndTabs(page, guard, 'STUDENT:我的记录:detail', ['转诊概览', '转诊进度']);
  await openProfileView(page, guard, 'STUDENT');
}

async function crawlMobileStudent({ page, guard }) {
  await clickMobileNavTab(page, guard, 'MOBILE_STUDENT', '问卷测评');
  await clickMobileNavTab(page, guard, 'MOBILE_STUDENT', '就医转诊');
  guard.setContext('MOBILE_STUDENT:就医转诊:detail');
  const cardSelector = 'div.cursor-pointer.rounded-2xl';
  await page.waitForSelector(cardSelector, { timeout: 3000 }).catch(() => null);
  const openedCard = await page.evaluate((sel) => {
    const card = document.querySelector(sel);
    if (!card) return false;
    card.click();
    return true;
  }, cardSelector);

  if (openedCard) {
    await guard.waitForApiIdle();
    await clickDetailTabs(page, guard, 'MOBILE_STUDENT:就医转诊', ['转诊概览', '转诊进度', '诊疗反馈']);
    const backBtn = await page.$('button[aria-label="返回"]');
    if (backBtn) {
      guard.setContext('MOBILE_STUDENT:就医转诊:back');
      await backBtn.click();
      await pause(300);
      await guard.waitForApiIdle();
    }
  }
  await openAndCloseMobileProfile(page, guard, 'MOBILE_STUDENT');
}

async function crawlMobileStaff(role) {
  return async ({ page, guard }) => {
    await clickMobileNavTab(page, guard, role, '问卷测评');
    await clickMobileNavTab(page, guard, role, '发放问卷');
    await clickMobileNavTab(page, guard, role, '转诊进度');
    await openAndCloseMobileProfile(page, guard, role);
  };
}

const DESKTOP_ROLES = [
  { role: 'SYSTEM_ADMIN', identifier: 'SYS-ADMIN', password: '123456', runner: crawlSystemAdmin },
  { role: 'HEAD_COUNSELLOR', identifier: 'HC-00001', password: '123456', runner: crawlHeadCounsellor },
  { role: 'TRIAL_ADMIN', identifier: 'TA-00001', password: '123456', runner: crawlTrialAdmin },
  { role: 'DOCTOR', identifier: 'DOC-00001', password: '123456', runner: crawlDoctor },
  { role: 'TEACHER', identifier: 'EMP-00001', password: '123456', runner: crawlTeacher },
  { role: 'STUDENT', identifier: 'S2023001', password: '123457', runner: crawlStudent },
];

const MOBILE_ROLES = [
  { role: 'MOBILE_STUDENT', identifier: 'S2023001', password: '123457', runner: crawlMobileStudent },
  { role: 'MOBILE_TEACHER', identifier: 'EMP-00001', password: '123456', runner: null },
  { role: 'MOBILE_HC', identifier: 'HC-00001', password: '123456', runner: null },
];

async function runRoleSession({ browser, allowedOrigins, viewport, role, loginAndSetup, runner, artifactsDir }) {
  let context = null;
  let page = null;
  let guard = null;
  let scriptError = null;
  try {
    context = await browser.createBrowserContext();
    page = await context.newPage();
    await page.setViewport(viewport);
    await page.setBypassServiceWorker(true);
    await installOriginGuard(page, allowedOrigins);
    guard = createApiGuard(page);

    await loginAndSetup({ context, page, guard });
    await runner({ context, page, guard });
  } catch (err) {
    scriptError = err;
  } finally {
    const hasFailure = Boolean(scriptError || (guard && guard.getFailures().length > 0));
    if (hasFailure && page) {
      await page.screenshot({ path: resolve(artifactsDir, `fail-${role}.png`), fullPage: true }).catch(() => {});
    }
    if (context) await context.close().catch(() => {});
  }

  const guardFailures = guard ? guard.getFailures() : [];
  const logs = guard ? guard.getLogs() : [];
  const roleFailures = guardFailures.map((f) => ({ ...f, role }));
  if (scriptError) {
    roleFailures.push({
      type: 'SCRIPT_ERROR',
      role,
      context: role,
      message: scriptError.message || String(scriptError),
    });
  }
  return { role, logs, failures: roleFailures };
}

function writeAndPrintReport(roleOutcomes) {
  const allLogs = roleOutcomes.flatMap((r) => r.logs);
  const allFailures = roleOutcomes.flatMap((r) => r.failures);
  const uniqueEndpoints = [...new Set(allLogs.map((l) => `${l.method} ${l.pathname}`))].sort();

  const report = {
    generatedAt: new Date().toISOString(),
    totalRequests: allLogs.length,
    uniqueEndpointCount: uniqueEndpoints.length,
    uniqueEndpoints,
    totalFailures: allFailures.length,
    roles: roleOutcomes.map((r) => ({
      role: r.role,
      requestCount: r.logs.length,
      failureCount: r.failures.length,
      failures: r.failures,
    })),
    failures: allFailures,
  };

  fs.writeFileSync(resolve(__dirname, 'role-crawl-report.json'), JSON.stringify(report, null, 2));
  console.log(`\nRole-crawl summary: ${report.totalRequests} API requests across ${report.uniqueEndpointCount} unique endpoints.`);
  console.table(report.roles.map((r) => ({ role: r.role, requests: r.requestCount, failures: r.failureCount })));

  if (allFailures.length > 0) {
    console.error(`\nRole-crawl FAILED with ${allFailures.length} failure(s):`);
    for (const f of allFailures) console.error(JSON.stringify(f));
    process.exitCode = 1;
  }
}

async function main() {
  const desktop = validateLoopbackEnv('E2E_DESKTOP_URL', { ensureTrailingSlash: true });
  const mobile = validateLoopbackEnv('E2E_MOBILE_URL', { ensureTrailingSlash: true });
  const backend = validateLoopbackEnv('E2E_BACKEND_URL');

  const allowedOrigins = new Set([desktop.origin, mobile.origin, backend.origin]);
  const artifactsDir = resolve(__dirname, 'artifacts');
  fs.mkdirSync(artifactsDir, { recursive: true });

  const browser = await launchBrowser();
  const roleOutcomes = [];
  try {
    for (const spec of DESKTOP_ROLES) {
      roleOutcomes.push(await runRoleSession({
        browser, allowedOrigins, viewport: { width: 1440, height: 1000 }, role: spec.role,
        loginAndSetup: ({ page, guard }) => openDesktopRole({ page, guard, desktopUrl: desktop.raw, ...spec }),
        runner: spec.runner, artifactsDir,
      }));
    }
    for (const spec of MOBILE_ROLES) {
      const runner = spec.runner || (await crawlMobileStaff(spec.role));
      roleOutcomes.push(await runRoleSession({
        browser, allowedOrigins, viewport: { width: 390, height: 844 }, role: spec.role,
        loginAndSetup: ({ page, guard }) => openMobileRole({ page, guard, mobileUrl: mobile.raw, ...spec }),
        runner, artifactsDir,
      }));
    }
  } finally {
    await browser.close();
  }
  writeAndPrintReport(roleOutcomes);
}

main().catch((err) => {
  console.error('Role-crawl crashed:', err?.stack || err?.message || err);
  process.exitCode = 1;
});
