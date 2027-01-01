'use strict';
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = process.env.CHOOSER_URL || 'http://127.0.0.1:18963/quiz/';
(async function () {
  const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p=>p && fs.existsSync(p));
  const browser = await chromium.launch({executablePath, headless:true});
  try {
    const context = await browser.newContext({ viewport: {width: 360, height: 580}, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    page.setDefaultTimeout(4500);
    const action = name => page.locator('[data-act="' + name + '"]').first();
    const load = async () => {
      await page.reload();
      await action('wrong').waitFor();
    };
    await page.goto(root);
    await action('wrong').waitFor();
    // A fresh context uses the real IndexedDB store, never the user's profile.
    await page.evaluate(async () => {
      const C = window.ChooserCore, db = await window.ChooserStorage.open();
      if (db.kind !== 'indexedDB') throw Error('IndexedDB is required');
      const state = C.createState();
      const xml = '<quiz title="错题滚动">' + Array.from({length:31}, (_, i) =>
        '<question><text>题目 ' + (i+1) + (i === 3 ? '' : ' 长题干'.repeat(120)) +
        '</text><option id="A">甲</option><option id="B">乙</option><answer>B</answer></question>').join('') + '</quiz>';
      const bank = C.parseXml(xml,'case.xml');
      state.Banks.push(bank);
      state.SelectedBankId = bank.Id;
      state.AllowPreviousQuestion = true;
      state.ImmediateScoring = false;
      state.Active = C.createSession(bank,1,31,31,false);
      for (let i = 0; i < 31; i++) {
        state.Active.Draft = ['A'];
        C.submit(state,bank);
      }
      C.archiveActive(state);
      state.Wrongs[0].Count = 2;
      state.Wrongs[0].LastAt = '2000-01-01T00:00:00Z';
      await db.save(state);
    });
    await load();
    const stats = () => page.locator('#app .stat-number').first().innerText();
    const wrong = () => page.locator('[data-act="remove-wrong"]');
    const records = () => page.evaluate(async () => {
      const state = await (await window.ChooserStorage.open()).load();
      return {counts:state.Wrongs.map(w=>w.Count), history:state.History, bank:state.Banks[0].Questions.length};
    });
    const original = await records();
    await action('wrong').click();
    const before = await stats();
    assert.equal(await wrong().count(),30);
    await wrong().first().click();
    await action('close-modal').click();
    assert.equal(await stats(),before);
    // Abort a real IndexedDB write and ensure the live list and stored state agree.
    await page.evaluate(() => {
      const save = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (stores,mode) {
        const tx = save.apply(this,arguments);
        if (mode === 'readwrite') {
          IDBDatabase.prototype.transaction = save;
          queueMicrotask(()=>tx.abort());
        }
        return tx;
      };
    });

    await wrong().first().click();
    await action('accept-confirm').click();
    await page.waitForSelector('#notice.error:not([hidden])');
    assert.equal(await stats(),before);
    assert.deepEqual(await records(),original);
    await page.selectOption('#wrong-bank',{index:1});
    await page.fill('#wrong-minimum','2');
    await action('filter').click();
    assert.equal(await wrong().count(),1);
    await wrong().first().click();
    await action('accept-confirm').click();
    await page.waitForSelector('[data-act="remove-wrong"]',{state:'detached'});
    assert.match(await stats(),/30 .*30/);
    await load();
    assert.deepEqual(await records(),{...original, counts:Array(30).fill(1)});
    await action('start').click();
    // Use DOM click so auto-scrolling a button into view cannot mask a regression.
    async function keep(selector, offset=220) {
      const pos = await page.evaluate(({selector,offset})=>{
        window.scrollTo(0,offset);
        const start = window.scrollY;
        document.querySelector(selector).click();
        const root = document.scrollingElement;
        return [start,Math.min(start,root.scrollHeight-root.clientHeight)];
      },{selector,offset});
      assert(pos[0] > 0, selector + ' needs a scrollable fixture');
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
      const actual = await page.evaluate(()=>window.scrollY);
      assert(Math.abs(actual-pos[1]) <= 1,selector+' expected '+pos[1]+', got '+actual);
    }
    const at = name => '[data-act="'+name+'"]';
    await keep(at('mark'));
    await keep(at('option'));
    await keep(at('submit'));
    await keep(at('previous'));
    await keep(at('next-review'));
    await page.locator('.board summary').click();
    await keep('[data-act="jump"][data-index="2"]');
    await keep(at('skip'),100000);
    await action('pause').click();
    assert.equal(await page.evaluate(()=>window.scrollY),0);
    await action('wrong').click();
    assert.equal(await wrong().count(),30);
    assert.equal((await records()).counts.filter(n=>n === 1).length, 31);
    await action('wrong-next').click();
    assert.equal(await wrong().count(),1);
    await wrong().click();
    await action('accept-confirm').click();
    await page.waitForSelector('[data-act="wrong-next"]',{state:'detached'});
    assert.equal(await wrong().count(),30);
    await load();
    const saved = await records();
    assert.equal(saved.counts.length,30);
    assert.deepEqual(saved.history,original.history);
    assert.equal(saved.bank,31);
    // An immediate score re-renders twice, once on submission and again after async marking.
    await page.evaluate(async () => {
      const C = window.ChooserCore, db = await window.ChooserStorage.open(), state = C.createState();
      const bank = C.parseXml('<quiz title="反馈">' +
        '<question type="fill_blank"><text>' + '复核命令 '.repeat(120) + '</text><reference_answer>pwd</reference_answer></question>' +
        '<question type="fill_blank"><text>' + '工作目录 '.repeat(120) + '</text><reference_answer>pwd</reference_answer></question></quiz>','ai.xml');
      state.Banks = [bank];
      state.SelectedBankId = bank.Id;
      state.AllowPreviousQuestion = false;
      state.ImmediateScoring = true;
      await db.save(state);
    });
    await load();
    await page.evaluate(() => {
      const ai = window.ChooserAI;
      ai.setKey('test-fixture',ai.defaults());
      ai.grade = (settings,items) => new Promise(resolve => {
        const item = items[0];
        window.releaseGrade = () => resolve([{AttemptId:item.attemptId,QuestionId:item.questionId,
          BlankId:item.blankId,Status:'incorrect',ByAI:true,Confidence:0.9,Reason:'模拟复核',
          Score:0,MaxScore:item.maxScore}]);
      });
    });
    await action('start').click();
    await page.fill('.fill-input','different');
    await keep(at('submit'));
    await page.waitForFunction(()=>!!window.releaseGrade);
    await page.evaluate(()=>{ window.scrollTo(0,310); window.releaseGrade(); });
    await page.waitForFunction(()=>document.querySelector('#app').textContent.includes('模拟复核'));
    assert.equal(await page.evaluate(()=>window.scrollY),310);
    await keep(at('next'));
    await keep(at('submit'));
    await action('next').click();
    assert.equal(await page.evaluate(()=>window.scrollY),0);
    await action('wrong-current').click();
    assert.equal(await wrong().count(),2);
    await wrong().first().click();
    await action('accept-confirm').click();
    await page.waitForFunction(()=>document.querySelectorAll('[data-act="remove-wrong"]').length===1);
    await load();
    assert.equal((await records()).counts.length,1);
    console.log('PASS quiz scroll, clamping, cancel, failed write, filters, page boundary and IndexedDB reload');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
