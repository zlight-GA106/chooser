'use strict';
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = process.env.CHOOSER_URL || 'http://127.0.0.1:18962/quiz/';
(async function () {
  const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p=>p && fs.existsSync(p));
  const browser = await chromium.launch({executablePath, headless:true});
  try {
    const ctx = await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    page.setDefaultTimeout(4000);
    const click = a => page.locator('[data-act="'+a+'"]').first().click();
    const fits = async () => assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    try {
      await page.goto(root);
      await page.waitForSelector('[data-act="settings"]');
      await fits();
      await click('settings');
      await page.waitForSelector('#range-start');
      await page.check('[data-setting="AllowPreviousQuestion"]');
      assert.equal(await page.isChecked('[data-setting="ImmediateScoring"]'), false);
      await page.fill('#range-end','3');
      await click('home');
      await page.check('#shuffle-options');
      await click('start');
      await page.locator('.board summary').click();
      await click('mark');
      await page.locator('[data-index="2"]').click();
      await page.locator('[data-act="option"]').first().click();
      await click('previous');
      await page.locator('[data-index="2"]').click();
      assert.equal(await page.locator('[aria-pressed=true].option').count(),1);
      await click('submit');
      assert.equal(await page.locator('.numbers .done').count(),1);
      await fits();
      await click('pause');
      await click('resume');
      assert.equal(await page.locator('.numbers .flagged').count(),1);
      await click('pause');
      await click('import');
      await page.setInputFiles('#xml-input',path.join(__dirname,'../dist/fill-blank-example.xml'));
      await page.waitForFunction(()=>document.querySelector('#bank-picker').selectedOptions[0].textContent.includes('Linux'));
      page.on('dialog', dialog=>dialog.accept());
      await click('start');
      await page.fill('.fill-input','pwd');
      await click('submit');
      await fits();
      await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
      await ctx.setOffline(true);
      await page.reload();
      await page.waitForSelector('[data-act="resume"]');
      await click('resume');
      await page.waitForSelector('.fill-input');
      await fits();
      assert.deepEqual(errors,[]);
      console.log('PASS mobile, settings, jump, shuffle, mark, resume, NV import and offline');
    } catch(e) {
      console.log(errors, await page.locator('body').innerText().then(x=>x.slice(0,280)));
      throw e;
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
