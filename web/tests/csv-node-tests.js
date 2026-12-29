'use strict';
var assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm');
var domPath = [process.env.CHOOSER_TEST_DOM, path.join(__dirname, 'node_modules/@xmldom/xmldom'),
  path.join(os.tmpdir(), 'chooser-management-test-deps/node_modules/@xmldom/xmldom')].find(function (candidate) {
  return candidate && fs.existsSync(candidate);
});
if (!domPath) throw new Error('请先在 web/tests 运行 npm install 安装测试依赖。');
var dom = require(domPath), sandbox = { DOMParser: dom.DOMParser, XMLSerializer: dom.XMLSerializer };
vm.createContext(sandbox);
['core.js', 'csv.js'].forEach(function (filename) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist', filename), 'utf8'), sandbox);
});

var parse = sandbox.ChooserCsv.parse, core = sandbox.ChooserCore;
var sample = '\uFEFF题目,A,B,C,D,答案,解析\r\n2 + 2 等于多少？,3,4,,,B,2 + 2 = 4。\r\n下列哪些是偶数？,2,3,4,5,AC,2 和 4 都能被 2 整除。\r\n太阳是一颗恒星。,正确,错误,,,A,\r\n';
var bank = parse(sample, '课堂测试.csv');
assert.strictEqual(bank.Name, '课堂测试');
assert.strictEqual(bank.Questions.length, 3);
assert.strictEqual(bank.Questions.map(function (question) { return question.Answers.join(''); }).join('/'), 'B/AC/A');
assert.strictEqual(core.parseXml(bank.Xml, '重新导出.xml').Id, bank.Id);
var state = core.createState();
state.Banks.push(bank);
state.Active = core.createSession(bank, 1, 3, 3, false, '顺序练习');
[['B'], ['C', 'A'], ['A']].forEach(function (selected) {
  state.Active.Draft = selected;
  core.submit(state, bank);
});
assert.strictEqual(core.score(state.Active), 3);
assert.strictEqual(core.validateState(JSON.parse(JSON.stringify(state))).Banks[0].Id, bank.Id);

var short = parse('\n答案,b,题目,a\nb,乙,问题,甲\n,,,\n', '短表.csv');
assert.strictEqual(short.Questions[0].Options[0].Text, '甲');
assert.strictEqual(short.Questions[0].Answers[0], 'B');
var quoted = parse('题目,A,B,答案,解析\r\n"Hi, ""你""",<a>,2 & 3,"A,B","第一行\r\n第二行"');
assert.strictEqual(quoted.Questions[0].Text, 'Hi, "你"');
assert.strictEqual(quoted.Questions[0].Options[0].Text, '<a>');
assert.strictEqual(quoted.Questions[0].Options[1].Text, '2 & 3');
assert.strictEqual(quoted.Questions[0].Explanation, '第一行\n第二行');
assert.strictEqual(quoted.Questions[0].Answers.join(''), 'AB');

assert.throws(function () { parse('题目,A,B,A,答案'); }, /第 1 行.*重复/);
assert.throws(function () { parse('题目,B,答案'); }, /缺少列.*A/);
assert.throws(function () { parse('题目,A,B,答案\n'); }, /至少.*一道题/);
var header = '题目,A,B,答案\r\n';
['空答案,甲,乙,', '重复,甲,乙,AA', '无 C,甲,乙,C', '空选项,甲,,A',
  '多列,甲,乙,A,B', '"未闭合,甲,乙,A', '非法"字段,甲,乙,A', '"题"x,甲,乙,B'].forEach(function (row) {
  assert.throws(function () { parse(header + '"第\n一道",甲,乙,A\r\n' + row); }, /CSV 第 4 行/);
});
console.log('PASS CSV 导入、导出、答题、备份、短表头、引号与错误行号');
