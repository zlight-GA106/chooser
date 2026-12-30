'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), assert = require('assert');
var sandbox = { crypto: crypto.webcrypto, Uint32Array: Uint32Array, console: console };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist/core.js'), 'utf8'), sandbox);
var C = sandbox.ChooserCore, passed = 0, report = [];
function test(name, body) { body(); passed++; report.push('PASS ' + name); }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function bank() {
  return { Id: 'bank', Name: '验证题库', ImportedAt: '', Xml: '', Questions: [
    { Id: 'q1', Number: 1, Text: '单选', Explanation: '', Options: [{Id:'A',Text:'甲'}, {Id:'B',Text:'乙'}], Answers: ['B'] },
    { Id: 'q2', Number: 2, Text: '多选', Explanation: '', Options: [{Id:'A',Text:'甲'}, {Id:'B',Text:'乙'}, {Id:'C',Text:'丙'}], Answers: ['A', 'C'] },
    { Id: 'q3', Number: 3, Text: '判断', Explanation: '', Options: [{Id:'T',Text:'正确'}, {Id:'F',Text:'错误'}], Answers: ['T'] }
  ] };
}
test('SHA-256 matches native crypto for ASCII, Chinese, supplementary Unicode and multi-block strings', function () {
  ['', 'abc', '选择器 by zlight106', '🚀网络🛰️', Array(500).join('题库缓存123')].forEach(function (text) {
    assert.strictEqual(C.hash(text), crypto.createHash('sha256').update(text).digest('hex'));
  });
});
test('Legacy state options default false and retain banks', function () {
  var old = { Banks: [bank()], Wrongs: [], Active: null };
  C.validateState(old); assert.strictEqual(old.ShowAnswers, false); assert.strictEqual(old.ImmediateScoring, false); assert.strictEqual(old.Banks.length, 1);
});
test('Immediate grading locks submission and resumes feedback without recounting', function () {
  var state = C.createState(), b = bank(); state.Banks.push(b); state.ImmediateScoring = true; state.AllowPreviousQuestion = false;
  state.Active = C.createSession(b, 1, 3, 3, false, '练习'); state.Active.Draft = ['A'];
  C.submit(state, b); assert.strictEqual(state.Active.FeedbackPending, true); assert.strictEqual(state.Wrongs[0].Count, 1); assert.strictEqual(C.current(b, state.Active).Id, 'q1');
  assert.throws(function () { C.submit(state, b); });
  state = C.validateState(clone(state)); assert.strictEqual(state.Active.Position, 1); assert.strictEqual(C.current(state.Banks[0], state.Active).Id, 'q1');
  C.advance(state); assert.strictEqual(C.current(b, state.Active).Id, 'q2'); assert.strictEqual(state.Wrongs[0].Count, 1);
});
test('Multi-select exact sets and T/F total two of three; final feedback remains visible until advance', function () {
  var state = C.createState(), b = bank(); state.Banks.push(b); state.ImmediateScoring = true; state.AllowPreviousQuestion = false; state.Active = C.createSession(b, 1, 3, 3, false);
  state.Active.Draft = ['A']; C.submit(state, b); C.advance(state);
  state.Active.Draft = ['C', 'A']; C.submit(state, b); assert.strictEqual(C.score(state.Active), 1); C.advance(state);
  state.Active.Draft = ['T']; C.submit(state, b);
  assert.strictEqual(C.score(state.Active), 2); assert.strictEqual(state.Active.Completed, true); assert.strictEqual(state.Active.FeedbackPending, true); assert.strictEqual(C.current(b, state.Active).Id, 'q3');
  state = C.validateState(clone(state)); C.advance(state); assert.strictEqual(state.Active.FeedbackPending, false); assert.throws(function () { C.submit(state, b); });
});
test('Later correct answer retains historical wrong count and deferred mode advances immediately', function () {
  var state = C.createState(), b = bank(); state.Banks.push(b);
  state.Active = C.createSession(b, 1, 1, 1, false); state.Active.Draft = ['A']; C.submit(state, b);
  state.Active = C.createSession(b, 1, 1, 1, false); state.Active.Draft = ['B']; C.submit(state, b);
  assert.strictEqual(state.Wrongs[0].Count, 1); assert.strictEqual(C.score(state.Active), 1); assert.strictEqual(state.Active.Completed, true); assert.strictEqual(state.Active.FeedbackPending, false);
});
test('Random draw never repeats and range/count failures reject', function () {
  var b = bank();
  for (var i = 0; i < 25; i++) { var s = C.createSession(b, 1, 3, 3, true); assert.strictEqual(new Set(s.QuestionIds).size, 3); }
  assert.throws(function () { C.createSession(b, 0, 3, 2, true); }); assert.throws(function () { C.createSession(b, 1, 3, 4, true); });
});
test('Corrupt score, dangling wrong reference, and invalid pending state reject', function () {
  var state = C.createState(), b = bank(); state.Banks.push(b); state.Active = C.createSession(b, 1, 3, 3, false); state.Active.Draft = ['A']; C.submit(state, b);
  var wrong = clone(state); wrong.Active.Attempts[0].Correct = true; assert.throws(function () { C.validateState(wrong); });
  wrong = clone(state); wrong.Wrongs[0].QuestionId = 'gone'; assert.throws(function () { C.validateState(wrong); });
  wrong = C.createState(); wrong.Banks.push(b); wrong.Active = C.createSession(b, 1, 3, 3, false); wrong.Active.FeedbackPending = true; assert.throws(function () { C.validateState(wrong); });
});
test('Jump, mark, shuffle and finish restore drafts and lock submitted questions', function () {
  var state = C.createState(), b = bank(), s = C.createSession(b, 1, 3, 3, false);
  state.Banks.push(b); state.Active = s;
  C.shuffleOptions(b, s);
  var order = C.displayOptions(b.Questions[1], s).map(function (o) { return o.Id; }).join('');
  s.Draft = ['A']; C.jump(s, 2); C.toggleMark(s);
  s.Draft = ['T']; C.submit(state, b);
  assert.strictEqual(s.Position, 0); assert.strictEqual(s.Draft[0], 'A');
  C.jump(s, 1); s.Draft = ['A', 'C']; C.jump(s, 2);
  state = C.validateState(clone(state)); s = state.Active;
  assert.strictEqual(C.displayedAttempt(s).QuestionId, 'q3');
  assert.strictEqual(s.MarkedQuestionIds[0], 'q3');
  assert.strictEqual(C.displayOptions(b.Questions[1], s).map(function (o) { return o.Id; }).join(''), order);
  assert.throws(function () { C.submit(state, b); });
  C.goPrevious(state); assert.strictEqual(s.Draft.join(''), 'AC');
  assert.strictEqual(C.finish(state, b).length, 2);
  assert.strictEqual(C.score(s), 2); assert.strictEqual(state.Wrongs[0].Count, 1);
  C.validateState(clone(state));
  var bad = clone(state); bad.Active.ShuffledOptionIds.q1 = ['A', 'A'];
  assert.throws(function () { C.validateState(bad); });
  bad = clone(state); bad.Active.Attempts.push(bad.Active.Attempts[0]);
  assert.throws(function () { C.validateState(bad); });
});
test('Out-of-order feedback and legacy feedback both resume the submitted question', function () {
  var state = C.createState(), b = bank(), s = C.createSession(b, 1, 3, 3, false);
  state.Banks.push(b); state.Active = s; state.ImmediateScoring = true; state.AllowPreviousQuestion = false;
  s.Draft = ['B']; C.jump(s, 2); s.Draft = ['F']; C.submit(state, b);
  state = C.validateState(clone(state)); assert.strictEqual(C.current(b, state.Active).Id, 'q3');
  assert.throws(function () { C.jump(state.Active, 1); });
  C.advance(state); assert.strictEqual(state.Active.Draft[0], 'B');
  C.submit(state, b); delete state.Active.FeedbackQuestionId;
  delete state.Active.MarkedQuestionIds; delete state.Active.OtherDrafts;
  state = C.validateState(clone(state)); assert.strictEqual(C.current(b, state.Active).Id, 'q1');
  C.advance(state); C.finish(state, b);
  assert.strictEqual(C.sessionStats(b, state.Active).unanswered, 1);
});
test('Removing a wrong is bank-specific and a new attempt restarts the count', function () {
  var state = C.createState(), b = bank(), other = bank();
  other.Id = 'other';
  state.Banks = [b, other];
  function miss(target, index, selection) {
    state.Active = C.createSession(target, index, index, 1, false);
    state.Active.Draft = [selection];
    C.submit(state, target);
    C.archiveActive(state);
  }
  miss(other, 1, 'A');
  [1, 2, 3].forEach(function (number) {
    var choice = number === 3 ? 'F' : 'A';
    miss(b, number, choice);
    miss(b, number, choice);
    var history = clone(state.History), banks = clone(state.Banks);
    assert.strictEqual(state.Wrongs[1].Count, 2);
    assert.strictEqual(C.removeWrong(state, b.Id, 'q' + number), true);
    assert.strictEqual(C.removeWrong(state, b.Id, 'q' + number), false);
    assert.deepStrictEqual(clone(state.History), history);
    assert.deepStrictEqual(clone(state.Banks), banks);
    state = C.validateState(clone(state));
    assert.strictEqual(state.Wrongs.length, 1);
    assert.strictEqual(state.Wrongs[0].BankId, other.Id);
    assert.strictEqual(state.History[0].Attempts[0].WrongRecorded, true);
    miss(b, number, choice);
    assert.strictEqual(state.Wrongs[1].Count, 1);
    assert(C.removeWrong(state, b.Id, 'q' + number));
  });
});
var output = report.join('\n') + '\n\n' + passed + ' passed, 0 failed.\n';
fs.writeFileSync(path.join(__dirname, 'core-node-report.txt'), output, 'utf8'); console.log(output);
