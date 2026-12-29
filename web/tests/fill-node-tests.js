'use strict';
// Test-only DOM dependency; production pages use the browser's native DOMParser.
var fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os'), crypto = require('crypto');
var domCandidates = [process.env.CHOOSER_TEST_DOM, path.join(__dirname, 'node_modules/@xmldom/xmldom'), path.join(os.tmpdir(), 'chooser-management-test-deps/node_modules/@xmldom/xmldom')];
var domPath = domCandidates.find(function (candidate) { return candidate && fs.existsSync(candidate); });
if (!domPath) throw new Error('缺少开发测试依赖 @xmldom/xmldom，请先在 web/tests 运行 npm install。');
var dom = require(domPath);
var sandbox = { console: console, crypto: crypto.webcrypto, Uint32Array: Uint32Array, XMLSerializer: dom.XMLSerializer, DOMParser: function () {} };
sandbox.DOMParser.prototype.parseFromString = function (xml, type) {
  return new dom.DOMParser({ onError: function (level, message) { if (level === 'fatalError' || level === 'error') throw new Error(message); } }).parseFromString(xml, type);
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist/core.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'fill-tests.js'), 'utf8'), sandbox);
var run = require('./fill-tests');
var result = run(sandbox.ChooserCore, fs.readFileSync(path.join(__dirname, '../dist/fill-blank-example.xml'), 'utf8'));
var reportPath = process.env.CHOOSER_REPORT || path.join(__dirname, 'fill-node-report.json');
try {
  fs.writeFileSync(reportPath, JSON.stringify(result, null, 2), 'utf8');
} catch (error) {
  console.error('REPORT_WRITE_SKIPPED ' + reportPath + ': ' + error.message);
}
console.log(JSON.stringify(result, null, 2));
if (result.failures.length) process.exitCode = 1;
