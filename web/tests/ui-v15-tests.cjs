'use strict';
/* EasyChooser Web v1.5 browser/PWA regression suite.
 * Requires Go only for the separate server tests. This suite uses a tiny local
 * static test server and Playwright's request interception for mock DeepSeek
 * responses; no real API key or quota is used. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const DIST = path.resolve(__dirname, '../dist');
const TESTS = __dirname;
const FILL_FILE = path.join(DIST, 'fill-blank-example.xml');
const SCREENSHOTS = path.join(TESTS, 'screenshots');
fs.mkdirSync(SCREENSHOTS, { recursive: true });
const TEST_KEY = 'sk-browser-test-not-real-123456789';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon'
};

function serveFile(response, filename) {
  fs.readFile(filename, function (error, body) {
    if (error) { response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); response.end('Not found'); return; }
    response.writeHead(200, { 'Content-Type': MIME[path.extname(filename)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    response.end(body);
  });
}

function startStaticServer(basePath) {
  basePath = basePath || '/';
  return new Promise(function (resolve, reject) {
    const server = http.createServer(function (request, response) {
      if (request.method !== 'GET' && request.method !== 'HEAD') { response.writeHead(405); response.end(); return; }
      let pathname;
      try { pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); } catch (error) { response.writeHead(400); response.end(); return; }
      if (basePath !== '/') {
        if (pathname === basePath.slice(0, -1)) {
          const match = request.url.match(/^[^?]+/)[0];
          response.writeHead(308, { Location: basePath + request.url.slice(match.length) }); response.end(); return;
        }
        if (!pathname.startsWith(basePath)) { response.writeHead(404); response.end(); return; }
        pathname = pathname.slice(basePath.length);
      } else pathname = pathname.replace(/^\//, '');
      if (pathname === '' || pathname === '/') pathname = 'index.html';
      if (pathname === 'api/grade' || pathname === 'api/ai/test' || pathname === 'api/version' || pathname === 'healthz') {
        response.writeHead(404, { 'Content-Type': 'application/json' }); response.end('{"error":{"message":"UI test server does not implement AI API"}}'); return;
      }
      let filename;
      if (pathname.startsWith('tests/')) filename = path.join(TESTS, pathname.slice('tests/'.length));
      else if (pathname.startsWith('dist/')) filename = path.join(DIST, pathname.slice('dist/'.length));
      else filename = path.join(DIST, pathname);
      const resolved = path.resolve(filename);
      if (!resolved.startsWith(DIST + path.sep) && !resolved.startsWith(TESTS + path.sep)) { response.writeHead(404); response.end(); return; }
      serveFile(response, resolved);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', function () { resolve({ server, base: 'http://127.0.0.1:' + server.address().port + basePath, port: server.address().port }); });
  });
}

function findBrowser() {
  const candidates = [process.env.BROWSER_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'];
  return candidates.find(function (candidate) { return candidate && fs.existsSync(candidate); });
}

async function openPage(browser, viewport) {
  const context = await browser.newContext({ viewport: viewport || { width: 1280, height: 900 }, serviceWorkers: 'allow' });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.dialogs = [];
  page.on('dialog', async function (dialog) { page.dialogs.push(dialog.message()); await dialog.accept(); });
  page.on('pageerror', function (error) { page.__pageError = (page.__pageError || '') + error.message + '\n'; });
  return { context, page };
}

async function assertNoOverflow(page, label) {
  const metrics = await page.evaluate(function () { return { scroll: document.documentElement.scrollWidth, width: window.innerWidth }; });
  assert.ok(metrics.scroll <= metrics.width + 1, label + ' horizontal overflow: scrollWidth=' + metrics.scroll + ' viewport=' + metrics.width);
}

async function screenshot(page, name) { await page.screenshot({ path: path.join(SCREENSHOTS, name + '.png'), fullPage: true }); }

async function importFillBank(page) {
  await page.setInputFiles('#xml-input', FILL_FILE);
  await page.waitForFunction(function () { return /已导入 1 个题库/.test((document.getElementById('notice') || {}).textContent || ''); });
  const selected = await page.locator('#bank-picker option:checked').innerText();
  assert.ok(selected.indexOf('EasyChooser 填空题示例') >= 0, 'fill bank was not selected after import');
}

async function startFillQuiz(page, options) {
  options = options || {};
  await page.locator('#range-end').fill('4');
  if (options.immediate) await page.locator('#immediate-score').check();
  await page.getByRole('button', { name: /开始答题/ }).click();
  await page.waitForSelector('.fill-input');
}

async function fillFirstQuestion(page, values) {
  const inputs = page.locator('.fill-input');
  assert.strictEqual(await inputs.count(), 3, 'first fill question must have three inputs');
  for (let i = 0; i < values.length; i++) await inputs.nth(i).fill(values[i]);
}

async function readIDB(page) {
  return page.evaluate(async function () {
    const db = await new Promise(function (resolve, reject) { const r = indexedDB.open('chooser-classroom-web-v1'); r.onsuccess = function () { resolve(r.result); }; r.onerror = function () { reject(r.error); }; });
    const tx = db.transaction(['banks', 'meta'], 'readonly');
    const meta = await new Promise(function (resolve, reject) { const r = tx.objectStore('meta').get('current'); r.onsuccess = function () { resolve(r.result); }; r.onerror = function () { reject(r.error); }; });
    const banks = await new Promise(function (resolve, reject) { const r = tx.objectStore('banks').getAll(); r.onsuccess = function () { resolve(r.result); }; r.onerror = function () { reject(r.error); }; });
    db.close();
    return { meta: meta, banks: banks };
  });
}

async function configureAI(page, key, mode) {
  await page.getByRole('button', { name: 'AI 阅卷设置' }).click();
  await page.waitForSelector('#ai-enabled');
  if (!(await page.locator('#ai-enabled').isChecked())) {
    await page.locator('#ai-enabled').check();
    await page.waitForTimeout(150);
  }
  if (key) {
    await page.locator('#ai-key-input').fill(key);
    await page.getByRole('button', { name: '保存到本页' }).click();
    await page.waitForFunction(function () { return /Key 已保存/.test((document.getElementById('ai-test-message') || {}).textContent || ''); });
  }
  if (mode) { await page.locator('#ai-mode').selectOption(mode); await page.waitForTimeout(100); }
}

async function assertNoSecretInStorage(page, key) {
  const dump = await page.evaluate(async function () {
    const local = JSON.stringify(localStorage), session = JSON.stringify(sessionStorage);
    const db = await new Promise(function (resolve, reject) { const r = indexedDB.open('chooser-classroom-web-v1'); r.onsuccess = function () { resolve(r.result); }; r.onerror = function () { reject(r.error); }; });
    const tx = db.transaction(['banks', 'meta'], 'readonly');
    const meta = await new Promise(function (resolve, reject) { const r = tx.objectStore('meta').getAll(); r.onsuccess = function () { resolve(r.result); }; r.onerror = function () { reject(r.error); }; });
    const banks = await new Promise(function (resolve, reject) { const r = tx.objectStore('banks').getAll(); r.onsuccess = function () { resolve(r.result); }; r.onerror = function () { reject(r.error); }; });
    db.close();
    return { local: local, session: session, indexed: JSON.stringify(meta) + JSON.stringify(banks) };
  });
  assert.ok(JSON.stringify(dump).indexOf(key) < 0, 'API key leaked into browser storage');
}

async function run() {
  const browser = await chromium.launch({ executablePath: findBrowser(), headless: true, args: ['--no-sandbox'] });
  const rootServer = await startStaticServer('/');
  const results = [], failures = [];
  let context;
  async function test(name, body) {
    try {
      await body();
      results.push('PASS ' + name);
      console.log('PASS ' + name);
    } catch (error) {
      failures.push(name + ': ' + (error && error.stack || error));
      console.log('FAIL ' + name + ': ' + (error && error.message || error));
    } finally {
      if (context) { await context.close().catch(function () {}); context = null; }
    }
  }

  try {
    await test('桌面与 320/360 移动端首页、填空题、AI 设置、帮助页布局及 PWA Manifest', async function () {
      const opened = await openPage(browser, { width: 1280, height: 900 }); context = opened.context; const page = opened.page;
      await page.goto(rootServer.base, { waitUntil: 'networkidle' });
      assert.ok((await page.title()).indexOf('EasyChooser') >= 0, 'title');
      const manifest = await page.evaluate(async function () { return (await fetch(document.querySelector('link[rel=manifest]').href)).json(); });
      assert.strictEqual(manifest.name, 'EasyChooser by zlight106'); assert.strictEqual(manifest.display, 'standalone'); assert.strictEqual(manifest.start_url, './'); assert.ok(manifest.icons.length >= 2);
      await page.evaluate(function () { return navigator.serviceWorker.ready.then(function () { return true; }); });
      await assertNoOverflow(page, 'desktop home');
      await importFillBank(page);
      await startFillQuiz(page, { immediate: false });
      for (const width of [360, 320]) {
        await page.setViewportSize({ width: width, height: 844 });
        await page.waitForTimeout(150);
        await assertNoOverflow(page, width + ' fill quiz');
        const style = await page.locator('.fill-input').first().evaluate(function (el) { const s = getComputedStyle(el); return { fontSize: parseFloat(s.fontSize), minHeight: parseFloat(s.minHeight) }; });
        assert.ok(style.fontSize >= 16, width + ' fill input font-size below 16px: ' + style.fontSize);
        assert.ok(style.minHeight >= 44, width + ' fill input touch height below 44px');
        await screenshot(page, 'v15-' + width + '-fill');
      }
      await page.getByRole('button', { name: '保存并返回' }).click();
      await page.waitForSelector('#bank-picker');
      await assertNoOverflow(page, '320 home');
      await page.getByRole('button', { name: 'AI 阅卷设置' }).click();
      await page.waitForSelector('#ai-enabled');
      await assertNoOverflow(page, '320 AI settings'); await screenshot(page, 'v15-320-ai-settings');
      const aiText = await page.locator('main').innerText();
      assert.ok(aiText.indexOf('保存到本页') >= 0 && aiText.indexOf('测试能不能连上') >= 0, 'simplified AI action labels missing');
      assert.ok(aiText.indexOf('IndexedDB') < 0 && aiText.indexOf('JSON Output') < 0 && aiText.indexOf('semantic') < 0 && /token/i.test(aiText) === false, 'AI settings still exposes technical jargon to beginners');
      await page.goto(rootServer.base + 'help.html', { waitUntil: 'networkidle' });
      assert.ok((await page.title()).indexOf('使用说明与 XML 规范') >= 0, 'help title');
      await assertNoOverflow(page, '320 help'); await screenshot(page, 'v15-320-help');
      assert.ok(await page.locator('a[href^="fill-blank-example.xml"]').count() > 0, 'fill example links missing');
      assert.ok(await page.locator('a[href^="ai-prompt.txt"]').count() > 0, 'AI prompt link missing');
      assert.ok(await page.locator('#site-footer').isHidden(), 'empty ICP footer must be hidden');
      assert.strictEqual(page.__pageError || '', '', 'page errors: ' + page.__pageError);
    });

    await test('离线待批阅、API 连通性测试、失败重试、批量 AI 写回、Key 隐私和备份', async function () {
      const opened = await openPage(browser, { width: 390, height: 844 }); context = opened.context; const page = opened.page;
      let testCalls = 0, gradeCalls = 0, captured = null, capturedSecond = null, capturedURL = '';
      await page.route('**/api/ai/test', async function (route) {
        testCalls++;
        if (testCalls === 1) await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'invalid_api_key', message: 'DeepSeek API Key 无效，请检查设置。' } }) });
        else await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, model: 'deepseek-flash' }) });
      });
      await page.route('**/api/grade', async function (route) {
        gradeCalls++; capturedURL = route.request().url(); const body = route.request().postDataJSON();
        if (gradeCalls === 1) { await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: { code: 'ai_unavailable', message: 'DeepSeek 服务暂时不可用，本次作答仍保留为待批阅。' } }) }); return; }
        capturedSecond = body; const item = body.items[0];
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ model: body.model, results: [{ attemptId: item.attemptId, questionId: item.questionId, blankId: item.blankId, status: 'correct', score: item.maxScore, maxScore: item.maxScore, reason: '在 DHCP 语境下与中文全称语义一致。' }] }) });
      });
      await page.goto(rootServer.base, { waitUntil: 'networkidle' });
      await importFillBank(page);
      await configureAI(page, TEST_KEY, 'auto');
      await page.getByRole('button', { name: '测试能不能连上' }).click();
      await page.waitForFunction(function () { return /API Key 无效/.test((document.getElementById('ai-test-message') || {}).textContent || ''); });
      await page.waitForFunction(function () { return !document.getElementById('ai-test-button').disabled; });
      await page.getByRole('button', { name: '测试能不能连上' }).click();
      await page.waitForFunction(function () { return /连接成功/.test((document.getElementById('ai-test-message') || {}).textContent || ''); });
      assert.strictEqual(testCalls, 2, 'connectivity test did not retry');
      assert.strictEqual(await page.locator('#ai-key-input').inputValue(), '', 'key was echoed into the DOM');
      await assertNoSecretInStorage(page, TEST_KEY);
      await page.getByRole('button', { name: '返回首页' }).click();
      await page.waitForSelector('#bank-picker');
      await startFillQuiz(page, { immediate: true });
      await page.setViewportSize({ width: 320, height: 844 });
      await context.setOffline(true);
      await fillFirstQuestion(page, ['192.168.1.0', '10', '它会自动分配 IP 地址。']);
      await page.getByRole('button', { name: /提交答案/ }).click();
      await page.waitForTimeout(300);
      let bodyText = await page.locator('main').innerText();
      assert.ok(bodyText.indexOf('待批阅') >= 0 && bodyText.indexOf('已判 2 / 3 分') >= 0, 'offline submission did not enter pending state');
      assert.strictEqual(gradeCalls, 0, 'AI request sent while offline');
      await page.getByRole('button', { name: '保存并返回' }).click();
      await page.waitForSelector('#bank-picker');
      await page.getByRole('button', { name: /待批阅/ }).click();
      await page.waitForSelector('.pending-card');
      assert.ok(await page.getByRole('button', { name: /批量 AI 阅卷/ }).isDisabled(), 'offline batch button should be disabled');
      await assertNoOverflow(page, '320 pending view'); await screenshot(page, 'v15-320-pending');
      await context.setOffline(false);
      await page.waitForTimeout(200);
      await page.getByRole('button', { name: /批量 AI 阅卷/ }).click();
      await page.waitForFunction(function () { return /无法|暂时不可用|AI 阅卷/.test((document.getElementById('notice') || {}).textContent || ''); });
      await page.waitForFunction(function () { return /DeepSeek 服务暂时不可用/.test((document.getElementById('notice') || {}).textContent || ''); });
      assert.strictEqual(gradeCalls, 1, 'first batch call count');
      assert.ok(await page.getByRole('button', { name: '重试失败项' }).isVisible(), 'retry failed button missing');
      const pendingAfterFailure = await readIDB(page);
      assert.ok(JSON.stringify(pendingAfterFailure).indexOf(TEST_KEY) < 0, 'key entered pending/IDB after failure');
      await page.getByRole('button', { name: '重试失败项' }).click();
      await page.waitForFunction(function () { return /AI 阅卷完成/.test((document.getElementById('notice') || {}).textContent || ''); });
      assert.strictEqual(gradeCalls, 2, 'retry call count');
      assert.ok((await page.locator('main').innerText()).indexOf('当前没有待批阅') >= 0, 'pending not cleared after retry');
      captured = capturedSecond;
      assert.ok(captured && captured.apiKey === TEST_KEY, 'AI request did not carry the user API key');
      assert.strictEqual(captured.model, 'deepseek-flash'); assert.strictEqual(captured.items.length, 1); assert.strictEqual(captured.items[0].mode, 'semantic');
      assert.ok(captured.items[0].text.indexOf('DHCP') >= 0 && captured.items[0].answer === undefined, 'wrong payload');
      assert.ok(JSON.stringify(captured).indexOf('legacy-bank') < 0 && JSON.stringify(captured).indexOf('EasyChooser 填空题示例') < 0, 'bank name/history leaked to AI');
      assert.ok(capturedURL.indexOf('/api/grade') >= 0, 'wrong same-origin URL ' + capturedURL);
      assert.ok(JSON.stringify(await readIDB(page)).indexOf(TEST_KEY) < 0, 'key persisted into IndexedDB');
      await context.setOffline(false);
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.getByRole('button', { name: '返回首页' }).click();
      await page.waitForSelector('#bank-picker');
      const stateMeta = await readIDB(page);
      assert.strictEqual(stateMeta.meta.State.Wrongs.length, 0, 'AI correct result incorrectly added a wrong record');
      const stored = JSON.stringify(stateMeta);
      assert.ok(stored.indexOf(TEST_KEY) < 0, 'backup source state contains key');
      await page.getByRole('button', { name: '管理题库' }).click();
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '备份全部数据' }).click()]);
      const downloadPath = await download.path();
      const backupText = fs.readFileSync(downloadPath, 'utf8');
      const backup = JSON.parse(backupText);
      assert.ok(backupText.indexOf(TEST_KEY) < 0, 'backup leaked API key');
      assert.ok(Array.isArray(backup.History) && backup.AI && backup.AI.Enabled === true && backup.AI.Model === 'deepseek-flash', 'backup missing new state fields');
      assert.ok(backup.Banks.some(function (b) { return b.Questions.some(function (q) { return q.Type === 'fill_blank'; }); }), 'backup missing fill bank');
      await page.getByRole('button', { name: '返回首页' }).click();
      await configureAI(page, '', 'confirm');
      const modeState = await readIDB(page);
      assert.strictEqual(modeState.meta.State.AI.Mode, 'confirm', 'manual-review grading mode was not persisted');
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForSelector('#bank-picker');
      assert.strictEqual(await page.evaluate(function () { return window.ChooserAI.hasKey(); }), false, 'API key survived a page reload');
      await page.getByRole('button', { name: 'AI 阅卷设置' }).click();
      await page.waitForSelector('#ai-mode');
      assert.strictEqual(await page.locator('#ai-mode').inputValue(), 'confirm', 'grading mode did not survive reload');
      assert.ok((await page.locator('#ai-key-status').innerText()).indexOf('本页还没有填写 Key') >= 0, 'key status was not cleared after reload');
      await page.locator('#ai-key-input').fill(TEST_KEY);
      await page.getByRole('button', { name: '保存到本页' }).click();
      await page.waitForFunction(function () { return /Key 已保存/.test((document.getElementById('ai-test-message') || {}).textContent || ''); });
      await page.getByRole('button', { name: '清除 Key' }).click();
      await page.waitForFunction(function () { return /本页还没有填写 Key/.test((document.getElementById('ai-key-status') || {}).textContent || ''); });
      assert.strictEqual(await page.evaluate(function () { return window.ChooserAI.hasKey(); }), false, 'clear API key failed');
      await assertNoOverflow(page, '390 AI settings');
      assert.strictEqual(page.__pageError || '', '', 'page errors: ' + page.__pageError);
    });

    await test('本地部分正确、错题本、历史归档及 320 布局', async function () {
      const opened = await openPage(browser, { width: 360, height: 844 }); context = opened.context; const page = opened.page;
      await page.goto(rootServer.base, { waitUntil: 'networkidle' });
      await importFillBank(page);
      await startFillQuiz(page, { immediate: false });
      await fillFirstQuestion(page, ['192.168.1.1', '10', '动态主机配置协议']);
      await page.getByRole('button', { name: /提交并下一题/ }).click();
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: '保存并返回' }).click();
      await page.waitForSelector('#bank-picker');
      assert.ok((await page.locator('main').innerText()).indexOf('1 题 / 1 次') >= 0, 'wrong stats not updated after partial answer');
      let state = await readIDB(page);
      assert.strictEqual(state.meta.State.Wrongs.length, 1, 'wrong record count'); assert.strictEqual(state.meta.State.Wrongs[0].Count, 1, 'wrong count');
      await page.setViewportSize({ width: 320, height: 844 });
      await page.getByRole('button', { name: '查看错题本' }).click();
      await page.waitForSelector('.review');
      let bodyText = await page.locator('main').innerText();
      assert.ok(bodyText.indexOf('192.168.1.1') >= 0 && bodyText.indexOf('部分正确') >= 0 && bodyText.indexOf('答错 1 次') >= 0, 'fill wrong detail missing');
      await assertNoOverflow(page, '320 wrong book'); await screenshot(page, 'v15-320-wrong');
      await page.getByRole('button', { name: '返回首页' }).click();
      await page.getByRole('button', { name: '历史成绩' }).click();
      await page.waitForSelector('.history-card');
      bodyText = await page.locator('main').innerText();
      assert.ok(bodyText.indexOf('2 / 7 分') >= 0 && bodyText.indexOf('部分正确 1 题') >= 0, 'history summary wrong');
      await page.getByRole('button', { name: '返回首页' }).click();
      await page.waitForSelector('#bank-picker');
      await page.getByRole('button', { name: /开始答题/ }).click();
      await page.waitForSelector('.fill-input');
      await page.getByRole('button', { name: '保存并返回' }).click();
      await page.waitForSelector('#bank-picker');
      state = await readIDB(page);
      assert.strictEqual(state.meta.State.History.length, 1, 'previous session was not archived');
      assert.strictEqual(state.meta.State.Wrongs[0].Count, 1, 'archiving changed wrong count');
      await page.getByRole('button', { name: '历史成绩' }).click();
      await page.waitForSelector('.history-card');
      bodyText = await page.locator('main').innerText();
      assert.ok(bodyText.indexOf('已归档历史') >= 0 && bodyText.indexOf('2 / 7 分') >= 0, 'archived history card missing');
      await assertNoOverflow(page, '320 history'); await screenshot(page, 'v15-320-history');
      assert.strictEqual(page.__pageError || '', '', 'page errors: ' + page.__pageError);
    });

    await test('v1.4 IndexedDB 数据迁移：题库/题目 ID、错题与进度保留', async function () {
      const opened = await openPage(browser, { width: 1280, height: 900 }); context = opened.context; const page = opened.page;
      await page.goto(rootServer.base + 'tests/legacy-seed.html', { waitUntil: 'networkidle' });
      await page.evaluate(function () { return window.seedLegacyState(); });
      await page.goto(rootServer.base, { waitUntil: 'networkidle' });
      await page.waitForSelector('#bank-picker');
      let text = await page.locator('main').innerText();
      assert.ok(text.indexOf('v1.4 旧版迁移题库') >= 0 && text.indexOf('1 题 / 3 次') >= 0, 'legacy data not visible after migration');
      await page.waitForTimeout(300);
      let state = await readIDB(page);
      assert.ok(Array.isArray(state.meta.State.History) && state.meta.State.History.length === 0, 'new History default missing');
      assert.ok(state.meta.State.AI && state.meta.State.AI.Enabled === false && state.meta.State.AI.Mode === 'auto', 'new AI default missing');
      assert.strictEqual(state.banks.length, 1, 'default bank unexpectedly replaced legacy data');
      assert.strictEqual(state.banks[0].Id, 'legacy-bank', 'legacy bank ID changed');
      assert.strictEqual(state.banks[0].Questions[0].Id, 'legacy-question', 'legacy question ID changed');
      assert.strictEqual(state.banks[0].Questions[0].Type, 'multiple_choice', 'legacy type migration missing');
      assert.strictEqual(state.meta.State.Wrongs[0].Count, 3, 'legacy wrong count changed');
      assert.strictEqual(state.meta.State.Active.Attempts.length, 1, 'legacy active progress lost');
      await page.reload({ waitUntil: 'networkidle' });
      assert.ok((await page.locator('main').innerText()).indexOf('1 题 / 3 次') >= 0, 'legacy data lost after reload');
      state = await readIDB(page);
      assert.strictEqual(state.banks[0].Questions[0].Id, 'legacy-question', 'question ID changed after reload');
      assert.strictEqual(page.__pageError || '', '', 'page errors: ' + page.__pageError);
    });

    await test('子目录部署、Service Worker 版本清理、离线整页与子目录 AI 接口', async function () {
      const subServer = await startStaticServer('/chooser/');
      try {
        const opened = await openPage(browser, { width: 390, height: 844 }); context = opened.context; const page = opened.page;
        await page.goto(subServer.base + 'tests/legacy-seed.html', { waitUntil: 'networkidle' });
        await page.evaluate(function () { return window.seedOldCache(); });
        await page.goto(subServer.base, { waitUntil: 'networkidle' });
        await page.waitForSelector('#bank-picker');
        await page.evaluate(function () { return navigator.serviceWorker.ready.then(function () { return true; }); });
        await page.waitForFunction(async function () { const keys = await caches.keys(); return !keys.includes('chooser-shell-1.4.1') && !keys.includes('chooser-shell-1.5.0'); });
        if (!(await page.evaluate(function () { return !!navigator.serviceWorker.controller; }))) await page.reload({ waitUntil: 'networkidle' });
        const sw = await page.evaluate(function () { return { scope: navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL, manifests: Array.from(document.querySelectorAll('link[rel=manifest]')).map(function (x) { return x.href; }) }; });
        assert.ok(sw.scope && sw.scope.endsWith('/chooser/sw.js'), 'service worker scope/script wrong: ' + sw.scope); assert.ok(sw.manifests.some(function (x) { return x.indexOf('/chooser/manifest.webmanifest') >= 0; }), 'manifest URL wrong: ' + sw.manifests.join(','));
        const cache = await page.evaluate(async function () { const keys = await caches.keys(); const c = await caches.open('chooser-shell-1.5.1'); const reqs = await c.keys(); return { keys: keys, urls: reqs.map(function (r) { return r.url; }) }; });
        assert.ok(cache.keys.indexOf('chooser-shell-1.5.1') >= 0, 'new cache missing'); assert.ok(cache.keys.indexOf('chooser-shell-1.4.1') < 0 && cache.keys.indexOf('chooser-shell-1.5.0') < 0, 'old cache not deleted');
        assert.ok(cache.urls.some(function (x) { return x.endsWith('/chooser/ai.js?v=1.5.1'); }), 'ai.js not precached'); assert.ok(cache.urls.some(function (x) { return x.endsWith('/chooser/csv.js?v=1.5.1'); }), 'csv.js not precached'); assert.ok(cache.urls.some(function (x) { return x.endsWith('/chooser/example.csv?v=1.5.1'); }), 'CSV example not precached'); assert.ok(cache.urls.some(function (x) { return x.endsWith('/chooser/fill-blank-example.xml?v=1.5.1'); }), 'fill example not precached');
        assert.ok(cache.urls.every(function (x) { return x.indexOf('/api/') < 0; }), 'API cached during install');
        await context.setOffline(true);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#bank-picker');
        assert.ok((await page.locator('main').innerText()).indexOf('2025新版大信_选择题') >= 0, 'offline reload did not restore cached page/data');
        await page.getByRole('link', { name: '帮助', exact: true }).click();
        await page.waitForSelector('#guide');
        assert.ok((await page.title()).indexOf('使用说明与 XML 规范') >= 0, 'offline help navigation failed');
        await context.setOffline(false);
        let seenURL = '';
        await page.route('**/chooser/api/ai/test', async function (route) { seenURL = route.request().url(); const body = route.request().postDataJSON(); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, model: body.model }) }); });
        await page.goto(subServer.base, { waitUntil: 'networkidle' });
        await page.waitForSelector('#bank-picker');
        const aiTest = await page.evaluate(async function () { window.ChooserAI.setKey('sk-subdir-test-not-real-123456'); return window.ChooserAI.test('deepseek-flash'); });
        assert.strictEqual(aiTest.ok, true, 'subdirectory AI test failed'); assert.ok(seenURL.endsWith('/chooser/api/ai/test'), 'AI endpoint not under base path: ' + seenURL);
        let gradeURL = '';
        await page.route('**/chooser/api/grade', async function (route) {
          gradeURL = route.request().url(); const body = route.request().postDataJSON();
          const item = body.items[0]; await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ model: body.model, results: [{ attemptId: item.attemptId, questionId: item.questionId, blankId: item.blankId, status: 'review', score: 0, maxScore: item.maxScore, reason: '待复核测试' }] }) });
        });
        const gradeResult = await page.evaluate(async function () {
          return window.ChooserAI.grade('deepseek-flash', [{ attemptId: 'attempt-sub-1', sessionId: 's', bankId: 'b', bankName: 'secret-bank-name', questionId: 'question-1', questionNumber: 1, questionText: '题干', blankId: 'blank-1', blankNumber: 1, answers: ['答案'], synonyms: [], requirement: '要求', response: '作答', mode: 'semantic', maxScore: 1 }]);
        });
        assert.ok(gradeURL.endsWith('/chooser/api/grade'), 'grade endpoint not under base path: ' + gradeURL); assert.strictEqual(gradeResult[0].Status, 'review', 'subdirectory grade mapping failed');
        const after = await page.evaluate(async function () { const c = await caches.open('chooser-shell-1.5.1'); return (await c.keys()).map(function (x) { return x.url; }); });
        assert.ok(after.every(function (x) { return x.indexOf('/api/') < 0; }), 'AI API was cached');
        assert.strictEqual(page.__pageError || '', '', 'page errors: ' + page.__pageError);
      } finally { await new Promise(function (resolve) { subServer.server.close(resolve); }); }
    });

    await test('CSV 示例导入、答题与 CSV 帮助入口', async function () {
      const opened = await openPage(browser, { width: 1280, height: 900 }); context = opened.context; const page = opened.page;
      await page.goto(rootServer.base, { waitUntil: 'networkidle' });
      await page.waitForSelector('#bank-picker');
      assert.ok((await page.locator('#xml-input').getAttribute('accept')).indexOf('.csv') >= 0, 'file picker does not accept CSV');
      assert.strictEqual(await page.evaluate(function () { return typeof window.ChooserCsv.parse; }), 'function', 'CSV module not loaded');
      await page.setInputFiles('#xml-input', path.join(DIST, 'example.csv'));
      await page.waitForFunction(function () { return /已导入 1 个题库/.test((document.getElementById('notice') || {}).textContent || ''); });
      assert.ok((await page.locator('#bank-picker option:checked').innerText()).indexOf('example · 3 题') >= 0, 'CSV bank not selected after import');
      await page.locator('#range-end').fill('3');
      await page.getByRole('button', { name: /开始答题/ }).click();
      await page.waitForSelector('#options');
      assert.ok((await page.locator('main').innerText()).indexOf('2 + 2 等于多少') >= 0, 'CSV question not rendered');
      await page.locator('#options button[data-id="B"]').click();
      await page.getByRole('button', { name: /提交并下一题/ }).click();
      await page.waitForTimeout(250);
      assert.ok((await page.locator('main').innerText()).indexOf('第 2 题 / 3') >= 0, 'CSV answer could not advance');
      await page.getByRole('button', { name: '保存并返回' }).click();
      await page.waitForSelector('#bank-picker');
      await page.goto(rootServer.base + 'help.html', { waitUntil: 'networkidle' });
      assert.ok(await page.locator('#csv').count() > 0, 'CSV help section missing');
      assert.ok(await page.locator('#copy-csv-prompt').count() > 0, 'CSV AI prompt button missing');
      assert.ok(await page.locator('a[href^="example.csv"]').count() > 0, 'CSV example download link missing');
      await page.setViewportSize({ width: 320, height: 844 });
      await assertNoOverflow(page, '320 help with CSV'); await screenshot(page, 'v15-320-help');
      assert.strictEqual(page.__pageError || '', '', 'page errors: ' + page.__pageError);
    });

    await test('上一题按钮与立即评分互斥，上一题只读回顾不影响成绩和进度', async function () {
      const opened = await openPage(browser, { width: 1280, height: 900 }); context = opened.context; const page = opened.page;
      await page.goto(rootServer.base, { waitUntil: 'networkidle' });
      await importFillBank(page);
      assert.strictEqual(await page.locator('#allow-previous').isChecked(), true, 'new state should allow previous question by default');
      assert.strictEqual(await page.locator('#immediate-score').isChecked(), false, 'immediate scoring should default off');
      await page.locator('#immediate-score').check(); await page.waitForTimeout(100);
      assert.strictEqual(await page.locator('#allow-previous').isChecked(), false, 'checking immediate scoring must clear previous mode');
      await page.locator('#allow-previous').check(); await page.waitForTimeout(100);
      assert.strictEqual(await page.locator('#immediate-score').isChecked(), false, 'checking previous mode must clear immediate scoring');
      await page.locator('#immediate-score').check(); await page.waitForTimeout(100);
      await page.locator('#allow-previous').check(); await page.waitForTimeout(100);
      let state = await readIDB(page);
      assert.strictEqual(state.meta.State.AllowPreviousQuestion, true); assert.strictEqual(state.meta.State.ImmediateScoring, false);
      await startFillQuiz(page, { immediate: false });
      assert.ok(await page.getByRole('button', { name: /上一题/ }).isDisabled(), 'previous button must be disabled on first question');
      await fillFirstQuestion(page, ['192.168.1.0', '10', '动态主机配置协议']);
      await page.getByRole('button', { name: /提交并下一题/ }).click();
      await page.waitForSelector('.fill-input');
      assert.ok((await page.locator('main').innerText()).indexOf('第 2 题 / 4') >= 0, 'second question not shown');
      assert.ok(!(await page.getByRole('button', { name: /上一题/ }).isDisabled()), 'previous button should be enabled on second question');
      await page.getByRole('button', { name: /上一题/ }).click();
      await page.waitForSelector('.review-banner');
      let text = await page.locator('main').innerText();
      assert.ok(text.indexOf('正在看第 1 题') >= 0 && text.indexOf('答案不能修改') >= 0 && text.indexOf('回答正确') >= 0, 'previous review view is incomplete');
      assert.ok(await page.getByRole('button', { name: /上一题/ }).isDisabled(), 'previous button must be disabled while reviewing first question');
      assert.strictEqual(await page.locator('button[data-act="submit"]').count(), 0, 'review mode must not show a submit button');
      assert.strictEqual(await page.locator('.fill-input').first().isDisabled(), true, 'reviewed blanks must be read-only');
      await page.waitForTimeout(150);
      state = await readIDB(page); assert.strictEqual(state.meta.State.Active.ViewIndex, 0, 'review position not saved'); assert.strictEqual(state.meta.State.Active.Position, 1, 'review changed submission progress'); assert.strictEqual(state.meta.State.Active.Attempts.length, 1, 'review changed attempt count');
      await page.setViewportSize({ width: 320, height: 844 });
      await assertNoOverflow(page, '320 previous review'); await screenshot(page, 'v15-320-previous-review');
      await page.getByRole('button', { name: /回到当前题/ }).click();
      await page.waitForSelector('button[data-act="submit"]');
      assert.ok((await page.locator('main').innerText()).indexOf('第 2 题 / 4') >= 0, 'did not return to current unused question');
      assert.strictEqual(await page.locator('button[data-act="next-review"]').count(), 0, 'submit view still shows review next button');
      await page.getByRole('button', { name: '保存并返回' }).click();
      await page.waitForSelector('#bank-picker');
      await page.locator('#immediate-score').check(); await page.waitForTimeout(100);
      assert.strictEqual(await page.locator('#allow-previous').isChecked(), false, 'immediate scoring setup failed');
      await page.getByRole('button', { name: /继续上次进度/ }).click();
      await page.waitForSelector('.fill-input');
      assert.strictEqual(await page.getByRole('button', { name: /上一题/ }).count(), 0, 'previous button must be unavailable with immediate scoring');
      await page.locator('.fill-input').nth(0).fill('1024'); await page.locator('.fill-input').nth(1).fill('三次');
      await page.getByRole('button', { name: /提交答案/ }).click();
      await page.waitForTimeout(300);
      text = await page.locator('main').innerText();
      assert.ok(text.indexOf('回答正确') >= 0 && text.indexOf('下一题') >= 0, 'immediate scoring feedback missing after switching mode');
      assert.strictEqual(await page.getByRole('button', { name: /上一题/ }).count(), 0, 'immediate scoring feedback should not allow previous');
      assert.strictEqual(page.__pageError || '', '', 'page errors: ' + page.__pageError);
    });

    await test('浏览器核心验证页与无外部 CDN 检查', async function () {
      const opened = await openPage(browser, { width: 1280, height: 900 }); context = opened.context; const page = opened.page;
      await page.goto(rootServer.base + 'tests/core-browser.html', { waitUntil: 'networkidle' });
      await page.waitForFunction(function () { return window.__CORE_TEST_RESULTS__ && window.__CORE_TEST_RESULTS__.done; });
      let coreResult = await page.evaluate(function () { return window.__CORE_TEST_RESULTS__; });
      assert.strictEqual(coreResult.failures.length, 0, 'core-browser failures: ' + coreResult.failures.join('; '));
      await page.goto(rootServer.base + 'tests/fill-browser.html', { waitUntil: 'networkidle' });
      await page.waitForFunction(function () { return window.__FILL_TEST_RESULTS__ && window.__FILL_TEST_RESULTS__.done; });
      coreResult = await page.evaluate(function () { return window.__FILL_TEST_RESULTS__; });
      assert.strictEqual(coreResult.failures.length, 0, 'fill-browser failures: ' + coreResult.failures.join('; '));
      await page.goto(rootServer.base + 'tests/management-browser.html', { waitUntil: 'networkidle' });
      await page.waitForFunction(function () { return window.__MANAGEMENT_TEST_RESULTS__ && window.__MANAGEMENT_TEST_RESULTS__.done; });
      coreResult = await page.evaluate(function () { return window.__MANAGEMENT_TEST_RESULTS__; });
      assert.strictEqual(coreResult.failures.length, 0, 'management-browser failures: ' + coreResult.failures.join('; '));
      await page.goto(rootServer.base, { waitUntil: 'networkidle' });
      const external = [];
      page.on('request', function (request) { const u = new URL(request.url()); if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') external.push(request.url()); });
      await page.goto(rootServer.base, { waitUntil: 'networkidle' });
      await page.waitForSelector('#bank-picker');
      assert.deepStrictEqual(external, [], 'application attempted external/CDN request: ' + external.join(', '));
      const files = fs.readdirSync(DIST);
      for (const name of ['index.html', 'help.html', 'app.js', 'core.js', 'ai.js', 'sw.js', 'manifest.webmanifest']) assert.ok(files.indexOf(name) >= 0, 'missing dist file ' + name);
      const swText = fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8'), indexText = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
      assert.ok(swText.indexOf("chooser-shell-1.5.1") >= 0 && swText.indexOf("1.5.0") < 0, 'service worker version not bumped');
      assert.ok(indexText.indexOf('core.js?v=1.5.1') >= 0 && indexText.indexOf('ai.js?v=1.5.1') >= 0 && indexText.indexOf('csv.js?v=1.5.1') >= 0, 'index resource versions not bumped');
      await context.close(); context = null;
    });
  } finally {
    if (context) await context.close().catch(function () {});
    await browser.close();
    await new Promise(function (resolve) { rootServer.server.close(resolve); });
  }
  const summary = results.concat(failures.map(function (x) { return 'FAIL ' + x; })).join('\n') + '\n\n' + results.length + ' browser tests passed, ' + failures.length + ' failed.\n';
  fs.writeFileSync(path.join(__dirname, 'ui-v15-report.txt'), summary, 'utf8');
  console.log('\n' + summary);
  if (failures.length) process.exitCode = 1;
}

run().catch(function (error) { console.error(error && error.stack || error); process.exitCode = 1; });
