/* EasyChooser 1.5 — dependency-free, ES5 quiz rules shared by browser views. */
(function (root) {
  'use strict';
  var MAX_XML = 32 * 1024 * 1024;
  var MAX_BLANK_SCORE = 100;
  var MAX_QUESTION_SCORE = 1000;
  var AI_MODELS = ['deepseek-flash', 'deepseek-v4-pro'];
  var BLANK_MODES = ['exact', 'normalized', 'semantic'];
  var BLANK_STATUSES = ['correct', 'partially_correct', 'incorrect', 'pending', 'review'];
  var AI_STATUSES = ['correct', 'partially_correct', 'incorrect', 'review'];
  var idSequence = 0;

  function fail(message) { throw new Error(message); }
  function list(value) { return Object.prototype.toString.call(value) === '[object Array]'; }
  function integer(value) { return typeof value === 'number' && isFinite(value) && Math.floor(value) === value; }
  function clean(value) { return String(value == null ? '' : value).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, ''); }
  function trim(value) { return String(value == null ? '' : value).replace(/^\s+|\s+$/g, ''); }
  function dictionary() { return Object.create(null); }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function unique(values) {
    var seen = dictionary(), output = [], i;
    for (i = 0; i < values.length; i++) if (!seen[values[i]]) { seen[values[i]] = true; output.push(values[i]); }
    return output;
  }
  function sameSet(a, b) {
    if (!list(a) || !list(b) || a.length !== b.length || unique(a).length !== a.length) return false;
    for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) < 0) return false;
    return true;
  }
  function byId(items) {
    var output = dictionary();
    for (var i = 0; i < items.length; i++) output[items[i].Id] = items[i];
    return output;
  }
  function roundScore(value) { return Math.round(value * 1000) / 1000; }
  function validScore(value, maximum) {
    return typeof value === 'number' && isFinite(value) && value > 0 && value <= maximum && Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6;
  }
  function numberText(value) { return String(roundScore(value)); }
  function isFill(question) { return !!question && question.Type === 'fill_blank'; }
  function isFinalStatus(status) { return status === 'correct' || status === 'partially_correct' || status === 'incorrect'; }
  function defaultAI() { return { Enabled: false, Model: AI_MODELS[0], Mode: 'auto' }; }
  function uid(prefix) {
    var crypto = root.crypto || root.msCrypto, random = '', bytes, i;
    if (crypto && crypto.getRandomValues && typeof Uint32Array !== 'undefined') {
      bytes = new Uint32Array(2); crypto.getRandomValues(bytes);
      random = ('00000000' + bytes[0].toString(16)).slice(-8) + ('00000000' + bytes[1].toString(16)).slice(-8);
    } else {
      random = Math.floor(Math.random() * 4294967296).toString(16);
    }
    idSequence++;
    return String(prefix || 'id') + '-' + new Date().getTime().toString(36) + '-' + random + '-' + idSequence.toString(36);
  }

  /* UTF-8 SHA-256 keeps XML identities identical to the legacy desktop/web versions. */
  function hash(text) {
    var bytes = [], i, code, next;
    for (i = 0; i < text.length; i++) {
      code = text.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF) {
        next = text.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) { code = 0x10000 + ((code - 0xD800) << 10) + next - 0xDC00; i++; }
        else code = 0xFFFD;
      } else if (code >= 0xDC00 && code <= 0xDFFF) code = 0xFFFD;
      if (code < 128) bytes.push(code);
      else if (code < 2048) bytes.push(192 | (code >> 6), 128 | (code & 63));
      else if (code < 65536) bytes.push(224 | (code >> 12), 128 | ((code >> 6) & 63), 128 | (code & 63));
      else bytes.push(240 | (code >> 18), 128 | ((code >> 12) & 63), 128 | ((code >> 6) & 63), 128 | (code & 63));
    }
    var bitLength = bytes.length * 8;
    bytes.push(128);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    var high = Math.floor(bitLength / 4294967296), low = bitLength >>> 0;
    for (i = 3; i >= 0; i--) bytes.push((high >>> (i * 8)) & 255);
    for (i = 3; i >= 0; i--) bytes.push((low >>> (i * 8)) & 255);
    var constants = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    var h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19], words = [], offset, j;
    function rotate(value, n) { return (value >>> n) | (value << (32 - n)); }
    for (offset = 0; offset < bytes.length; offset += 64) {
      for (j = 0; j < 16; j++) words[j] = (bytes[offset + j * 4] << 24) | (bytes[offset + j * 4 + 1] << 16) | (bytes[offset + j * 4 + 2] << 8) | bytes[offset + j * 4 + 3];
      for (j = 16; j < 64; j++) {
        var x = words[j - 15], y = words[j - 2];
        words[j] = ((rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3)) + words[j - 16] + (rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10)) + words[j - 7]) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (j = 0; j < 64; j++) {
        var t1 = (hh + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + ((e & f) ^ (~e & g)) + constants[j] + words[j]) | 0;
        var t2 = ((rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    var output = '';
    for (i = 0; i < 8; i++) output += ('00000000' + (h[i] >>> 0).toString(16)).slice(-8);
    return output;
  }

  /* Keep this exact layout for legacy choice questions, otherwise existing IDs would change. */
  function canonical(question) {
    var output = '';
    function append(part) { output += part.length + ':' + part; }
    append(question.Text);
    question.Options.forEach(function (option) { append(option.Id); append(option.Text); });
    question.Answers.forEach(append); append(question.Explanation);
    return output;
  }
  function canonicalFill(question) {
    var output = '';
    function append(part) { output += String(part).length + ':' + String(part); }
    append('fill_blank'); append(question.Text);
    question.Blanks.forEach(function (blank) {
      append(blank.Id); append(blank.Mode); append(numberText(blank.Score));
      blank.Answers.forEach(append); append('#synonyms');
      blank.Synonyms.forEach(append); append('#requirement'); append(blank.Requirement);
    });
    append(question.Explanation);
    return output;
  }
  function tag(node) { return String(node.localName || node.nodeName || '').split(':').pop().toLowerCase(); }
  function elements(node) {
    var output = [];
    for (var child = node.firstChild; child; child = child.nextSibling) if (child.nodeType === 1) output.push(child);
    return output;
  }
  function descendants(node, name) {
    var all = node.getElementsByTagName('*'), output = [];
    for (var i = 0; i < all.length; i++) if (tag(all[i]) === name) output.push(all[i]);
    return output;
  }
  function attribute(node, name) {
    for (var i = 0; i < node.attributes.length; i++) if (tag(node.attributes[i]) === name) return trim(node.attributes[i].value);
    return '';
  }
  function childText(node, names) {
    var all = elements(node), i, j;
    for (i = 0; i < names.length; i++) for (j = 0; j < all.length; j++) if (tag(all[j]) === names[i] && trim(all[j].textContent)) return trim(all[j].textContent);
    return '';
  }
  function parseAnswers(raw, options) {
    raw = trim(raw).toUpperCase();
    if (!raw) fail('缺少正确答案 <answer>。');
    var ids = options.map(function (o) { return o.Id; });
    var tokens = raw.split(/[\s,，、;；|/＋+]+/).filter(function (s) { return !!s; }), selected;
    if (tokens.length && tokens.every(function (s) { return ids.indexOf(s) >= 0; })) selected = unique(tokens);
    else if (tokens.length === 1 && ids.every(function (s) { return s.length === 1; }) && raw.split('').every(function (s) { return ids.indexOf(s) >= 0; })) selected = unique(raw.split(''));
    else fail('正确答案必须完整匹配选项 ID；多选可写 A,C 或 AC。');
    return ids.filter(function (id) { return selected.indexOf(id) >= 0; });
  }
  function scoreFromAttribute(raw, label, fallback) {
    var text = trim(raw), value, rounded;
    if (!text) return fallback;
    if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) fail(label + '必须为正数。');
    value = Number(text);
    if (!isFinite(value) || value <= 0 || value > MAX_BLANK_SCORE) fail(label + '必须在 0–' + MAX_BLANK_SCORE + ' 之间且大于 0。');
    rounded = roundScore(value);
    if (rounded <= 0) fail(label + '最多保留三位小数，且必须大于 0。');
    return rounded;
  }
  function parseFillQuestion(node, number, question) {
    var blanks = [], ids = dictionary(), total = 0, i;
    elements(node).forEach(function (child) {
      if (tag(child) !== 'blank') return;
      var id = attribute(child, 'id'), mode = (attribute(child, 'mode') || 'exact').toLowerCase();
      var score = scoreFromAttribute(attribute(child, 'score'), '第 ' + (blanks.length + 1) + ' 空分值', 1);
      var answers = [], synonyms = [], requirement = '';
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) fail('填空 ID 只能包含字母、数字、下划线和连字符，长度 1–64。');
      if (ids[id]) fail('填空 ID 重复：' + id + '。');
      if (BLANK_MODES.indexOf(mode) < 0) fail('第 ' + (blanks.length + 1) + ' 空的 mode 只能是 exact、normalized 或 semantic。');
      if (score > MAX_BLANK_SCORE) fail('单空分值不能超过 ' + MAX_BLANK_SCORE + '。');
      elements(child).forEach(function (part) {
        var name = tag(part), value = trim(part.textContent);
        if (name === 'answer') { if (!value) fail('第 ' + (blanks.length + 1) + ' 空的标准答案不能为空。'); answers.push(value); }
        else if (name === 'synonym') { if (!value) fail('第 ' + (blanks.length + 1) + ' 空的同义答案不能为空。'); synonyms.push(value); }
        else if (name === 'requirement') requirement = value;
      });
      if (!answers.length) fail('第 ' + (blanks.length + 1) + ' 空至少需要一个非空标准答案 <answer>。');
      if (answers.length > 12) fail('第 ' + (blanks.length + 1) + ' 空最多支持 12 个标准答案。');
      if (synonyms.length > 12) fail('第 ' + (blanks.length + 1) + ' 空最多支持 12 个同义答案。');
      if (unique(answers).length !== answers.length) fail('第 ' + (blanks.length + 1) + ' 空存在重复标准答案。');
      if (unique(synonyms).length !== synonyms.length) fail('第 ' + (blanks.length + 1) + ' 空存在重复同义答案。');
      total = roundScore(total + score);
      ids[id] = true;
      blanks.push({ Id: id, Mode: mode, Score: score, Answers: answers, Synonyms: synonyms, Requirement: requirement });
    });
    if (!blanks.length) fail('填空题至少需要一个 <blank>。');
    if (total > MAX_QUESTION_SCORE) fail('单题总分不能超过 ' + MAX_QUESTION_SCORE + '。');
    question.Type = 'fill_blank'; question.Blanks = blanks; question.Options = []; question.Answers = []; question.MaxScore = total;
    blanks.forEach(function (blank) {
      var token = '[[' + blank.Id + ']]', occurrences = 0, at = 0, position;
      while ((position = question.Text.indexOf(token, at)) >= 0) { occurrences++; at = position + token.length; }
      if (occurrences !== 1) fail('题干必须为第 ' + (blanks.indexOf(blank) + 1) + ' 空包含一次占位符 [[' + blank.Id + ']]，实际为 ' + occurrences + ' 次。');
    });
  }
  function parseXml(xml, filename) {
    if (typeof xml !== 'string' || !trim(xml)) fail('XML 题库内容为空。');
    if (xml.length > MAX_XML) fail('题库最多支持 32 MB。');
    if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(xml)) fail('题库禁止使用 DTD 或外部实体。');
    if (typeof root.DOMParser !== 'function') fail('此浏览器不支持 XML 解析，请使用 Chrome、Edge 或 Firefox。');
    var document = new root.DOMParser().parseFromString(xml, 'application/xml');
    if (!document.documentElement || tag(document.documentElement) === 'parsererror' || document.getElementsByTagName('parsererror').length) fail('XML 格式错误，请检查标签是否完整以及特殊字符是否正确转义。');
    var element = document.documentElement;
    if (tag(element) !== 'quiz') fail('XML 根节点必须为 <quiz>。');
    var name = attribute(element, 'title') || attribute(element, 'name') || childText(element, ['title']) || String(filename || '题库.xml').replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '') || '未命名题库';
    var bank = { Id: '', Name: name, ImportedAt: new Date().toISOString(), Xml: '', Questions: [] }, occurrences = dictionary();
    descendants(element, 'question').forEach(function (node) {
      var number = bank.Questions.length + 1;
      try {
        if (descendants(node, 'question').length) fail('题目节点不能互相嵌套。');
        var type = attribute(node, 'type').toLowerCase();
        if (type && type !== 'multiple_choice' && type !== 'fill_blank') fail('不支持的题型：' + type + '，仅支持 multiple_choice 和 fill_blank。');
        var question = { Id: '', Number: number, Type: type === 'fill_blank' ? 'fill_blank' : 'multiple_choice', Text: type === 'fill_blank' ? childText(node, ['text', 'prompt']) : clean(childText(node, ['text', 'prompt'])), Explanation: childText(node, ['explanation', 'analysis']), Options: [], Answers: [], Blanks: [], MaxScore: 1 }, ids = dictionary();
        if (type === 'fill_blank') {
          /* Fill stems keep line breaks and internal spacing for code and formulas. */
          if (!question.Text) fail('题干 <text> 不能为空。');
          parseFillQuestion(node, number, question);
        } else {
          if (!question.Text) fail('题干 <text> 不能为空。');
          descendants(node, 'option').forEach(function (option) {
            var id = attribute(option, 'id').toUpperCase(), value = clean(option.textContent);
            if (!id || /[\s,，、;；|/+]/.test(id)) fail('选项 ID 不能为空或包含空格、答案分隔符。');
            if (!value) fail('选项 ' + id + ' 的内容不能为空。');
            if (ids[id]) fail('选项 ID 重复：' + id + '。');
            ids[id] = true; question.Options.push({ Id: id, Text: value });
          });
          if (question.Options.length < 2) fail('选择题至少需要两个选项。');
          question.Answers = parseAnswers(childText(node, ['answer', 'correct_answer']), question.Options);
        }
        var baseId = hash(isFill(question) ? canonicalFill(question) : canonical(question));
        occurrences[baseId] = (occurrences[baseId] || 0) + 1;
        question.Id = baseId + (occurrences[baseId] > 1 ? '-' + occurrences[baseId] : '');
        bank.Questions.push(question);
      } catch (error) { fail('第 ' + number + ' 题：' + error.message); }
    });
    if (!bank.Questions.length) fail('XML 中没有可导入的题目。');
    bank.Id = hash(bank.Questions.map(function (question) { return question.Id; }).join('\n'));
    bank.Xml = '<?xml version="1.0" encoding="utf-8"?>\n' + new root.XMLSerializer().serializeToString(element);
    return bank;
  }

  function normalizeAnswer(value) {
    var text = String(value == null ? '' : value).replace(/\r\n?/g, '\n');
    if (typeof text.normalize === 'function') text = text.normalize('NFKC');
    text = text.replace(/\u00a0/g, ' ').replace(/[ \t\f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n+/g, ' ');
    return trim(text).toLowerCase();
  }
  function localBlankResult(blank, raw) {
    var answer = String(raw == null ? '' : raw), i, normalized;
    for (i = 0; i < blank.Answers.length; i++) if (answer === blank.Answers[i]) return { BlankId: blank.Id, Answer: answer, Status: 'correct', Score: blank.Score, MaxScore: blank.Score, Method: 'exact_standard', Reason: '' };
    for (i = 0; i < blank.Synonyms.length; i++) if (answer === blank.Synonyms[i]) return { BlankId: blank.Id, Answer: answer, Status: 'correct', Score: blank.Score, MaxScore: blank.Score, Method: 'exact_synonym', Reason: '' };
    if (blank.Mode !== 'exact') {
      normalized = normalizeAnswer(answer);
      if (normalized) {
        for (i = 0; i < blank.Answers.length; i++) if (normalized === normalizeAnswer(blank.Answers[i])) return { BlankId: blank.Id, Answer: answer, Status: 'correct', Score: blank.Score, MaxScore: blank.Score, Method: 'normalized_standard', Reason: '' };
        for (i = 0; i < blank.Synonyms.length; i++) if (normalized === normalizeAnswer(blank.Synonyms[i])) return { BlankId: blank.Id, Answer: answer, Status: 'correct', Score: blank.Score, MaxScore: blank.Score, Method: 'normalized_synonym', Reason: '' };
      }
    }
    if (blank.Mode === 'semantic') return { BlankId: blank.Id, Answer: answer, Status: 'pending', Score: 0, MaxScore: blank.Score, Method: 'semantic_ai', Reason: '本地无法匹配，等待 AI 语义判分。' };
    return { BlankId: blank.Id, Answer: answer, Status: 'incorrect', Score: 0, MaxScore: blank.Score, Method: blank.Mode === 'normalized' ? 'normalized_miss' : 'exact_miss', Reason: '' };
  }

  function xmlText(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[ch]; }); }
  function fillXml(question) {
    return '<question type="fill_blank" score="' + numberText(question.MaxScore) + '"><text>' + xmlText(question.Text) + '</text>' + question.Blanks.map(function (blank) {
      return '<blank id="' + xmlText(blank.Id) + '" mode="' + xmlText(blank.Mode) + '" score="' + numberText(blank.Score) + '">' + blank.Answers.map(function (answer) { return '<answer>' + xmlText(answer) + '</answer>'; }).join('') + blank.Synonyms.map(function (synonym) { return '<synonym>' + xmlText(synonym) + '</synonym>'; }).join('') + (blank.Requirement ? '<requirement>' + xmlText(blank.Requirement) + '</requirement>' : '') + '</blank>';
    }).join('') + (question.Explanation ? '<explanation>' + xmlText(question.Explanation) + '</explanation>' : '') + '</question>';
  }
  function currentXml(bank) {
    if (!bank) fail('题库不存在。');
    if (typeof bank.Xml === 'string' && trim(bank.Xml)) return bank.Xml;
    return '<?xml version="1.0" encoding="utf-8"?>\n<quiz title="' + xmlText(bank.Name || '题库') + '">' + bank.Questions.map(function (q) {
      if (isFill(q)) return fillXml(q);
      return '<question type="multiple_choice" score="1"><text>' + xmlText(q.Text) + '</text>' + q.Options.map(function (o) { return '<option id="' + xmlText(o.Id) + '">' + xmlText(o.Text) + '</option>'; }).join('') + '<answer>' + xmlText(q.Answers.join(',')) + '</answer>' + (q.Explanation ? '<explanation>' + xmlText(q.Explanation) + '</explanation>' : '') + '</question>';
    }).join('') + '</quiz>';
  }
  function bankName(value) {
    var name = typeof value === 'string' ? trim(value) : '';
    if (!name) fail('题库名称不能为空。');
    if (name.length > 120) fail('题库名称最多 120 个字符。');
    if (/[\x00-\x1f\x7f-\x9f]/.test(name)) fail('题库名称不能包含换行或控制字符。');
    return name;
  }
  function managementState(state) { if (!state || !list(state.Banks) || !list(state.Wrongs)) fail('题库数据不完整。'); }
  function findBank(state, id) {
    managementState(state);
    var bank = state.Banks.filter(function (b) { return b.Id === id; })[0];
    if (!bank) fail('题库不存在或已被删除。');
    return bank;
  }
  function uniqueBankName(state, name, excludedId) {
    if (state.Banks.some(function (b) { return b.Id !== excludedId && b.Name.toUpperCase() === name.toUpperCase(); })) fail('已有同名题库，请使用其他名称。');
  }
  function uniqueBankContent(state, id, excludedId) {
    if (state.Banks.some(function (b) { return b.Id !== excludedId && b.Id === id; })) fail('已有内容相同的题库，请使用已有题库。');
  }
  function previewBank(name, xml) {
    name = bankName(name);
    // The normal importer is the authority for limits, entities and question validity.
    var bank = parseXml(xml, '题库.xml');
    var document = new root.DOMParser().parseFromString(xml, 'application/xml'), element = document.documentElement, attrs = [], i;
    for (i = 0; i < element.attributes.length; i++) if (tag(element.attributes[i]) === 'title') attrs.push(element.attributes[i]);
    for (i = 0; i < attrs.length; i++) element.removeAttributeNode(attrs[i]);
    element.setAttribute('title', name);
    var body = new root.XMLSerializer().serializeToString(document).replace(/^<\?xml\b[^?]*\?>\s*/i, '');
    var updatedXml = '<?xml version="1.0" encoding="utf-8"?>\n' + body;
    bank.Name = name; bank.Xml = updatedXml;
    return bank;
  }
  function createBank(state, name, xml) {
    managementState(state);
    var bank = previewBank(name, xml);
    uniqueBankName(state, bank.Name, null); uniqueBankContent(state, bank.Id, null);
    state.Banks.push(bank); state.SelectedBankId = bank.Id;
    return bank;
  }
  function renameBank(state, id, name) {
    var old = findBank(state, id); name = bankName(name); uniqueBankName(state, name, id);
    var parsed = previewBank(name, currentXml(old));
    var bank = { Id: old.Id, Name: name, ImportedAt: old.ImportedAt, Xml: parsed.Xml, Questions: old.Questions };
    state.Banks[state.Banks.indexOf(old)] = bank;
    if (list(state.History)) state.History.forEach(function (entry) { if (entry.BankId === bank.Id) entry.BankName = name; });
    return bank;
  }
  function requiresProgressReset(state, id, xml) {
    var old = findBank(state, id);
    if (!state.Active || state.Active.BankId !== old.Id) return false;
    var ids = byId(parseXml(xml, '题库.xml').Questions);
    return state.Active.QuestionIds.some(function (questionId) { return !ids[questionId]; });
  }
  function replaceBank(state, id, name, xml) {
    var old = findBank(state, id), bank = previewBank(name, xml);
    uniqueBankName(state, bank.Name, id); uniqueBankContent(state, bank.Id, id);
    bank.ImportedAt = old.ImportedAt;
    var ids = byId(bank.Questions), nextWrongs = [], active = state.Active;
    state.Wrongs.forEach(function (w) {
      if (w.BankId !== old.Id) nextWrongs.push(w);
      else if (ids[w.QuestionId]) nextWrongs.push({ BankId: bank.Id, QuestionId: w.QuestionId, Count: w.Count, LastSelected: w.LastSelected.slice(), LastAt: w.LastAt, LastAttempt: w.LastAttempt ? clone(w.LastAttempt) : undefined });
    });
    var clearActive = active && active.BankId === old.Id && active.QuestionIds.some(function (questionId) { return !ids[questionId]; });
    state.Banks[state.Banks.indexOf(old)] = bank; state.Wrongs = nextWrongs;
    if (state.SelectedBankId === old.Id) state.SelectedBankId = bank.Id;
    if (clearActive) state.Active = null;
    else if (active && active.BankId === old.Id) active.BankId = bank.Id;
    if (list(state.History)) {
      var history = [];
      state.History.forEach(function (entry) {
        if (entry.BankId !== old.Id) { history.push(entry); return; }
        if (!entry.QuestionIds.every(function (questionId) { return !!ids[questionId]; })) return;
        entry.BankId = bank.Id; entry.BankName = bank.Name;
        history.push(entry);
      });
      state.History = history;
    }
    return bank;
  }
  function deleteBank(state, id) {
    var old = findBank(state, id), wrongs = state.Wrongs.filter(function (w) { return w.BankId !== old.Id; });
    state.Banks.splice(state.Banks.indexOf(old), 1); state.Wrongs = wrongs;
    if (state.Active && state.Active.BankId === old.Id) state.Active = null;
    if (list(state.History)) state.History = state.History.filter(function (entry) { return entry.BankId !== old.Id; });
    if (state.SelectedBankId === old.Id) state.SelectedBankId = state.Banks.length ? state.Banks[0].Id : '';
  }
  function createState() {
    return { Banks: [], Wrongs: [], Active: null, History: [], AI: defaultAI(), SelectedBankId: '', Dark: false, Zoom: 1, ShowAnswers: false, ImmediateScoring: false, AllowPreviousQuestion: true };
  }
  function randomIndex(length) {
    var crypto = root.crypto || root.msCrypto;
    if (crypto && crypto.getRandomValues && typeof Uint32Array !== 'undefined') {
      var bytes = new Uint32Array(1), bound = 4294967296 - (4294967296 % length), value;
      do { crypto.getRandomValues(bytes); value = bytes[0]; } while (value >= bound);
      return value % length;
    }
    return Math.floor(Math.random() * length);
  }
  function initDraft(session, bank) {
    if (!session || session.Completed || session.FeedbackPending) { if (session) session.Draft = []; return; }
    var q = byId(bank.Questions)[session.QuestionIds[session.Position]];
    if (q && isFill(q)) session.Draft = q.Blanks.map(function () { return ''; });
    else session.Draft = [];
  }
  function createSession(bank, start, end, count, random, mode) {
    if (!bank || !list(bank.Questions) || !bank.Questions.length) fail('请先选择有题目的题库。');
    if (!integer(start) || !integer(end) || start < 1 || end < start || end > bank.Questions.length) fail('题号范围无效，请输入 1–' + bank.Questions.length + ' 之间的起止题号。');
    if (!integer(count) || count < 1 || count > end - start + 1) fail('抽题数量必须在 1–' + (end - start + 1) + ' 之间。');
    var ids = bank.Questions.slice(start - 1, end).map(function (q) { return q.Id; });
    if (random) for (var i = ids.length - 1; i > 0; i--) { var j = randomIndex(i + 1), temp = ids[i]; ids[i] = ids[j]; ids[j] = temp; }
    var session = { SessionId: uid('session'), BankId: bank.Id, Mode: mode || '顺序练习', QuestionIds: ids.slice(0, count), Attempts: [], Position: 0, ViewIndex: null, Draft: [], Completed: false, FeedbackPending: false, StartedAt: new Date().toISOString(), CompletedAt: '' };
    initDraft(session, bank);
    return session;
  }
  function current(bank, session) {
    if (!bank || !session || bank.Id !== session.BankId) fail('答题进度与题库不匹配。');
    if (session.Completed && !session.FeedbackPending) fail('当前答题进度已结束。');
    var position = session.FeedbackPending ? session.Position - 1 : session.Position;
    if (position < 0 || position >= session.QuestionIds.length) fail('当前答题进度已结束。');
    var question = byId(bank.Questions)[session.QuestionIds[position]];
    if (!question) fail('当前题目已不存在。');
    return question;
  }
  function isReviewing(session) {
    return !!(session && !session.Completed && !session.FeedbackPending && integer(session.ViewIndex) && session.ViewIndex >= 0 && session.ViewIndex < session.Position);
  }
  function displayedIndex(session) {
    if (!session) return -1;
    if (session.FeedbackPending) return session.Position - 1;
    if (isReviewing(session)) return session.ViewIndex;
    return session.Position;
  }
  function displayed(bank, session) {
    if (!bank || !session || bank.Id !== session.BankId) fail('答题进度与题库不匹配。');
    if (session.Completed && !session.FeedbackPending) fail('当前答题进度已结束。');
    var position = displayedIndex(session);
    if (position < 0 || position >= session.QuestionIds.length) fail('当前答题进度已结束。');
    var question = byId(bank.Questions)[session.QuestionIds[position]];
    if (!question) fail('当前题目已不存在。');
    return question;
  }
  function displayedAttempt(session) {
    return isReviewing(session) ? (session.Attempts[session.ViewIndex] || null) : null;
  }
  function canGoPrevious(session) {
    if (!session || session.Completed || session.FeedbackPending) return false;
    return (isReviewing(session) ? session.ViewIndex : session.Position) > 0;
  }
  function goPrevious(state) {
    var session = state && state.Active;
    if (!state || !state.AllowPreviousQuestion || state.ImmediateScoring) fail('请先选择“可以返回上一题”，并关闭“立即评分”。');
    if (!session || session.Completed) fail('当前答题进度已结束。');
    if (session.FeedbackPending) fail('请先完成本题评分，再返回上一题。');
    var position = isReviewing(session) ? session.ViewIndex : session.Position;
    if (position <= 0) fail('已经是第一题。');
    session.ViewIndex = position - 1;
    return session.ViewIndex;
  }
  function goNextReview(state) {
    var session = state && state.Active;
    if (!isReviewing(session)) fail('当前没有正在回顾的题目。');
    if (session.ViewIndex + 1 >= session.Position) session.ViewIndex = null;
    else session.ViewIndex++;
    return isReviewing(session) ? session.ViewIndex : null;
  }
  function goCurrent(state) {
    if (state && state.Active) state.Active.ViewIndex = null;
    return state && state.Active ? state.Active.Position : -1;
  }
  function fillDraftValues(question, draft) {
    var output = [], i;
    if (!list(draft)) fail('填空草稿格式无效。');
    if (!draft.length) { for (i = 0; i < question.Blanks.length; i++) output.push(''); return output; }
    if (draft.length !== question.Blanks.length) fail('填空草稿数量与题目不符。');
    for (i = 0; i < draft.length; i++) { if (typeof draft[i] !== 'string') fail('填空草稿格式无效。'); output.push(draft[i]); }
    return output;
  }
  function attemptStatus(blanks) {
    var review = false, pending = false, allCorrect = true, score = 0, max = 0, i;
    for (i = 0; i < blanks.length; i++) {
      if (blanks[i].Status === 'review') review = true;
      else if (blanks[i].Status === 'pending') pending = true;
      if (blanks[i].Status !== 'correct') allCorrect = false;
      if (isFinalStatus(blanks[i].Status)) score += blanks[i].Score;
      max += blanks[i].MaxScore;
    }
    score = roundScore(score); max = roundScore(max);
    if (review) return { Status: 'review', Score: score, MaxScore: max, Correct: false };
    if (pending) return { Status: 'pending', Score: score, MaxScore: max, Correct: false };
    if (allCorrect) return { Status: 'correct', Score: max, MaxScore: max, Correct: true };
    if (score === 0) return { Status: 'incorrect', Score: 0, MaxScore: max, Correct: false };
    return { Status: 'partially_correct', Score: score, MaxScore: max, Correct: false };
  }
  function recomputeFillAttempt(question, attempt) {
    var computed = attemptStatus(attempt.Blanks);
    attempt.Status = computed.Status; attempt.Score = computed.Score; attempt.MaxScore = computed.MaxScore; attempt.Correct = computed.Correct;
    return attempt;
  }
  function wrongOf(state, bankId, questionId) {
    for (var i = 0; i < state.Wrongs.length; i++) if (state.Wrongs[i].BankId === bankId && state.Wrongs[i].QuestionId === questionId) return state.Wrongs[i];
    return null;
  }
  function markWrongIfNeeded(state, bankId, question, attempt) {
    if (attempt.WrongRecorded) return;
    if (!isFinalStatus(attempt.Status)) return;
    attempt.WrongRecorded = true;
    if (attempt.Status === 'correct') return;
    var wrong = wrongOf(state, bankId, question.Id);
    if (!wrong) {
      wrong = { BankId: bankId, QuestionId: question.Id, Count: 0, LastSelected: [], LastAt: '' };
      state.Wrongs.push(wrong);
    }
    wrong.Count = Math.min(2147483647, wrong.Count + 1);
    if (isFill(question)) {
      wrong.LastSelected = [];
      wrong.LastAttempt = { Selected: [], Blanks: clone(attempt.Blanks), Status: attempt.Status, Score: attempt.Score, MaxScore: attempt.MaxScore, Correct: false };
    } else {
      wrong.LastSelected = attempt.Selected.slice();
      delete wrong.LastAttempt;
    }
    wrong.LastAt = new Date().toISOString();
  }
  function submit(state, bank) {
    var session = state && state.Active;
    if (!session || session.Completed || session.FeedbackPending) fail('此题已提交，请点击下一题。');
    if (isReviewing(session)) fail('正在查看已答题目，请先回到当前题。');
    if (session.Attempts.length !== session.Position) fail('答题进度异常，不能重复提交。');
    var question = current(bank, session), attempt;
    if (session.Attempts.some(function (entry) { return entry.QuestionId === question.Id; })) fail('此题已经提交过。');
    if (isFill(question)) {
      var answers = fillDraftValues(question, session.Draft || []), blanks = [], i;
      for (i = 0; i < question.Blanks.length; i++) if (!trim(answers[i])) fail('请填写第 ' + (i + 1) + ' 空。');
      for (i = 0; i < question.Blanks.length; i++) blanks.push(localBlankResult(question.Blanks[i], answers[i]));
      attempt = { AttemptId: uid('attempt'), QuestionId: question.Id, Selected: [], Blanks: blanks, Status: 'pending', Score: 0, MaxScore: question.MaxScore, Correct: false, WrongRecorded: false };
      recomputeFillAttempt(question, attempt);
    } else {
      var selected = unique((session.Draft || []).map(function (id) { return trim(id).toUpperCase(); }));
      if (!selected.length) fail('请先选择答案。');
      var validIds = question.Options.map(function (option) { return option.Id; });
      if (selected.some(function (id) { return validIds.indexOf(id) < 0; })) fail('所选答案中包含无效选项。');
      if (question.Answers.length === 1 && selected.length !== 1) fail('单选题只能选择一个答案。');
      selected = validIds.filter(function (id) { return selected.indexOf(id) >= 0; });
      attempt = { AttemptId: uid('attempt'), QuestionId: question.Id, Selected: selected.slice(), Status: sameSet(selected, question.Answers) ? 'correct' : 'incorrect', Score: sameSet(selected, question.Answers) ? 1 : 0, MaxScore: 1, Correct: sameSet(selected, question.Answers), WrongRecorded: false };
    }
    session.Attempts.push(attempt);
    markWrongIfNeeded(state, bank.Id, question, attempt);
    session.Position++; session.Draft = []; session.Completed = session.Position === session.QuestionIds.length; session.FeedbackPending = !!(state.ImmediateScoring && !state.AllowPreviousQuestion);
    if (session.Completed) session.CompletedAt = new Date().toISOString();
    initDraft(session, bank);
    return attempt;
  }
  function advance(state) {
    if (!state || !state.Active || !state.Active.FeedbackPending) fail('没有待查看的评分。');
    state.Active.FeedbackPending = false;
    var bank = state.Banks.filter(function (b) { return b.Id === state.Active.BankId; })[0];
    if (bank) initDraft(state.Active, bank);
    return state.Active;
  }
  function score(session) {
    if (!session || !list(session.Attempts)) return 0;
    return roundScore(session.Attempts.reduce(function (sum, attempt) { return sum + (typeof attempt.Score === 'number' && isFinite(attempt.Score) ? attempt.Score : (attempt.Correct === true ? 1 : 0)); }, 0));
  }
  function maxScore(bank, session) {
    if (!bank || !session) return 0;
    var map = byId(bank.Questions), total = 0;
    session.QuestionIds.forEach(function (id) { var q = map[id]; total += q ? (q.MaxScore || 1) : 0; });
    return roundScore(total);
  }
  function sessionStats(bank, session) {
    var stats = { score: 0, maxScore: maxScore(bank, session), correct: 0, partial: 0, incorrect: 0, pending: 0, pendingBlanks: 0, unanswered: 0 };
    if (!session || !list(session.QuestionIds) || !list(session.Attempts)) return stats;
    stats.unanswered = Math.max(0, session.QuestionIds.length - session.Attempts.length);
    stats.score = score(session);
    session.Attempts.forEach(function (attempt) {
      if (attempt.Status === 'correct') stats.correct++;
      else if (attempt.Status === 'partially_correct') stats.partial++;
      else if (attempt.Status === 'incorrect') stats.incorrect++;
      else if (attempt.Status === 'pending' || attempt.Status === 'review') stats.pending++;
      if (list(attempt.Blanks)) attempt.Blanks.forEach(function (blank) { if (blank.Status === 'pending' || blank.Status === 'review') stats.pendingBlanks++; });
    });
    return stats;
  }
  function sessionHasPending(session) {
    if (!session || !list(session.Attempts)) return false;
    return session.Attempts.some(function (attempt) { return attempt.Status === 'pending' || attempt.Status === 'review'; });
  }
  function archiveActive(state) {
    var active = state.Active;
    if (!active || !list(active.Attempts) || !active.Attempts.length) return null;
    var entry = clone(active);
    entry.Completed = true; entry.FeedbackPending = false; entry.ViewIndex = null; entry.Draft = []; entry.ArchivedAt = new Date().toISOString();
    if (!entry.CompletedAt) entry.CompletedAt = entry.ArchivedAt;
    if (!list(state.History)) state.History = [];
    state.History = state.History.filter(function (item) { return item.SessionId !== entry.SessionId; });
    state.History.unshift(entry);
    while (state.History.length > 100) {
      var removable = -1;
      for (var i = state.History.length - 1; i >= 0; i--) if (!sessionHasPending(state.History[i])) { removable = i; break; }
      if (removable < 0) break;
      state.History.splice(removable, 1);
    }
    state.Active = null;
    return entry;
  }
  function eachSession(state, callback) {
    var bankMap = byId(state.Banks);
    if (state.Active && bankMap[state.Active.BankId]) callback(state.Active, bankMap[state.Active.BankId], true);
    (state.History || []).forEach(function (session) { if (bankMap[session.BankId]) callback(session, bankMap[session.BankId], false); });
  }
  function collectPending(state) {
    var output = [], seen = dictionary();
    eachSession(state, function (session, bank) {
      var qmap = byId(bank.Questions);
      session.Attempts.forEach(function (attempt) {
        var question = qmap[attempt.QuestionId];
        if (!question || !isFill(question) || !list(attempt.Blanks)) return;
        attempt.Blanks.forEach(function (result, index) {
          if (result.Status !== 'pending' && result.Status !== 'review') return;
          var blank = question.Blanks.filter(function (item) { return item.Id === result.BlankId; })[0];
          if (!blank || blank.Mode !== 'semantic') return;
          var key = attempt.AttemptId + ':' + result.BlankId;
          if (seen[key]) return;
          seen[key] = true;
          output.push({ session: session, bank: bank, question: question, attempt: attempt, result: result, blank: blank, blankIndex: index, key: key });
        });
      });
    });
    return output;
  }
  function pendingItems(state) {
    return collectPending(state).map(function (entry) {
      return { key: entry.key, attemptId: entry.attempt.AttemptId, sessionId: entry.session.SessionId, bankId: entry.bank.Id, bankName: entry.bank.Name, questionId: entry.question.Id, questionNumber: entry.question.Number, questionText: entry.question.Text, blankId: entry.blank.Id, blankNumber: entry.blankIndex + 1, answers: entry.blank.Answers.slice(), synonyms: entry.blank.Synonyms.slice(), requirement: entry.blank.Requirement, response: entry.result.Answer, mode: entry.blank.Mode, maxScore: entry.blank.Score, status: entry.result.Status, reason: entry.result.Reason || '', score: entry.result.Score, suggestedStatus: entry.result.SuggestedStatus || '', suggestedScore: entry.result.SuggestedScore || 0, sessionMode: entry.session.Mode };
    });
  }
  function validAIGrade(result, blank) {
    if (!result || typeof result !== 'object' || AI_STATUSES.indexOf(result.Status) < 0) return false;
    if (typeof result.AttemptId !== 'string' || typeof result.QuestionId !== 'string' || result.BlankId !== blank.Id) return false;
    if (typeof result.Reason !== 'string' || !trim(result.Reason) || result.Reason.length > 1000) return false;
    if (typeof result.MaxScore !== 'number' || result.MaxScore !== blank.Score || !isFinite(result.MaxScore)) return false;
    if (typeof result.Score !== 'number' || !isFinite(result.Score) || result.Score < 0 || result.Score > result.MaxScore || Math.abs(result.Score * 1000 - Math.round(result.Score * 1000)) > 1e-6) return false;
    if (result.Status === 'correct') return result.Score === result.MaxScore;
    if (result.Status === 'incorrect' || result.Status === 'review') return result.Score === 0;
    return result.Score > 0 && result.Score < result.MaxScore;
  }
  function applyAIGrades(state, results, mode) {
    if (!list(results)) fail('AI 判分结果格式无效。');
    if (mode !== 'auto' && mode !== 'confirm') fail('AI 批阅模式无效。');
    var lookup = dictionary(), seen = dictionary(), outcome = { applied: 0, skipped: 0, rejected: 0 };
    collectPending(state).forEach(function (entry) { lookup[entry.key] = entry; });
    results.forEach(function (raw) {
      var attemptId = raw && raw.AttemptId, blankId = raw && raw.BlankId, key = String(attemptId) + ':' + String(blankId);
      var entry = lookup[key], normalized;
      if (!entry) { outcome.skipped++; return; }
      if (seen[key]) { outcome.skipped++; return; }
      normalized = { AttemptId: raw.AttemptId, QuestionId: raw.QuestionId, BlankId: raw.BlankId, Status: raw.Status, Score: raw.Score, MaxScore: raw.MaxScore, Reason: raw.Reason };
      if (normalized.QuestionId !== entry.question.Id || !validAIGrade(normalized, entry.blank)) { outcome.rejected++; return; }
      seen[key] = true;
      if (mode === 'confirm') {
        entry.result.Status = 'review'; entry.result.Score = 0; entry.result.SuggestedStatus = normalized.Status; entry.result.SuggestedScore = normalized.Score;
        entry.result.Method = 'ai_suggested'; entry.result.Reason = trim(normalized.Reason);
      } else {
        entry.result.Status = normalized.Status; entry.result.Score = normalized.Score; entry.result.Method = 'ai'; entry.result.Reason = trim(normalized.Reason);
        entry.result.SuggestedStatus = ''; entry.result.SuggestedScore = 0;
      }
      recomputeFillAttempt(entry.question, entry.attempt);
      markWrongIfNeeded(state, entry.bank.Id, entry.question, entry.attempt);
      outcome.applied++;
    });
    return outcome;
  }
  function resolvePending(state, attemptId, blankId, decision) {
    var key = String(attemptId) + ':' + String(blankId), found = null;
    collectPending(state).forEach(function (entry) { if (entry.key === key) found = entry; });
    if (!found) fail('该空已完成判分，不能重复修改。');
    if (decision === 'suggestion') {
      if (AI_STATUSES.indexOf(found.result.SuggestedStatus) < 0 || !isFinalStatus(found.result.SuggestedStatus)) fail('没有可采用的 AI 建议。');
      found.result.Status = found.result.SuggestedStatus; found.result.Score = found.result.SuggestedScore; found.result.Method = 'manual_suggestion';
      found.result.Reason = trim(found.result.Reason) || '人工采纳 AI 建议。';
    } else if (decision === 'correct' || decision === 'incorrect') {
      found.result.Status = decision; found.result.Score = decision === 'correct' ? found.result.MaxScore : 0; found.result.Method = 'manual';
      found.result.Reason = decision === 'correct' ? '人工复核判定为正确。' : '人工复核判定为错误。';
    } else fail('人工复核操作无效。');
    recomputeFillAttempt(found.question, found.attempt);
    markWrongIfNeeded(state, found.bank.Id, found.question, found.attempt);
    return found.key;
  }

  function normalizeQuestion(question, index, bankId) {
    if (!question || typeof question.Id !== 'string' || !question.Id || typeof question.Text !== 'string' || !trim(question.Text)) fail('备份题目内容不完整或标识重复。');
    var type = question.Type === 'fill_blank' || (!question.Type && list(question.Blanks) && question.Blanks.length) ? 'fill_blank' : 'multiple_choice';
    question.Type = type;
    if (typeof question.Explanation !== 'string') question.Explanation = '';
    if (!integer(question.Number) || question.Number < 1) question.Number = index + 1;
    if (type === 'fill_blank') {
      if (!list(question.Blanks) || !question.Blanks.length) fail('备份填空题缺少空的定义。');
      var blanks = [], ids = dictionary(), total = 0, i;
      question.Blanks.forEach(function (blank, blankIndex) {
        if (!blank || typeof blank.Id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(blank.Id) || ids[blank.Id]) fail('备份填空题的空标识无效或重复。');
        ids[blank.Id] = true;
        if (BLANK_MODES.indexOf(blank.Mode) < 0) fail('备份填空题的判分模式无效。');
        if (!validScore(blank.Score, MAX_BLANK_SCORE)) fail('备份填空题空的分值无效。');
        if (!list(blank.Answers) || !blank.Answers.length || blank.Answers.length > 12 || unique(blank.Answers).length !== blank.Answers.length || blank.Answers.some(function (a) { return typeof a !== 'string' || !trim(a); })) fail('备份填空题标准答案无效。');
        if (!list(blank.Synonyms) || blank.Synonyms.length > 12 || unique(blank.Synonyms).length !== blank.Synonyms.length || blank.Synonyms.some(function (a) { return typeof a !== 'string' || !trim(a); })) fail('备份填空题同义答案无效。');
        if (typeof blank.Requirement !== 'string') blank.Requirement = '';
        total = roundScore(total + blank.Score);
        blanks.push({ Id: blank.Id, Mode: blank.Mode, Score: blank.Score, Answers: blank.Answers.slice(), Synonyms: blank.Synonyms.slice(), Requirement: blank.Requirement });
        var token = '[[' + blank.Id + ']]', occurrences = 0, at = 0, position;
        while ((position = question.Text.indexOf(token, at)) >= 0) { occurrences++; at = position + token.length; }
        if (occurrences !== 1) fail('备份填空题的题干占位符无效。');
      });
      if (total > MAX_QUESTION_SCORE) fail('备份填空题总分过高。');
      question.Blanks = blanks; question.Options = []; question.Answers = []; question.MaxScore = total;
    } else {
      if (!list(question.Options) || question.Options.length < 2 || !list(question.Answers) || !question.Answers.length) fail('备份选择题内容不完整或标识重复。');
      var optionIds = dictionary();
      question.Options.forEach(function (option) {
        if (!option || typeof option.Id !== 'string' || !trim(option.Id) || optionIds[option.Id] || typeof option.Text !== 'string' || !trim(option.Text)) fail('备份题目选项无效。');
        optionIds[option.Id] = true;
        if (option.Text !== clean(option.Text)) option.Text = clean(option.Text);
      });
      if (unique(question.Answers).length !== question.Answers.length || question.Answers.some(function (id) { return typeof id !== 'string' || !optionIds[id]; })) fail('备份正确答案无效。');
      question.Options.forEach(function (o) { o.Text = clean(o.Text); });
      question.Blanks = []; question.MaxScore = 1;
    }
  }
  function validateBlankResult(question, result, index) {
    var blank = question.Blanks[index];
    if (!blank || !result || result.BlankId !== blank.Id || BLANK_STATUSES.indexOf(result.Status) < 0) fail('备份填空判分记录无效。');
    if (typeof result.Answer !== 'string' || typeof result.MaxScore !== 'number' || result.MaxScore !== blank.Score || !isFinite(result.MaxScore)) fail('备份填空作答无效。');
    if (typeof result.Score !== 'number' || !isFinite(result.Score) || result.Score < 0 || result.Score > result.MaxScore || Math.abs(result.Score * 1000 - Math.round(result.Score * 1000)) > 1e-6) fail('备份填空得分无效。');
    if (result.Status === 'correct' && result.Score !== result.MaxScore) fail('备份填空正确得分无效。');
    else if ((result.Status === 'incorrect' || result.Status === 'pending' || result.Status === 'review') && result.Score !== 0) fail('备份填空错误/待批阅得分无效。');
    else if (result.Status === 'partially_correct' && !(result.Score > 0 && result.Score < result.MaxScore)) fail('备份填空部分得分无效。');
    if (typeof result.Method !== 'string') result.Method = '';
    if (typeof result.Reason !== 'string') result.Reason = '';
    if (result.Reason.length > 1000) fail('备份填空判分依据过长。');
    if (result.SuggestedStatus !== undefined && result.SuggestedStatus !== '') {
      if (AI_STATUSES.indexOf(result.SuggestedStatus) < 0) fail('备份 AI 建议状态无效。');
      if (typeof result.SuggestedScore !== 'number' || !isFinite(result.SuggestedScore) || result.SuggestedScore < 0 || result.SuggestedScore > blank.Score) fail('备份 AI 建议得分无效。');
    } else { result.SuggestedStatus = ''; result.SuggestedScore = 0; }
  }
  function validateAttempt(question, attempt, index) {
    if (!attempt || attempt.QuestionId !== question.Id) fail('备份作答记录或成绩无效。');
    if (typeof attempt.AttemptId !== 'string' || !attempt.AttemptId) attempt.AttemptId = uid('attempt');
    if (isFill(question)) {
      if (!list(attempt.Blanks) || attempt.Blanks.length !== question.Blanks.length) fail('备份填空作答无效。');
      if (!list(attempt.Selected)) attempt.Selected = [];
      if (attempt.Selected.length) fail('备份填空作答选项无效。');
      var oldStatus = attempt.Status, oldScore = attempt.Score, oldMax = attempt.MaxScore, oldCorrect = attempt.Correct;
      attempt.Blanks.forEach(function (result, i) { validateBlankResult(question, result, i); });
      recomputeFillAttempt(question, attempt);
      if (oldStatus !== undefined && oldStatus !== attempt.Status) fail('备份填空判分状态无效。');
      if (oldScore !== undefined && oldScore !== attempt.Score) fail('备份填空得分不一致。');
      if (oldMax !== undefined && oldMax !== attempt.MaxScore) fail('备份填空题满分不一致。');
      if (oldCorrect !== undefined && oldCorrect !== attempt.Correct) fail('备份填空正确标记不一致。');
      if (attempt.WrongRecorded === undefined) attempt.WrongRecorded = isFinalStatus(attempt.Status);
      if (typeof attempt.WrongRecorded !== 'boolean' || (!isFinalStatus(attempt.Status) && attempt.WrongRecorded)) fail('备份填空错题标记无效。');
    } else {
      if (!list(attempt.Selected) || !attempt.Selected.length || unique(attempt.Selected).length !== attempt.Selected.length) fail('备份作答记录或成绩无效。');
      var ids = byId(question.Options);
      if (attempt.Selected.some(function (id) { return typeof id !== 'string' || !ids[id]; })) fail('备份作答记录或成绩无效。');
      var expected = sameSet(attempt.Selected, question.Answers);
      if (typeof attempt.Correct !== 'boolean' || attempt.Correct !== expected) fail('备份作答记录或成绩无效。');
      if (attempt.Status !== undefined && attempt.Status !== (expected ? 'correct' : 'incorrect')) fail('备份作答状态无效。');
      if (attempt.Score !== undefined && attempt.Score !== (expected ? 1 : 0)) fail('备份作答得分无效。');
      if (attempt.MaxScore !== undefined && attempt.MaxScore !== 1) fail('备份作答满分无效。');
      attempt.Status = expected ? 'correct' : 'incorrect'; attempt.Score = expected ? 1 : 0; attempt.MaxScore = 1; attempt.WrongRecorded = true; attempt.Selected = attempt.Selected.slice();
    }
  }
  function validateSession(session, banks, questions, label) {
    if (!session || !banks[session.BankId] || !list(session.QuestionIds) || !session.QuestionIds.length || !list(session.Attempts) || unique(session.QuestionIds).length !== session.QuestionIds.length) fail('备份答题进度不完整。');
    var available = questions[session.BankId];
    if (session.QuestionIds.some(function (id) { return typeof id !== 'string' || !available[id]; })) fail('备份进度中的题目不存在。');
    if (typeof session.SessionId !== 'string' || !session.SessionId) session.SessionId = uid('session');
    if (typeof session.StartedAt !== 'string') session.StartedAt = '';
    if (typeof session.CompletedAt !== 'string') session.CompletedAt = '';
    if (typeof session.ArchivedAt !== 'string') session.ArchivedAt = '';
    session.Completed = session.Completed === true; session.FeedbackPending = session.FeedbackPending === true;
    if (session.ViewIndex === undefined || session.ViewIndex === null) session.ViewIndex = null;
    else if (!integer(session.ViewIndex) || session.ViewIndex < 0 || session.ViewIndex > session.Position) fail('备份回顾位置无效。');
    else if (session.Completed || session.FeedbackPending || session.ViewIndex === session.Position) session.ViewIndex = null;
    if (typeof session.Mode !== 'string' || !trim(session.Mode)) session.Mode = '顺序练习';
    if (!integer(session.Position) || session.Position < 0 || session.Position > session.QuestionIds.length || session.Attempts.length !== session.Position || (!session.Completed && session.Position === session.QuestionIds.length) || (session.FeedbackPending && session.Position < 1)) fail('备份答题位置无效。');
    var seenAttempts = dictionary();
    session.Attempts.forEach(function (attempt, index) {
      var question = available[session.QuestionIds[index]];
      validateAttempt(question, attempt, index);
      if (seenAttempts[attempt.AttemptId]) fail('备份作答标识重复。');
      seenAttempts[attempt.AttemptId] = true;
    });
    if (!list(session.Draft)) session.Draft = [];
    if (session.FeedbackPending && session.Draft.length) fail('已提交题目不应保留未提交草稿。');
    if (session.Completed && session.Draft.length) fail('已结束答题不应保留未提交草稿。');
    if (!session.Completed && !session.FeedbackPending && session.Position < session.QuestionIds.length) {
      var q = available[session.QuestionIds[session.Position]];
      if (isFill(q)) {
        if (!session.Draft.length) session.Draft = q.Blanks.map(function () { return ''; });
        if (session.Draft.length !== q.Blanks.length || session.Draft.some(function (value) { return typeof value !== 'string'; })) fail('备份填空草稿无效。');
      } else {
        var currentIds = byId(q.Options);
        if (unique(session.Draft).length !== session.Draft.length || session.Draft.some(function (id) { return typeof id !== 'string' || !currentIds[id]; })) fail('备份草稿答案无效。');
      }
    }
    return session;
  }
  function validateState(state) {
    if (!state || !list(state.Banks) || !list(state.Wrongs)) fail('备份缺少题库或错题记录。');
    if (!list(state.History)) state.History = [];
    state.SelectedBankId = typeof state.SelectedBankId === 'string' ? state.SelectedBankId : '';
    state.Dark = state.Dark === true; state.ShowAnswers = state.ShowAnswers === true; state.ImmediateScoring = state.ImmediateScoring === true;
    if (typeof state.AllowPreviousQuestion !== 'boolean') state.AllowPreviousQuestion = !state.ImmediateScoring;
    else state.AllowPreviousQuestion = state.AllowPreviousQuestion === true;
    // "Return to previous question" and immediate scoring are mutually exclusive.
    // If an older/hand-edited backup has both true, previous-question mode wins.
    if (state.AllowPreviousQuestion) state.ImmediateScoring = false;
    if (typeof state.Zoom !== 'number' || !isFinite(state.Zoom) || state.Zoom < 0.5 || state.Zoom > 3) state.Zoom = 1;
    var savedAI = state.AI && typeof state.AI === 'object' ? state.AI : {};
    state.AI = { Enabled: savedAI.Enabled === true, Model: AI_MODELS.indexOf(savedAI.Model) >= 0 ? savedAI.Model : AI_MODELS[0], Mode: savedAI.Mode === 'confirm' ? 'confirm' : 'auto' };
    ['apiKey', 'ApiKey', 'DEEPSEEK_API_KEY', 'deepseekApiKey'].forEach(function (key) { delete state[key]; });
    var banks = dictionary(), questions = dictionary(), wrongKeys = dictionary();
    state.Banks.forEach(function (bank) {
      if (!bank || typeof bank.Id !== 'string' || !bank.Id || banks[bank.Id] || typeof bank.Name !== 'string' || !trim(bank.Name) || !list(bank.Questions) || !bank.Questions.length) fail('备份题库内容不完整或标识重复。');
      banks[bank.Id] = bank; questions[bank.Id] = dictionary();
      if (typeof bank.Xml !== 'string') bank.Xml = '';
      if (typeof bank.ImportedAt !== 'string') bank.ImportedAt = '';
      bank.Questions.forEach(function (question, index) {
        if (!question || typeof question.Id !== 'string' || !question.Id || questions[bank.Id][question.Id]) fail('备份题目内容不完整或标识重复。');
        normalizeQuestion(question, index, bank.Id);
        questions[bank.Id][question.Id] = question;
      });
    });
    state.Wrongs.forEach(function (wrong) {
      if (!wrong || typeof wrong.BankId !== 'string' || !banks[wrong.BankId] || typeof wrong.QuestionId !== 'string' || !questions[wrong.BankId][wrong.QuestionId] || !integer(wrong.Count) || wrong.Count < 1 || wrong.Count > 2147483647) fail('备份错题引用或次数无效。');
      var key = wrong.BankId + ':' + wrong.QuestionId, question = questions[wrong.BankId][wrong.QuestionId];
      if (wrongKeys[key]) fail('备份错题记录重复。'); wrongKeys[key] = true;
      if (!list(wrong.LastSelected)) wrong.LastSelected = [];
      if (isFill(question)) {
        if (wrong.LastSelected.length) fail('备份填空题错题选项无效。');
        if (!wrong.LastAttempt || !list(wrong.LastAttempt.Blanks) || wrong.LastAttempt.Blanks.length !== question.Blanks.length) fail('备份填空题错题作答无效。');
        if (!list(wrong.LastAttempt.Selected)) wrong.LastAttempt.Selected = [];
        if (wrong.LastAttempt.Selected.length) fail('备份填空题错题选项无效。');
        wrong.LastAttempt.Blanks.forEach(function (result, i) { validateBlankResult(question, result, i); });
        var done = attemptStatus(wrong.LastAttempt.Blanks);
        if (!isFinalStatus(done.Status) || done.Status === 'correct' || done.Score !== wrong.LastAttempt.Score || done.MaxScore !== wrong.LastAttempt.MaxScore || wrong.LastAttempt.Status !== done.Status || wrong.LastAttempt.Correct !== false) fail('备份填空题错题判分无效。');
      } else {
        var ids = byId(question.Options);
        if (!wrong.LastSelected.length || unique(wrong.LastSelected).length !== wrong.LastSelected.length || wrong.LastSelected.some(function (id) { return typeof id !== 'string' || !ids[id]; })) fail('备份错题的作答选项无效。');
      }
      if (typeof wrong.LastAt !== 'string') wrong.LastAt = '';
    });
    var sessionIds = dictionary();
    state.History.forEach(function (entry) { validateSession(entry, banks, questions, 'history'); if (sessionIds[entry.SessionId]) fail('备份历史记录标识重复。'); sessionIds[entry.SessionId] = true; });
    var session = state.Active;
    if (session == null) { state.Active = null; return state; }
    validateSession(session, banks, questions, 'active');
    if (sessionIds[session.SessionId]) fail('备份当前进度与历史记录重复。');
    if ((!state.AllowPreviousQuestion || state.ImmediateScoring) && session.ViewIndex !== null) session.ViewIndex = null;
    return state;
  }

  root.ChooserCore = { createState: createState, parseXml: parseXml, createSession: createSession, current: current, displayed: displayed, displayedIndex: displayedIndex, displayedAttempt: displayedAttempt, isReviewing: isReviewing, canGoPrevious: canGoPrevious, goPrevious: goPrevious, goNextReview: goNextReview, goCurrent: goCurrent, submit: submit, advance: advance, score: score, maxScore: maxScore, sessionStats: sessionStats, pendingItems: pendingItems, applyAIGrades: applyAIGrades, resolvePending: resolvePending, archiveActive: archiveActive, validateState: validateState, hash: hash, normalizeAnswer: normalizeAnswer, currentXml: currentXml, previewBank: previewBank, createBank: createBank, renameBank: renameBank, replaceBank: replaceBank, deleteBank: deleteBank, requiresProgressReset: requiresProgressReset, AI_MODELS: AI_MODELS.slice() };
}(typeof window !== 'undefined' ? window : this));
