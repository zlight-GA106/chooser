'use strict';
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = process.env.CHOOSER_URL || 'http://127.0.0.1:18964/quiz/';
(async function () {
  const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p=>p && fs.existsSync(p));
  const browser = await chromium.launch({executablePath, headless:true});
  try {
    const ctx = await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
    const page = await ctx.newPage(), errors = [];
    page.setDefaultTimeout(5500);
    page.on('pageerror',e=>errors.push(e.message));
    const click = action => page.locator('[data-act="'+action+'"]').first().click();
    await page.goto(root);
    await page.waitForSelector('#starter');
    assert.equal(await page.locator('#starter').getAttribute('open'),null);
    await page.click('#starter summary');
    await page.waitForFunction(()=>document.querySelector('#starter .starter-content').getAnimations().length>0);
    await click('guide-done');
    await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    await page.evaluate(async () => {
      const C=window.ChooserCore, store=await window.ChooserStorage.open(), state=C.createState();
      const xml='<quiz title="练习">'+Array.from({length:31},(_,i)=>
        '<question><text>题目 '+i+' &amp; 选项</text><option id="A">甲</option><option id="B">乙</option><answer>B</answer></question>').join('')+
        '<question type="fill_blank"><text>显示目录</text><reference_answer>pwd</reference_answer><accepted_answer>/bin/pwd</accepted_answer></question></quiz>';
      const bank=C.parseXml(xml,'demo.xml');
      state.Banks.push(bank);
      state.SelectedBankId=bank.Id;
      state.Active=C.createSession(bank,1,32,32,false);
      state.AllowPreviousQuestion=true;
      for(let i=0;i<32;i++){
        state.Active.Draft=i===31?['']:['A'];
        C.submit(state,bank);
      }
      state.Wrongs[31].Count=2;
      await store.save(state);
    });
    await page.reload();
    await page.waitForSelector('#starter');
    assert.equal(await page.locator('#starter').getAttribute('open'),null);
    await page.click('#starter summary');
    await click('guide-done');
    await click('wrong');
    async function exportCount() {
      const [file] = await Promise.all([page.waitForEvent('download'),click('export-wrongs')]);
      return page.evaluate(xml=>{
        const bank=window.ChooserCore.parseXml(xml,'review.xml');
        return [bank.Questions.length,bank.Questions.some(q=>q.Text.includes('&')),bank.Questions.some(q=>q.NVFill)];
      },fs.readFileSync(await file.path(),'utf8'));
    }
    assert.deepEqual(await exportCount(),[32,true,true]);
    await page.fill('#wrong-minimum','2');
    await click('filter');
    assert.deepEqual(await exportCount(),[1,false,true]);
    await click('home');
    await page.evaluate(async () => {
      const name=(await caches.keys()).find(n=>n.includes('1.6.4'));
      const cache=await caches.open(name);
      await cache.put('./unused.js',new Response('old'));
    });
    page.on('dialog',d=>{ errors.push(d.message()); return d.dismiss(); });
    await click('check-update');
    await page.waitForSelector('[role="alertdialog"]');
    await Promise.all([page.waitForNavigation(),click('accept-confirm')]);
    await page.waitForSelector('#starter');
    assert.deepEqual(await page.evaluate(async ()=>{
      const store=await window.ChooserStorage.open();
      return [(await store.load()).Wrongs.length,!!(await caches.match('./unused.js'))];
    }),[32,false]);
    await page.emulateMedia({reducedMotion:'reduce'});
    await click('wrong');
    assert.equal(await page.locator('#app').evaluate(el=>el.getAnimations().length),0);
    await click('home');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.evaluate(()=>{document.querySelector('[data-act="start"]').click()});
    await page.waitForSelector('.quiz-heading');
    assert(await page.evaluate(()=>{
      document.querySelector('[data-act="skip"]').click();
      return document.getElementById('app').getAnimations().length>0;
    }));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.deepEqual(errors,[]);
    console.log('PASS XML export, guide, motion preferences, shell refresh and IndexedDB');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
