const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { parseApiUrl, createApiGuard } = require('./browser.cjs');

describe('parseApiUrl', () => {
  it('accepts direct and /medical-system prefixed API URLs', () => {
    assert.equal(parseApiUrl('http://127.0.0.1:13000/api/doctors'), '/api/doctors');
    assert.equal(parseApiUrl('http://127.0.0.1:13000/medical-system/api/teachers?status=ACTIVE'), '/medical-system/api/teachers');
    assert.equal(parseApiUrl('http://127.0.0.1:13000/api'), '/api');
  });

  it('rejects Vite source modules, non-API paths, and malformed URLs', () => {
    assert.equal(parseApiUrl('http://127.0.0.1:13000/src/api/teachers.ts'), null);
    assert.equal(parseApiUrl('http://127.0.0.1:13000/medical-system/src/api/doctors.ts'), null);
    assert.equal(parseApiUrl('http://127.0.0.1:13000/api-docs-custom'), null);
    assert.equal(parseApiUrl('not-a-valid-url'), null);
  });
});

describe('createApiGuard', () => {
  it('logs successful 200 API responses with current context and no failures', () => {
    const page = new EventEmitter();
    const guard = createApiGuard(page);
    guard.setContext('TRIAL_ADMIN:tab:人员管理');

    const req = { url: () => 'http://127.0.0.1:13000/medical-system/api/doctors', method: () => 'GET' };
    page.emit('request', req);
    page.emit('response', { request: () => req, url: req.url, status: () => 200 });

    assert.deepEqual(guard.getFailures(), []);
    assert.deepEqual(guard.getLogs(), [
      { context: 'TRIAL_ADMIN:tab:人员管理', method: 'GET', pathname: '/medical-system/api/doctors', status: 200 },
    ]);
  });

  it('records HTTP >= 400 errors and truncates body to 300 chars before idle settles', async () => {
    const page = new EventEmitter();
    const guard = createApiGuard(page);
    guard.setContext('TRIAL_ADMIN:staff');

    const req = { url: () => 'http://127.0.0.1:13000/medical-system/api/teachers', method: () => 'GET' };
    const longBody = 'x'.repeat(450);
    page.emit('request', req);
    page.emit('response', {
      request: () => req,
      url: req.url,
      status: () => 403,
      text: () => Promise.resolve(longBody),
    });

    await guard.waitForApiIdle(1000, 20);
    const failures = guard.getFailures();
    assert.equal(failures.length, 1);
    assert.equal(failures[0].type, 'HTTP_ERROR');
    assert.equal(failures[0].status, 403);
    assert.equal(failures[0].context, 'TRIAL_ADMIN:staff');
    assert.equal(failures[0].body.length, 300);
  });

  it('records real request failures while ignoring net::ERR_ABORTED, and captures pageerror', () => {
    const page = new EventEmitter();
    const guard = createApiGuard(page);
    guard.setContext('MOBILE_TEACHER:profile');

    const abortedReq = {
      url: () => 'http://127.0.0.1:13005/api/user/profile',
      method: () => 'GET',
      failure: () => ({ errorText: 'net::ERR_ABORTED' }),
    };
    const failedReq = {
      url: () => 'http://127.0.0.1:13005/api/user/profile',
      method: () => 'GET',
      failure: () => ({ errorText: 'net::ERR_CONNECTION_REFUSED' }),
    };
    const nonApiReq = {
      url: () => 'http://127.0.0.1:13005/src/pages/ProfilePage.tsx',
      method: () => 'GET',
      failure: () => ({ errorText: 'net::ERR_FAILED' }),
    };

    page.emit('requestfailed', abortedReq);
    page.emit('requestfailed', nonApiReq);
    page.emit('requestfailed', failedReq);
    page.emit('pageerror', new Error('Uncaught boom'));

    const failures = guard.getFailures();
    assert.equal(failures.length, 2);
    assert.deepEqual(failures[0], {
      type: 'REQUEST_FAILED',
      context: 'MOBILE_TEACHER:profile',
      method: 'GET',
      url: 'http://127.0.0.1:13005/api/user/profile',
      reason: 'net::ERR_CONNECTION_REFUSED',
    });
    assert.deepEqual(failures[1], {
      type: 'PAGE_ERROR',
      context: 'MOBILE_TEACHER:profile',
      message: 'Uncaught boom',
    });
  });

  it('waitForApiIdle waits until in-flight API request completes', async () => {
    const page = new EventEmitter();
    const guard = createApiGuard(page);
    const req = { url: () => 'http://127.0.0.1:13000/api/referrals', method: () => 'GET' };

    page.emit('request', req);
    let settled = false;
    const idlePromise = guard.waitForApiIdle(1000, 20).then(() => {
      settled = true;
    });

    await new Promise((r) => setTimeout(r, 40));
    assert.equal(settled, false);

    page.emit('response', { request: () => req, url: req.url, status: () => 200 });
    await idlePromise;
    assert.equal(settled, true);
  });
});
