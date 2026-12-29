'use strict';
// Stub the browser's fetch, including all failure paths. Never contact a live model.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const calls = [];
let reply;
const window = {fetch: async (url, options) => {
  calls.push({url, options, body: JSON.parse(options.body)});
  if (reply instanceof Error) throw reply;
  return {ok: reply === 200, status: reply, json: async () =>
    ({choices:[{message:{content:reply === 200 ? content : ''}}]})};
}};
let content = 'OK';
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../dist/ai.js'),'utf8'),
  {window, URL, setTimeout, clearTimeout});
const ai = window.ChooserAI;
const settings = ai.defaults();
const item = {attemptId:'a',questionId:'q',blankId:'b',questionText:'显示当前目录',
  referenceAnswer:'pwd',acceptedAnswers:['pwd','/bin/pwd'],explanation:'路径',
  response:'echo "$PWD"',maxScore:10};
const evaluate = async () => (await ai.grade(settings,[item]))[0];
(async () => {
  assert.equal((await evaluate()).Status,'review');
  assert.equal(calls.length,0);
  const fake = 'mock-token';
  ai.setKey(fake,settings);
  assert.equal((await ai.grade(settings,[{...item,response:'  '}]))[0].Status,'incorrect');
  assert.equal(calls.length,0);
  reply = 200;
  await ai.test(settings);
  assert.equal(calls[0].body.max_tokens,4);
  assert.equal(calls[0].body.thinking.type,'disabled');
  content = JSON.stringify({result:'correct',reason:'等价',confidence:1.2});
  const grade = await evaluate();
  assert.equal(grade.Status,'correct');
  assert.equal(grade.ByAI,true);
  assert.equal(grade.Confidence,1);
  const {body,url,options} = calls[1];
  assert.equal(url,settings.BaseUrl+'/chat/completions');
  assert.equal(options.headers.Authorization,'Bearer '+fake);
  assert.equal(options.redirect,'error');
  assert.equal(body.max_tokens,180);
  assert.equal(body.temperature,0);
  assert.equal(body.stream,false);
  assert.equal(body.messages[0].content,settings.Prompt);
  assert.deepEqual(JSON.parse(body.messages[1].content),{question:item.questionText,
    reference_answer:'pwd',accepted_answers:['/bin/pwd','pwd'],explanation:item.explanation,user_answer:item.response});
  assert(!JSON.stringify([body,grade,settings]).includes(fake));
  settings.Provider = 'OPENAI_COMPATIBLE';
  settings.BaseUrl = 'https://mock.invalid/v1/';
  assert.equal((await evaluate()).Status,'review');
  assert.equal(calls.length,2);
  ai.setKey(fake,settings);
  content = JSON.stringify({result:'incorrect',reason:'不等价',confidence:0.8});
  assert.equal((await evaluate()).Status,'incorrect');
  assert.equal(calls[2].url,'https://mock.invalid/v1/chat/completions');
  assert(!('thinking' in calls[2].body));
  for (reply of [402,429,503,new TypeError('offline')]) {
    const result = await evaluate();
    assert.equal(result.Status,'review');
    assert.equal(result.ByAI,false);
  }
  reply = 200;
  for (content of ['', 'invalid JSON','{}','{"result":"review","confidence":0.5}']) {
    assert.equal((await evaluate()).Status,'review');
  }
  ai.clearKey();
  assert.equal(ai.hasKey(),false);
  console.log('PASS mock AI: local short-circuit, provider protocol, key binding, review on errors');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
