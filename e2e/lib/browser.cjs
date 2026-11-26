const fs = require('node:fs');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');

const puppeteer = createRequire(resolve(__dirname, '../../frontend/package.json'))('puppeteer');

const PLATFORM_CHROME_PATHS = {
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  linux: [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ],
};

/**
 * Resolves the Chrome/Chromium executable path from CHROME_PATH or known OS paths.
 * Returns undefined when none exist so Puppeteer falls back to its bundled browser.
 */
function resolveChromeExecutablePath() {
  const envPath = process.env.CHROME_PATH;
  if (typeof envPath === 'string' && envPath.trim().length > 0) {
    return envPath.trim();
  }

  const candidates = PLATFORM_CHROME_PATHS[process.platform] || [];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * Launches headless Chromium/Chrome with consistent E2E flags across macOS and Linux/CI.
 */
async function launchBrowser(extraArgs = []) {
  const args = ['--disable-background-networking', ...extraArgs];
  if (process.platform === 'linux' || process.env.CI === 'true') {
    args.push('--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage');
  }
  return puppeteer.launch({
    executablePath: resolveChromeExecutablePath(),
    headless: true,
    args,
  });
}

const API_PATH_RE = /^(?:\/medical-system)?\/api(?:\/|$)/;

/**
 * Returns the URL pathname when urlStr targets a protected or public backend /api/ path; otherwise null.
 */
function parseApiUrl(urlStr) {
  try {
    const parsed = new URL(urlStr);
    if (API_PATH_RE.test(parsed.pathname)) {
      return parsed.pathname;
    }
  } catch {
    // Ignore non-standard/relative/invalid URLs
  }
  return null;
}

function handleRequest(state, req) {
  const url = typeof req.url === 'function' ? req.url() : '';
  if (parseApiUrl(url)) {
    state.inFlight.add(req);
    state.lastActivityAt = Date.now();
  }
}

function recordHttpFailure(state, res, req, url, capturedContext) {
  const method = req && typeof req.method === 'function' ? req.method() : 'GET';
  const failureEntry = {
    type: 'HTTP_ERROR',
    context: capturedContext,
    method,
    url,
    status: res.status(),
    body: '',
  };
  state.failures.push(failureEntry);
  const readPromise = (async () => {
    const rawBody = typeof res.text === 'function' ? await res.text().catch(() => '') : '';
    failureEntry.body = String(rawBody || '').slice(0, 300);
  })();
  state.pendingBodyReads.add(readPromise);
  readPromise.finally(() => {
    state.pendingBodyReads.delete(readPromise);
    state.lastActivityAt = Date.now();
  });
}

function handleResponse(state, res) {
  const req = typeof res.request === 'function' ? res.request() : null;
  if (req) state.inFlight.delete(req);

  const url = typeof res.url === 'function'
    ? res.url()
    : (req && typeof req.url === 'function' ? req.url() : '');
  const pathname = parseApiUrl(url);
  if (!pathname) return;

  state.lastActivityAt = Date.now();
  const status = res.status();
  const method = req && typeof req.method === 'function' ? req.method() : 'GET';
  const capturedContext = state.context;

  state.logs.push({ context: capturedContext, method, pathname, status });
  if (status >= 400) {
    recordHttpFailure(state, res, req, url, capturedContext);
  }
}

function handleRequestFailed(state, req) {
  state.inFlight.delete(req);
  const url = typeof req.url === 'function' ? req.url() : '';
  if (!parseApiUrl(url)) return;

  state.lastActivityAt = Date.now();
  const errorText = typeof req.failure === 'function' ? req.failure()?.errorText : undefined;
  if (errorText === 'net::ERR_ABORTED') return;

  state.failures.push({
    type: 'REQUEST_FAILED',
    context: state.context,
    method: typeof req.method === 'function' ? req.method() : 'GET',
    url,
    reason: errorText || 'unknown',
  });
}

async function waitForApiIdle(state, timeoutMs = 15000, settleMs = 350) {
  const deadline = Date.now() + timeoutMs;
  let idleStart = Date.now();

  while (Date.now() < deadline) {
    if (state.pendingBodyReads.size > 0) {
      await Promise.race([
        Promise.allSettled([...state.pendingBodyReads]),
        new Promise((r) => setTimeout(r, Math.min(50, Math.max(0, deadline - Date.now())))),
      ]);
      idleStart = Date.now();
      continue;
    }
    if (state.inFlight.size > 0) {
      idleStart = Date.now();
      await new Promise((r) => setTimeout(r, Math.min(50, Math.max(0, deadline - Date.now()))));
      continue;
    }
    if (state.lastActivityAt > idleStart) idleStart = state.lastActivityAt;
    const quietFor = Date.now() - idleStart;
    if (quietFor >= settleMs) return;

    const step = Math.min(50, settleMs - quietFor, Math.max(0, deadline - Date.now()));
    if (step <= 0) break;
    await new Promise((r) => setTimeout(r, step));
  }

  if (state.pendingBodyReads.size > 0) {
    await Promise.race([
      Promise.allSettled([...state.pendingBodyReads]),
      new Promise((r) => setTimeout(r, 100)),
    ]);
  }
}

/**
 * Attaches strict /api/ request, HTTP >= 400 response, request failure, and pageerror guards.
 * Works with Puppeteer Page instances as well as EventEmitter-like test doubles.
 */
function createApiGuard(page) {
  const state = {
    context: 'init',
    lastActivityAt: Date.now(),
    inFlight: new Set(),
    pendingBodyReads: new Set(),
    logs: [],
    failures: [],
  };

  page.on('request', (req) => handleRequest(state, req));
  page.on('response', (res) => handleResponse(state, res));
  page.on('requestfailed', (req) => handleRequestFailed(state, req));
  page.on('pageerror', (err) => {
    state.failures.push({
      type: 'PAGE_ERROR',
      context: state.context,
      message: err?.message || String(err),
    });
  });

  return {
    setContext(label) {
      state.context = label || 'init';
    },
    waitForApiIdle(timeoutMs = 15000, settleMs = 350) {
      return waitForApiIdle(state, timeoutMs, settleMs);
    },
    getLogs() {
      return [...state.logs];
    },
    getFailures() {
      return [...state.failures];
    },
  };
}

module.exports = {
  resolveChromeExecutablePath,
  launchBrowser,
  parseApiUrl,
  createApiGuard,
};
