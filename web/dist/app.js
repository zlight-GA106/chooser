/* No framework, no analytics. ES5 syntax for the existing Android/Chrome 61 target. */
(function () {
  'use strict';
  var C = window.ChooserCore, AI = window.ChooserAI, CSV = window.ChooserCsv, state, store, view = 'home', ready = false, working = false;
  var app = document.getElementById('app'), notice = document.getElementById('notice'), modal = document.getElementById('modal');
  var ui = { start: 1, end: 0, bank: '', minimum: 1, wrongPage: 0, manageQuery: '', detailId: '', detailQuery: '', detailPage: 0, historyPage: 0, aiFailedKeys: [], aiJob: { busy: false, total: 0, done: 0 } };
  var modalReturnFocus = null, modalKind = '', renameId = '', editor = null, aiRunning = false, draftTimer = null, draftDirty = false, aiTestBusy = false, aiTestToken = 0;

  var EXAMPLE_XML = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<quiz title=\"新题库\">\n  <question type=\"multiple_choice\" score=\"1\">\n    <text>2 + 2 等于多少？</text>\n    <option id=\"A\">3</option>\n    <option id=\"B\">4</option>\n    <option id=\"C\">5</option>\n    <option id=\"D\">6</option>\n    <answer>B</answer>\n    <explanation>2 + 2 = 4。</explanation>\n  </question>\n  <question type=\"fill_blank\" score=\"1\">\n    <text>显示当前目录绝对路径的命令是什么？</text>\n    <reference_answer>pwd</reference_answer>\n    <accepted_answer>/bin/pwd</accepted_answer>\n    <accepted_answer>/usr/bin/pwd</accepted_answer>\n    <explanation>pwd 输出当前工作目录的路径。</explanation>\n    <category>文件管理</category>\n    <source>课堂练习</source>\n  </question>\n  <question type=\"fill_blank\" score=\"2\">\n    <text>列出当前目录中的所有文件，包括隐藏文件。</text>\n    <reference_answer>ls -a</reference_answer>\n    <accepted_answer>ls --all</accepted_answer>\n    <explanation>-a 包括以点开头的文件。</explanation>\n  </question>\n</quiz>\n\n";

  function esc(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function trim(value) { return String(value == null ? '' : value).replace(/^\s+|\s+$/g, ''); }
  function button(text, action, primary, extra) { return '<button type="button" data-act="' + action + '"' + (primary ? ' class="primary"' : '') + (extra || '') + '>' + esc(text) + '</button>'; }
  function byId(id) { return document.getElementById(id); }
  function bankById(id) { return state.Banks.filter(function (b) { return b.Id === id; })[0]; }
  function activeBank() { return state.Active && bankById(state.Active.BankId); }
  function selectedBank() { return bankById(state.SelectedBankId) || state.Banks[0]; }
  function isFill(q) { return !!q && q.Type === 'fill_blank'; }
  function sumWrong() { return state.Wrongs.reduce(function (sum, item) { return sum + item.Count; }, 0); }
  function fm(value) { var n = Number(value); return isFinite(n) ? String(Math.round(n * 1000) / 1000) : '0'; }
  function isOnline() { return typeof navigator === 'undefined' || navigator.onLine !== false; }
  function showNotice(text, error) {
    var left = window.pageXOffset, top = window.pageYOffset;
    notice.textContent = text || ''; notice.className = 'notice' + (error ? ' error' : ''); notice.hidden = !text;
    if (view === 'quiz' && top > 0) restoreScroll(left, top);
  }
  function errorText(error) { return error && error.message ? error.message : String(error); }
  function dateText(value) { var date = new Date(value); return !value || isNaN(date.getTime()) ? '' : date.toLocaleString(); }
  function statusLabel(value) { return { correct: '正确', partially_correct: '部分正确', incorrect: '错误', pending: '待批阅', review: '待复核' }[value] || '待复核'; }
  function statusClass(value) { return { correct: 'is-correct', partially_correct: 'is-partial', incorrect: 'is-incorrect', pending: 'is-pending', review: 'is-review' }[value] || 'is-review'; }
  function modeLabel(value) { return { exact: '严格匹配 exact', normalized: '有限归一化 normalized', semantic: 'AI 语义 semantic' }[value] || value; }
  function methodLabel(value) {
    return { local: '本地匹配', exact_standard: '精确匹配标准答案', exact_synonym: '精确匹配同义答案', normalized_standard: '归一化后匹配标准答案', normalized_synonym: '归一化后匹配同义答案', exact_miss: '严格匹配未命中', normalized_miss: '归一化后未命中', semantic_ai: '等待 AI 语义判分', ai: 'AI 判分', ai_suggested: 'AI 建议（待确认）', manual: '人工复核', manual_suggestion: '人工采纳 AI 建议' }[value] || value || '';
  }
  function questionKind(q) {
    if (isFill(q)) return '填空';
    return q.Answers.length > 1 ? '多选' : (q.Options.length === 2 && q.Options[0].Id === 'T' && q.Options[1].Id === 'F' ? '判断' : '单选');
  }
  function questionBadge(q) { return isFill(q) ? '填空 · ' + q.Blanks.length + ' 空 · 满分 ' + fm(q.MaxScore) + ' 分' : questionKind(q) + ' · 1 分'; }
  function displayStem(q) {
    if (q.NVFill) return q.Text;
    var text = q.Text;
    if (!isFill(q)) return text;
    q.Blanks.forEach(function (b, i) { text = text.split('[[' + b.Id + ']]').join('【第' + (i + 1) + '空】'); });
    return text;
  }
  function acceptedText(blank) {
    return '标准答案（任一）：' + blank.Answers.join(' ／ ') + (blank.Synonyms.length ? '；预设同义答案：' + blank.Synonyms.join(' ／ ') : '');
  }

  function persist() {
    if (!store || !state) return Promise.resolve(false);
    return store.save(state).then(function () { return true; }, function (error) { showNotice('未能保存：' + errorText(error) + ' 请在“管理题库”备份数据。', true); return false; });
  }
  function applyDisplay() {
    document.documentElement.className = state.Dark ? 'dark' : '';
    document.documentElement.style.fontSize = (16 * state.Zoom) + 'px';
    byId('theme-button').textContent = state.Dark ? '浅色' : '深色';
    document.querySelector('meta[name="theme-color"]').setAttribute('content', state.Dark ? '#10141b' : '#0b57d0');
  }
  function checked(flag) { return flag ? ' checked' : ''; }
  function settings() {
    return '<div class="settings" aria-label="答题选项"><label class="check-label"><input type="checkbox" id="allow-previous" data-setting="AllowPreviousQuestion"' + checked(state.AllowPreviousQuestion) + '>可以返回上一题</label><label class="check-label"><input type="checkbox" id="immediate-score" data-setting="ImmediateScoring"' + checked(state.ImmediateScoring) + '>立即评分</label><label class="check-label"><input type="checkbox" id="show-answers" data-setting="ShowAnswers"' + checked(state.ShowAnswers) + '>显示答案</label></div><p class="settings-hint">「可以返回上一题」和「立即评分」只能选一个；勾选一个，另一个会自动取消。</p>';
  }
  function pendingItems() { return C.pendingItems(state); }
  function pendingCount() { return pendingItems().length; }
  function restoreScroll(x, y) {
    // Clamp after the new DOM is in place. A delayed callback could override a swipe.
    var root = document.scrollingElement || document.documentElement;
    var limit = Math.max(0, root.scrollHeight - root.clientHeight);
    window.scrollTo(x, Math.max(0, Math.min(y, limit)));
  }
  var lastSession = '', lastIndex = -1, lastCount = 0, transition = null;
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function animateView(previous) {
    var session = view === 'quiz' ? state.Active.SessionId : '';
    var index = session ? C.displayedIndex(state.Active) : -1;
    var sameQuiz = session && lastSession === session;
    var changed = previous !== view || session !== lastSession || index !== lastIndex;
    // Filters and pagination replace lists without a route change.
    if (view === 'wrong' || view === 'history' || view === 'manage' || view === 'bank-detail') changed = true;
    var offset = index > lastIndex ? 8 : -8;
    var count = session ? state.Active.Attempts.length : 0;
    if (sameQuiz && count > lastCount && !reducedMotion.matches) {
      var bar = app.querySelector('.progress > span');
      if (bar && bar.animate) bar.animate([{transform:'scaleX(' + lastCount / count + ')'}, {transform:'scaleX(1)'}],
        {duration:240, easing:'ease-out'});
    }
    lastCount = count;
    lastSession = session;
    lastIndex = index;
    if (!changed || !app.animate || reducedMotion.matches) return;
    // Never queue transitions behind rapid navigation or wait to accept input.
    if (transition) transition.cancel();
    var from = sameQuiz ? 'translateX(' + offset + 'px)' : 'translateY(6px)';
    transition = app.animate([{opacity:0.72, transform:from}, {opacity:1, transform:'none'}],
      {duration:sameQuiz ? 165 : 210, easing:'cubic-bezier(.2,.75,.25,1)'});
  }
  function show(name, keepScroll) {
    if (!state) return;
    if (view === 'editor' && name !== 'editor') {
      if (editorDirty()) return discardChanges(function () { show(name, keepScroll); });
      editor = null;
    }
    if (view === 'quiz' && app.querySelector('.board')) ui.boardOpen = app.querySelector('.board').open;
    var preserve = keepScroll || (view === 'quiz' && name === 'quiz');
    var left = window.pageXOffset, top = window.pageYOffset;
    var previous = view;
    view = name;
    if (name === 'bank-picker') renderBankPicker();
    else if (name === 'settings') renderSettings();
    else if (name === 'quiz') renderQuiz();
    else if (name === 'result') renderResult();
    else if (name === 'wrong') renderWrongs();
    else if (name === 'manage') renderManage();
    else if (name === 'bank-detail') renderBankDetail();
    else if (name === 'editor') renderEditor();
    else if (name === 'ai') renderAI();
    else if (name === 'pending') renderPending();
    else if (name === 'history') renderHistory();
    else { view = 'home'; renderHome(); }
    if (view !== name) return;
    if (preserve) restoreScroll(left, top);
    else window.scrollTo(0, 0);
    animateView(previous);
  }

  function aiProblem() {
    if (!AI || !AI.hasKey()) return '本页还没有填写 API Key。可在“AI 阅卷设置”填写，或手动复核。';
    if (!isOnline()) return '现在没有网络。答案已经保存好，联网后再来点“批量 AI 阅卷”。';
    return '';
  }
  function aiConfigSummary() {
    if (!AI || !AI.hasKey()) return '本地判分' + (pendingCount() ? '（有 ' + pendingCount() + ' 个空等你确认）' : '');
    return 'AI 阅卷已开启（Key 只在本页有效）';
  }

  function renderSettings() {
    var bank = selectedBank();
    if (bank && (!ui.end || ui.bank !== bank.Id)) initRange(bank);
    app.innerHTML = '<section class="card"><div class="card-title"><h1>设置</h1>' + button('完成', 'home', true) + '</div>' +
      '<h2>答题方式</h2>' + settings() +
      '<h2>考试范围</h2><p class="muted">' + esc(bank ? bank.Name + ' · 共 ' + bank.Questions.length + ' 题' : '请先导入题库') + '</p>' +
      '<div class="range"><div class="field"><label for="range-start">起始题号</label><input id="range-start" type="number" min="1" max="' + (bank ? bank.Questions.length : 1) + '" step="1" inputmode="numeric" value="' + esc(ui.start) + '"' + (bank ? '' : ' disabled') + '></div>' +
      '<div class="field"><label for="range-end">结束题号</label><input id="range-end" type="number" min="1" max="' + (bank ? bank.Questions.length : 1) + '" step="1" inputmode="numeric" value="' + esc(ui.end || '') + '"' + (bank ? '' : ' disabled') + '></div></div>' +
      '<div class="actions">' + button('题库管理','manage',true) + button('AI 阅卷设置','ai',false) + '</div></section>';
  }
  function rememberRange() {
    if (!ui.bank) return;
    if (!state.Ranges) state.Ranges = {};
    state.Ranges[ui.bank] = [Number(ui.start), Number(ui.end)];
    persist();
  }
  function initRange(bank) {
    var range = state.Ranges && state.Ranges[bank.Id];
    ui.bank = bank.Id; ui.start = 1; ui.end = bank.Questions.length;
    if (Array.isArray(range) && range[0] > 0 && range[0] <= range[1] && range[1] <= ui.end) {
      ui.start = range[0]; ui.end = range[1];
    }
  }
  function checkUpdate(confirmed) {
    if (aiRunning) { showNotice('请等本轮 AI 阅卷结束再刷新。', true); return; }
    if (!navigator.onLine) { showNotice('当前离线，请联网后再检查更新。', true); return; }
    if (!confirmed) return ask('重新下载网页资源并刷新？题库、作答和成绩会保留，当前页面的 API Key 需重新填写。', '刷新页面', function () { checkUpdate(true); });
    working = true;
    var control = app.querySelector('[data-act="check-update"]');
    control.disabled = true; control.textContent = '正在更新…';
    function refreshShell(worker) {
      return new Promise(function (resolve, reject) {
        var channel = new MessageChannel();
        var timer = setTimeout(function () {
          channel.port1.close();
          reject(new Error('更新超时，请关闭本站其他标签页后重试。'));
        }, 45000);
        channel.port1.onmessage = function (event) {
          clearTimeout(timer);
          channel.port1.close();
          if (event.data === 'ready') resolve();
          else reject(new Error('下载资源失败，保留原有离线版本。'));
        };
        worker.postMessage('refresh-shell', [channel.port2]);
      });
    }
    function refreshRegistration(registration) {
      if (!registration || registration.scope !== new URL('./',location.href).href) return;
      return registration.update().then(function () {
        var worker = registration.installing || registration.waiting;
        if (!worker) return refreshShell(registration.active);
        // The new worker installs a complete shell before accepting activation.
        return new Promise(function (resolve, reject) {
          function changed() {
            if (worker.state === 'installed') worker.postMessage('activate-shell');
            if (worker.state === 'activated' || worker.state === 'redundant') {
              worker.removeEventListener('statechange', changed);
              if (worker.state === 'activated') resolve();
              else reject(new Error('新版资源不完整，请稍后重试。'));
            }
          }
          worker.addEventListener('statechange', changed);
          changed();
        });
      });
    }
    persist().then(function (saved) {
      if (!saved) throw new Error('进度未能保存，已取消刷新。');
      return fetch('./index.html', {cache:'reload'}).then(function (response) {
        if (!response.ok) throw new Error('无法读取新版首页。');
        if (!navigator.serviceWorker) return;
        return navigator.serviceWorker.getRegistration('./').then(refreshRegistration);
      });
    }).then(function () {
      working = false;
      window.location.reload();
    }).catch(function (error) {
      working = false; control.disabled = false; control.textContent = '检查更新';
      showNotice('更新失败：' + errorText(error), true);
    });
  }

  // Details keeps native keyboard/touch behavior. Animate the contents every
  // time they become visible, even when reopening the same guide.
  document.addEventListener('toggle', function (event) {
    var guide = event.target;
    if (guide.id !== 'starter' || !guide.open || !guide.animate || reducedMotion.matches) return;
    var content = guide.querySelector('.starter-content');
    content.animate([
      {height:'0px', opacity:0, transform:'translateY(-5px)'},
      {height:content.scrollHeight + 'px', opacity:1, transform:'translateY(0)'}
    ], {duration:260, easing:'cubic-bezier(.2,.7,.28,1)'});
  }, true);
  function beginnerGuide() {
    return '<details class="starter" id="starter"><summary>新手指引</summary><div class="starter-content">' +
      '<ol><li><strong>选题库</strong>　点「选择题库」试用内置题库，或点击「导入题库」选择 XML 或 CSV 文件。</li>' +
      '<li><strong>开始练习</strong>　点击「开始答题」顺序作答，或点击「随机考试」指定抽题数量。设置中可调整题号范围和评分方式。</li>' +
      '<li><strong>切换题目</strong>　提交前可在答题卡中跳题、标记。选「保存并返回」后，下次从首页继续。</li>' +
      '<li><strong>复习错题</strong>　交卷后打开错题本，按次数筛选，重练或导出 XML。换设备前请先在设置的题库管理中备份。</li></ol>' +
      '<div class="actions">' + button('知道了', 'guide-done', true) + '<a href="help.html" class="button">查看完整帮助</a></div></div></details>';
  }
  function renderBankPicker() {
    var selected = selectedBank();
    app.innerHTML = '<section class="card"><div class="card-title"><h1>选择题库</h1>' +
      button('取消', 'home', false) + '</div>' +
      '<fieldset class="bank-list"><legend>本轮使用的题库（单选）</legend>' +
      state.Banks.map(function (bank) {
        return '<label class="bank-row"><input type="checkbox" name="practice-bank" value="' + esc(bank.Id) + '"' +
          checked(selected && selected.Id === bank.Id) + '><span>' + esc(bank.Name) +
          '</span><small>' + bank.Questions.length + ' 题</small></label>';
      }).join('') + '</fieldset><div class="actions">' + button('确认选择', 'confirm-bank', true) + '</div></section>';
  }
  function renderHome() {
    var bank = selectedBank(), s = state.Active, pending = pendingCount();
    if (bank && (!ui.end || ui.bank !== bank.Id)) initRange(bank);

    var resume = s && activeBank() ? button(!s.Completed || s.FeedbackPending ? '继续上次进度' : '查看上次成绩', !s.Completed || s.FeedbackPending ? 'resume' : 'result', false) : '';
    app.innerHTML = '<section class="card"><div class="card-title"><h1>练习首页</h1><div class="home-tools">' + button('设置', 'settings', false) +
      button('检查更新', 'check-update', false) + '</div></div>' + beginnerGuide() +
      '<div class="field"><span>当前题库</span><button type="button" id="bank-picker" data-act="pick-bank"' +
      (bank ? '' : ' disabled') + '><span>' + (bank ? esc(bank.Name) + ' · ' + bank.Questions.length + ' 题' : '请先导入题库') +
      '</span><strong>选择题库 ›</strong></button></div>' +
      '<button type="button" class="upload" data-act="import" title="选择 CSV 或 XML 文件，或拖入窗口">＋ 导入题库（CSV / XML）</button>' +
      '<div class="settings"><label class="check-label"><input type="checkbox" data-setting="ShuffleOptions" id="shuffle-options"' + checked(state.ShuffleOptions) + '>随机选项</label></div>' +
      '<p class="range-hint">' + (bank ? '本轮范围　' + esc(ui.start) + '–' + esc(ui.end) + ' 题' : '请先导入 CSV 或 XML 题库') + '</p>' +
      '<div class="actions">' + button('开始答题 →', 'start', true, bank ? '' : ' disabled') + button('随机考试', 'exam', false, bank ? '' : ' disabled') + resume + '</div>' +
      '<div class="home-quick">' + button('待批阅' + (pending ? ' (' + pending + ' 空)' : ''), 'pending', pending > 0) + button('历史成绩', 'history', false) + '</div>' +
      '<p class="small muted home-ai">' + esc(aiConfigSummary()) + '</p></section>' +
      '<div class="stats-grid"><section class="card stat-card"><p class="stat-label">本机题库</p><p class="stat-number">' + state.Banks.length + ' 个题库 / ' + state.Banks.reduce(function (sum, b) { return sum + b.Questions.length; }, 0) + ' 题</p></section>' +
      '<section class="card stat-card"><p class="stat-label">累计错题</p><p class="stat-number">' + state.Wrongs.length + ' 题 / ' + sumWrong() + ' 次</p><button type="button" class="text-button" data-act="wrong">查看错题本 →</button></section></div>';
  }

  function optionLabel(q, session, option, index) {
    return session && session.ShuffledOptionIds && session.ShuffledOptionIds[q.Id] ? String.fromCharCode(65 + index) : option.Id;
  }
  function answers(q, ids, session) { return C.displayOptions(q, session).map(function (o, index) {
    return ids.indexOf(o.Id) < 0 ? '' : optionLabel(q, session, o, index);
  }).filter(Boolean).join('、'); }
  function fillValuesFor(q, values) {
    var output = [], i;
    for (i = 0; i < q.Blanks.length; i++) output.push(values && typeof values[i] === 'string' ? values[i] : '');
    return output;
  }
  function allFilled(q, values) {
    if (q.NVFill) return true;
    var list = fillValuesFor(q, values);
    for (var i = 0; i < list.length; i++) if (!trim(list[i])) return false;
    return list.length > 0;
  }
  function fillStem(q, values, disabled) {
    var positions = [], text = q.Text, last = 0, html = '';
    q.Blanks.forEach(function (blank, index) {
      var token = '[[' + blank.Id + ']]', position = text.indexOf(token);
      if (!q.NVFill && position >= 0) positions.push({ position: position, index: index, token: token });
    });
    if (!positions.length && q.Blanks.length === 1) {
      positions.push({ position: text.length, index: 0, token: '' });
    }
    positions.sort(function (a, b) { return a.position - b.position; });
    positions.forEach(function (item) {
      html += esc(text.slice(last, item.position));
      if (!item.token) html += '<br>';
      html += '<span class="blank-wrap"><input type="text" class="fill-input" data-fill-index="' + item.index + '" value="' + esc(values[item.index] || '') + '" maxlength="4000" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="text" enterkeyhint="done" aria-label="第 ' + (item.index + 1) + ' 空' + (disabled ? '（已提交）' : '') + '" placeholder="第 ' + (item.index + 1) + ' 空"' + (disabled ? ' disabled' : '') + '></span>';
      last = item.position + item.token.length;
    });
    html += esc(text.slice(last));
    return html;
  }
  function acceptedAnswersHtml(blank) {
    var output = '<span class="accepted-label">标准答案（任一）：</span><span class="accepted-value">' + esc(blank.Answers.join(' ／ ')) + '</span>';
    if (blank.Synonyms.length) output += '<br><span class="accepted-label">预设同义答案：</span><span class="accepted-value">' + esc(blank.Synonyms.join(' ／ ')) + '</span>';
    return output;
  }
  function averageBlankStatus(question, attempt) {
    var pending = attempt.Blanks.filter(function (b) { return b.Status === 'pending'; }).length;
    var review = attempt.Blanks.filter(function (b) { return b.Status === 'review'; }).length;
    return { pending: pending, review: review };
  }
  function blankResultRows(q, blanks, includeRequirement) {
    return blanks.map(function (result, index) {
      var blank = q.Blanks.filter(function (b) { return b.Id === result.BlankId; })[0] || q.Blanks[index];
      var suggestion = '';
      if (result.SuggestedStatus && result.SuggestedStatus !== 'review' && !(result.Status === 'correct' || result.Status === 'partially_correct' || result.Status === 'incorrect')) {
        suggestion = '<p class="blank-reason ai-suggestion">AI 建议：' + esc(statusLabel(result.SuggestedStatus) + ' · ' + fm(result.SuggestedScore) + ' / ' + fm(result.MaxScore) + ' 分，需人工确认。') + '</p>';
      }
      var judgeMethod = result.ByAI ? 'AI 判分' : methodLabel(result.Method), judgeReason = result.Reason || '', judgeText = '';
      if (judgeMethod && judgeReason && judgeReason.indexOf(judgeMethod) < 0) judgeText = judgeMethod + '：' + judgeReason;
      else judgeText = judgeReason || judgeMethod;
      return '<div class="blank-result ' + statusClass(result.Status) + '">' +
        '<p class="blank-result-head"><strong>第 ' + (index + 1) + ' 空</strong> <span class="status-badge ' + statusClass(result.Status) + '">' + esc(statusLabel(result.Status)) + '</span> <span class="blank-score">' + fm(result.Score) + ' / ' + fm(result.MaxScore) + ' 分</span></p>' +
        '<p class="blank-answer"><span class="accepted-label">你的作答：</span><span class="answer-value">' + (result.Answer ? esc(result.Answer) : '<span class="muted">（空）</span>') + '</span></p>' +
        '<p class="blank-answer">' + acceptedAnswersHtml(blank) + '</p>' +
        (includeRequirement && blank.Requirement ? '<p class="blank-reason"><span class="accepted-label">判分要求：</span>' + esc(blank.Requirement) + '</p>' : '') +
        (judgeText ? '<p class="blank-reason"><span class="accepted-label">判分依据：</span>' + esc(judgeText) + '</p>' : '') +
        (typeof result.Confidence === 'number' ? '<p class="blank-reason">' + (result.ByAI ? 'AI 判定' : '本地判定') + ' · 置信度 ' + fm(100 * result.Confidence) + '%</p>' : '') +
        suggestion + '</div>';
    }).join('');
  }
  function fillFeedback(q, attempt) {
    var counts = averageBlankStatus(q, attempt), title, cls;
    if (attempt.Status === 'correct') { title = '回答正确 · ' + fm(attempt.MaxScore) + ' 分'; cls = 'correct'; }
    else if (attempt.Status === 'partially_correct') { title = '部分正确 · ' + fm(attempt.Score) + ' / ' + fm(attempt.MaxScore) + ' 分'; cls = 'incorrect partial'; }
    else if (attempt.Status === 'incorrect') { title = '回答错误 · 0 / ' + fm(attempt.MaxScore) + ' 分'; cls = 'incorrect'; }
    else {
      cls = attempt.Status === 'review' ? 'review' : 'pending';
      title = '已保存作答 · 已判 ' + fm(attempt.Score) + ' / ' + fm(attempt.MaxScore) + ' 分';
      if (counts.pending || counts.review) title += ' · ' + (counts.pending + counts.review) + ' 空待' + (attempt.Status === 'review' ? '复核' : '批阅');
    }
    return '<div class="feedback ' + cls + '" role="status"><p class="feedback-title">' + esc(title) + '</p>' +
      '<p class="small">本题满分 ' + fm(attempt.MaxScore) + ' 分；已判分 ' + fm(attempt.Score) + ' 分。待批阅或待复核的空暂不计入成绩和错题次数。</p>' +
      blankResultRows(q, attempt.Blanks, true) +
      (q.Explanation ? '<p class="explanation">' + esc(q.Explanation) + '</p>' : '') + '</div>';
  }
  function choiceFeedback(q, attempt, chosen) {
    return '<div class="feedback ' + (attempt.Correct ? 'correct' : 'incorrect') + '" role="status"><p class="feedback-title">' + (attempt.Correct ? '回答正确 · 1 分' : '回答错误 · 0 分') + '</p><p class="small">累计得分 ' + fm(C.score(state.Active)) + ' / ' + fm(C.maxScore(activeBank(), state.Active)) + ' 分</p><p class="small">你的选择：' + esc(answers(q, chosen, state.Active)) + '　正确答案：' + esc(answers(q, q.Answers, state.Active)) + '</p>' + (q.Explanation ? '<p class="explanation">' + esc(q.Explanation) + '</p>' : '') + '</div>';
  }
  function answerPanel(q, session) {
    if (isFill(q)) {
      return '<div class="answer-panel"><p class="answer">参考答案</p>' + q.Blanks.map(function (blank, index) {
        return '<div class="blank-answer-panel"><p class="small"><strong>第 ' + (index + 1) + ' 空</strong> · ' + (q.NVFill ? '本地匹配与 AI 复核' : esc(modeLabel(blank.Mode))) + ' · ' + fm(blank.Score) + ' 分</p><p>' + acceptedAnswersHtml(blank) + '</p>' + (blank.Requirement ? '<p class="small muted">要求：' + esc(blank.Requirement) + '</p>' : '') + '</div>';
      }).join('') + (q.Explanation ? '<p class="explanation">' + esc(q.Explanation) + '</p>' : '') + '</div>';
    }
    return '<div class="answer-panel"><p class="answer">正确答案：' + esc(answers(q, q.Answers, session)) + '</p>' + (q.Explanation ? '<p class="explanation">' + esc(q.Explanation) + '</p>' : '') + '</div>';
  }
  function board(s) {
    var submitted = Object.create(null), marked = Object.create(null), current = C.displayedIndex(s);
    s.Attempts.forEach(function (a) { submitted[a.QuestionId] = true; });
    s.MarkedQuestionIds.forEach(function (id) { marked[id] = true; });
    return '<details class="board"' + (ui.boardOpen ? ' open' : '') + '><summary>答题卡　' +
      '<span class="todo">未完成 ' + (s.QuestionIds.length - s.Attempts.length) + '</span>　<span class="done">已完成 ' +
      s.Attempts.length + '</span>　<span class="flagged">已标记 ' + s.MarkedQuestionIds.length + '</span></summary>' +
      '<div class="numbers">' + s.QuestionIds.map(function (id, index) {
        var label = marked[id] ? '已标记' : submitted[id] ? '已完成' : '未完成';
        return '<button type="button" class="' + (marked[id] ? 'flagged' : submitted[id] ? 'done' : 'todo') +
          '" aria-label="第 ' + (index + 1) + ' 题，' + label + '" data-act="jump" data-index="' + index + '"' +
          (index === current ? ' aria-current="step"' : '') + (s.FeedbackPending ? ' disabled' : '') + '>' + (index + 1) + '</button>';
      }).join('') + '</div></details>';
  }
  function renderQuiz() {
    var s = state.Active, bank = activeBank();
    if (!s || !bank) { show('home'); return; }
    if (s.Completed && !s.FeedbackPending) { show('result'); return; }
    var reviewing = C.isReviewing(s), pending = s.FeedbackPending;
    var q = C.displayed(bank, s), attempt = C.displayedAttempt(s);
    var showAttempt = reviewing || pending;
    var reveal = showAttempt && (pending || state.ImmediateScoring || state.ShowAnswers);
    var chosen = showAttempt ? attempt.Selected : s.Draft, number = C.displayedIndex(s) + 1, fill = isFill(q);
    var fillValues = fill ? (showAttempt ? attempt.Blanks.map(function (b) { return b.Answer; }) : fillValuesFor(q, s.Draft)) : [];
    var readyToSubmit = fill ? allFilled(q, fillValues) : !!(chosen && chosen.length);
    var options = '';
    if (!fill) {
      options = C.displayOptions(q, s).map(function (o, index) {
        var picked = chosen.indexOf(o.Id) >= 0, correct = q.Answers.indexOf(o.Id) >= 0;
        var cls = 'option' + (picked ? ' selected' : '') + (reveal && correct ? ' correct-option' : '') + (reveal && picked && !correct ? ' wrong-option' : '');
        var mark = q.Answers.length > 1 ? (picked ? '☑' : '□') : (picked ? '●' : '○');
        return '<button type="button" class="' + cls + '" data-act="option" data-id="' + esc(o.Id) + '" aria-pressed="' + picked + '"' + (showAttempt ? ' disabled' : '') + '><span class="mark" aria-hidden="true">' + mark + '</span><span>' + esc(optionLabel(q, s, o, index)) + '. ' + esc(o.Text) + (reveal && correct ? ' ✓' : (reveal && picked && !correct ? ' ×' : '')) + '</span></button>';
      }).join('');
    }
    var questionHtml = fill ? '<div class="question-text fill-question" role="group" aria-label="填空题干">' + fillStem(q, fillValues, showAttempt) + '</div>' : '<h3 class="question-text">' + esc(q.Text) + '</h3>';
    var feedback = reveal ? (fill ? fillFeedback(q, attempt) : choiceFeedback(q, attempt, chosen)) : (state.ShowAnswers ? answerPanel(q, s) : '');
    var banner = reviewing ? '<div class="review-banner" role="status"><strong>正在看第 ' + number + ' 题</strong><span>这题已经答过，答案不能修改。可通过答题卡切换题目。</span></div>' : '';
    var submitText = pending ? (s.Completed ? '查看成绩 →' : '下一题 →') : (state.ImmediateScoring ? '提交答案' : (s.Attempts.length + 1 === s.QuestionIds.length ? '完成并结算 →' : '提交并下一题 →'));
    var marked = s.MarkedQuestionIds.indexOf(q.Id) >= 0;
    var actions = button(marked ? '★ 取消标记' : '☆ 标记', 'mark', false, ' aria-pressed="' + marked + '"');
    if (!showAttempt && s.Attempts.length + 1 < s.QuestionIds.length) actions += button('跳过', 'skip', false);
    if (state.AllowPreviousQuestion && !state.ImmediateScoring) actions += button('← 上一题', 'previous', false, (C.canGoPrevious(s) && !pending) ? '' : ' disabled');
    if (reviewing) {
      actions += button('下一道未答题 →', 'next-review', true) + button('保存并返回', 'pause', false) + button('提前交卷', 'finish', false);
    } else {
      actions += button('保存并返回', 'pause', false) + button('提前交卷', 'finish', false) + button(submitText, pending ? 'next' : 'submit', true, !pending && !readyToSubmit ? ' disabled' : '');
    }
    app.innerHTML = '<section class="card"><p class="quiz-meta">' + esc(s.Mode + ' / ' + bank.Name) + '</p><div class="quiz-heading"><h2>第 ' + number + ' 题 / ' + s.QuestionIds.length + '</h2><span class="badge">' + esc(questionBadge(q)) + '</span></div>' +
      '<div class="progress" role="progressbar" aria-label="已提交题数" aria-valuemin="0" aria-valuemax="' + s.QuestionIds.length + '" aria-valuenow="' + s.Attempts.length + '"><span style="width:' + (100 * s.Attempts.length / s.QuestionIds.length).toFixed(2) + '%"></span></div>' +
      board(s) + banner + questionHtml + (fill ? '' : '<div id="options">' + options + '</div>') + feedback +
      '<div class="actions">' + actions + '</div></section><p class="quiz-footer">原题号 ' + q.Number + ' · 已提交 ' + s.Attempts.length + ' 题' + (state.ImmediateScoring || state.ShowAnswers ? ' · 累计得分 ' + fm(C.score(s)) + ' / ' + fm(C.maxScore(bank, s)) + ' 分' : '') + '</p>';
  }
  function reviewAttempt(q, attempt, meta, session) {
    var fill = isFill(q);
    var body = fill ? '<p class="review-summary-line">本题 ' + fm(attempt.Score) + ' / ' + fm(attempt.MaxScore) + ' 分 · ' + esc(statusLabel(attempt.Status)) + '</p>' + blankResultRows(q, attempt.Blanks, true) : C.displayOptions(q, session).map(function (o, index) {
      var correct = q.Answers.indexOf(o.Id) >= 0, picked = attempt.Selected.indexOf(o.Id) >= 0;
      return '<p class="review-option' + (correct ? ' success-text' : (picked ? ' error-text' : ' muted')) + '">' + esc(optionLabel(q, session, o, index) + '. ' + o.Text) + (correct ? ' ✓' : (picked ? ' ×' : '')) + '</p>';
    }).join('') + '<p class="error-text">你的选择：' + esc(answers(q, attempt.Selected, session)) + '</p><p class="success-text">正确答案：' + esc(answers(q, q.Answers, session)) + '</p>';
    return '<details class="review"><summary><span class="review-meta">' + esc(meta) + '</span>' + esc(displayStem(q)) + '</summary><div class="review-body">' + body + (q.Explanation ? '<p class="explanation muted">' + esc(q.Explanation) + '</p>' : '') + '</div></details>';
  }
  function statsLine(stats) {
    return '答对 ' + stats.correct + ' 题 · 部分正确 ' + stats.partial + ' 题 · 错误 ' + stats.incorrect + ' 题 · 待批阅/复核 ' + stats.pending + ' 题 · 未答 ' + stats.unanswered + ' 题';
  }
  function summaryPanel(bank, session) {
    var stats = C.sessionStats(bank, session);
    return '<div class="result-summary"><p class="score">' + fm(stats.score) + '<small> / ' + fm(stats.maxScore) + ' 分</small></p><p class="result-stats">' + esc(statsLine(stats)) + '</p>' +
      (stats.pending ? '<p class="small locked-note">待批阅或待复核的题目暂不计入得分与错题次数；批阅完成后会自动更新成绩。</p>' : '') +
      (stats.unanswered ? '<p class="small muted">未作答题不计分，也不增加错题次数。</p>' : '') + '</div>';
  }
  function renderResult() {
    var s = state.Active, bank = activeBank();
    if (!s || !bank) { show('home'); return; }
    if (s.FeedbackPending) { show('quiz'); return; }
    if (!s.Completed) { show('quiz'); return; }
    var stats = C.sessionStats(bank, s);
    var wrongs = s.Attempts.filter(function (a) { return a.Status === 'partially_correct' || a.Status === 'incorrect'; });
    var pending = s.Attempts.filter(function (a) { return a.Status === 'pending' || a.Status === 'review'; });
    app.innerHTML = '<section class="card"><div class="card-title"><h1>答题结算</h1></div><p class="quiz-meta">' + esc(s.Mode + ' / ' + bank.Name) + '</p>' + summaryPanel(bank, s) +
      '<div class="actions">' + button('返回首页', 'home', true) + (wrongs.length ? button('重练本次错题', 'retry-result', false) : '') + button('查看错题本', 'wrong-current', false) + (pending.length ? button('去待批阅', 'pending', false) : '') + '</div>' +
      (wrongs.length ? '<h2 class="section-title">本次错题回顾</h2>' + wrongs.map(function (a) {
        var q = bank.Questions.filter(function (x) { return x.Id === a.QuestionId; })[0];
        var record = state.Wrongs.filter(function (w) { return w.BankId === bank.Id && w.QuestionId === q.Id; })[0];
        return q ? reviewAttempt(q, a, '原题号 ' + q.Number + ' · 累计答错 ' + (record ? record.Count : 1) + ' 次', s) : '';
      }).join('') : '') +
      (pending.length ? '<h2 class="section-title">待批阅 / 待复核</h2>' + pending.map(function (a) {
        var q = bank.Questions.filter(function (x) { return x.Id === a.QuestionId; })[0];
        return q ? reviewAttempt(q, a, '原题号 ' + q.Number + ' · ' + statusLabel(a.Status), s) : '';
      }).join('') : '') +
      (!wrongs.length && !pending.length ? '<p class="success-text section-title">' + (stats.unanswered ? '已提交的题目均答对。' : '本次全部答对。') + '</p>' : '') + '</section>';
  }
  function filteredWrongs() {
    return state.Wrongs.filter(function (w) { return w.Count >= ui.minimum && (!ui.bankFilter || w.BankId === ui.bankFilter); }).sort(function (a, b) { return b.Count - a.Count || (a.LastAt > b.LastAt ? -1 : 1); });
  }
  function exportWrongs() {
    var list = filteredWrongs(), banks = Object.create(null);
    if (!list.length) throw new Error('当前筛选范围没有错题。');
    // The same question ID may occur in more than one bank. Preserve the filtered order.
    var questions = list.map(function (record) {
      if (!banks[record.BankId]) {
        var bank = bankById(record.BankId), index = Object.create(null);
        if (!bank) throw new Error('找不到错题所属题库。');
        bank.Questions.forEach(function (question) { index[question.Id] = question; });
        banks[record.BankId] = index;
      }
      var question = banks[record.BankId][record.QuestionId];
      if (!question) throw new Error('找不到错题原题，请重新打开错题本。');
      return question;
    });
    var name = (ui.bankFilter ? bankById(ui.bankFilter).Name + '-' : '') + '错题本-' + questions.length + '题';
    var xml = C.currentXml({ Name: name, Questions: questions });
    download(safeName(name) + '.xml', xml, 'application/xml;charset=utf-8');
  }
  function renderWrongs() {
    var list = filteredWrongs(), size = 30;
    ui.wrongPage = Math.max(0, Math.min(ui.wrongPage, Math.max(0, Math.ceil(list.length / size) - 1)));
    app.innerHTML = '<section class="card"><div class="card-title"><h1>我的错题本</h1>' + button('返回首页', 'home', false) + '</div><p class="stat-number">共 ' + state.Wrongs.length + ' 道错题 / 累计答错 ' + sumWrong() + ' 次</p>' +
      '<div class="range section-title"><div class="field"><label for="wrong-bank">题库筛选</label><select id="wrong-bank"><option value="">全部题库</option>' + state.Banks.map(function (b) { return '<option value="' + esc(b.Id) + '"' + (ui.bankFilter === b.Id ? ' selected' : '') + '>' + esc(b.Name) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="wrong-minimum">至少答错次数</label><input id="wrong-minimum" type="number" min="1" step="1" inputmode="numeric" value="' + ui.minimum + '"></div></div>' +
      '<div class="actions">' + button('筛选', 'filter', true) +
      button('导出错题到xml', 'export-wrongs', false, list.length ? '' : ' disabled') + (list.length && (ui.bankFilter || state.Banks.length === 1) ? button('重练筛选错题', 'retry-filter', false) : '') + '</div><p class="small muted section-title">当前筛选 ' + list.length + ' 题 · 按答错次数排序 · 部分正确也计入错题</p>' +
      list.slice(ui.wrongPage * size, (ui.wrongPage + 1) * size).map(function (w) {
        var b = bankById(w.BankId), q = b && b.Questions.filter(function (x) { return x.Id === w.QuestionId; })[0];
        if (!q) return '';
        var date = dateText(w.LastAt), attempt = w.LastAttempt || { Selected: w.LastSelected, Blanks: [], Status: 'incorrect', Score: 0, MaxScore: q.MaxScore || 1, Correct: false };
        var ids = ' data-bank-id="' + esc(w.BankId) + '" data-question-id="' + esc(w.QuestionId) + '"';
        return '<div class="wrong-entry">' + reviewAttempt(q, attempt, '答错 ' + w.Count + ' 次 · ' + b.Name + ' · 第 ' + q.Number + ' 题' + (date ? ' · ' + date : '')) +
          button('移除错题', 'remove-wrong', false, ids + ' class="danger"') + '</div>';
      }).join('') + (!list.length ? '<p class="muted">暂无符合条件的错题。</p>' : '') +
      (list.length > size ? '<div class="actions pager">' + button('上一页', 'wrong-prev', false, ui.wrongPage ? '' : ' disabled') + '<span>' + (ui.wrongPage + 1) + ' / ' + Math.ceil(list.length / size) + '</span>' + button('下一页', 'wrong-next', false, (ui.wrongPage + 1) * size < list.length ? '' : ' disabled') + '</div>' : '') + '</section>';
  }
  function removeWrong(element, confirmed) {
    var bankId = element.getAttribute('data-bank-id'), questionId = element.getAttribute('data-question-id');
    if (!confirmed) return ask('从错题本移除这道题及其累计答错次数？题库和历史成绩会保留。', '移除错题', function () { removeWrong(element, true); });
    if (store.kind === 'memory') { showNotice('当前浏览器无法持久保存，未移除错题。', true); return; }
    if (aiRunning) { showNotice('AI 正在更新错题记录，请等阅卷结束后再移除。', true); return; }
    var candidate = copyState();
    if (!C.removeWrong(candidate, bankId, questionId)) { showNotice('没有找到这条错题记录。', true); return; }
    commitCandidate(candidate, function () {
      show('wrong', true);
      showNotice('已移除错题。');
    });
  }
  function questionMatches(q, query) {
    if (String(q.Number).indexOf(query) >= 0 || q.Text.toLowerCase().indexOf(query) >= 0 || q.Explanation.toLowerCase().indexOf(query) >= 0) return true;
    if (q.Options.some(function (o) { return o.Text.toLowerCase().indexOf(query) >= 0; })) return true;
    return (q.Blanks || []).some(function (b) { return b.Answers.concat(b.Synonyms, [b.Requirement, b.Id]).some(function (text) { return String(text).toLowerCase().indexOf(query) >= 0; }); });
  }
  function questionDetailBody(q) {
    if (isFill(q)) {
      return '<p class="small muted">每空分别判分；同义答案和判分要求一并保存。</p>' + q.Blanks.map(function (b, i) {
        return '<p class="review-option"><strong>第 ' + (i + 1) + ' 空</strong> · ' + (q.NVFill ? '本地匹配与 AI 复核' : esc(modeLabel(b.Mode))) + ' · ' + fm(b.Score) + ' 分</p><p class="muted">' + acceptedAnswersHtml(b) + '</p>' + (b.Requirement ? '<p class="small muted">要求：' + esc(b.Requirement) + '</p>' : '');
      }).join('') + (q.Explanation ? '<p class="explanation muted">' + esc(q.Explanation) + '</p>' : '');
    }
    return q.Options.map(function (o) { var correct = q.Answers.indexOf(o.Id) >= 0; return '<p class="review-option' + (correct ? ' success-text' : ' muted') + '">' + esc(o.Id + '. ' + o.Text) + (correct ? ' ✓' : '') + '</p>'; }).join('') + '<p class="success-text">正确答案：' + esc(answers(q, q.Answers)) + '</p>' + (q.Explanation ? '<p class="explanation muted">' + esc(q.Explanation) + '</p>' : '');
  }
  function renderManage() {
    var query = ui.manageQuery.toLowerCase(), banks = state.Banks.filter(function (b) {
      return !query || b.Name.toLowerCase().indexOf(query) >= 0 || b.Questions.some(function (q) { return questionMatches(q, query); });
    });
    app.innerHTML = '<section class="card"><div class="card-title"><h1>题库管理</h1>' + button('返回设置', 'settings', false) + '</div><div class="actions manage-tools">' + button('新建题库', 'new-bank', true) + button('导入 CSV / XML', 'import', false) + button('备份全部数据', 'backup', false) + button('恢复数据备份', 'restore', false) + '</div>' +
      '<div class="search-row"><div class="field"><label for="bank-search">查询题库</label><input id="bank-search" type="search" value="' + esc(ui.manageQuery) + '" placeholder="题库名称或题目内容" maxlength="200"></div>' + button('搜索', 'search-banks', true) + (ui.manageQuery ? button('清除', 'clear-bank-search', false) : '') + '</div><p class="small muted">共 ' + state.Banks.length + ' 个题库，当前显示 ' + banks.length + ' 个</p>' +
      banks.map(function (b) {
        var id = ' data-id="' + esc(b.Id) + '"';
        return '<article class="bank-row"><h3>' + esc(b.Name) + '</h3><p class="small muted">' + b.Questions.length + ' 题</p><div class="actions">' + button('查看', 'view-bank', true, id) + button('编辑 XML', 'edit-bank', false, id) + button('重命名', 'rename-bank', false, id) + button('使用题库', 'use-bank', false, id) + button('导出 XML', 'export-bank', false, id) + '<button type="button" class="danger" data-act="delete-bank"' + id + '>删除</button></div></article>';
      }).join('') + (!banks.length ? '<p class="section-title muted">' + (state.Banks.length ? '没有符合查询条件的题库。' : '暂无题库，可新建或导入 XML。') + '</p>' : '') +
      '<p class="storage-note">数据保存在当前浏览器。' + (store.kind === 'memory' ? '当前无法持久保存，请及时备份。' : '换设备可使用数据备份。') + ' AI API Key 不包含在备份中。</p></section>';
  }
  function renderBankDetail() {
    var bank = bankById(ui.detailId); if (!bank) { show('manage'); return; }
    var query = ui.detailQuery.toLowerCase(), questions = bank.Questions.filter(function (q) { return !query || questionMatches(q, query); }), size = 30;
    ui.detailPage = Math.max(0, Math.min(ui.detailPage, Math.max(0, Math.ceil(questions.length / size) - 1)));
    var id = ' data-id="' + esc(bank.Id) + '"';
    app.innerHTML = '<section class="card"><div class="card-title"><h1>查看题库</h1>' + button('返回管理', 'manage', false) + '</div><h2 class="bank-detail-name">' + esc(bank.Name) + '</h2><p class="small muted">共 ' + bank.Questions.length + ' 题</p><div class="actions">' + button('编辑 XML', 'edit-bank', true, id) + button('重命名', 'rename-bank', false, id) + button('使用题库', 'use-bank', false, id) + button('导出 XML', 'export-bank', false, id) + '</div>' +
      '<div class="search-row"><div class="field"><label for="question-search">查询题目</label><input id="question-search" type="search" value="' + esc(ui.detailQuery) + '" placeholder="题号、题干、选项、答案或解析" maxlength="200"></div>' + button('搜索', 'search-questions', true) + (ui.detailQuery ? button('清除', 'clear-question-search', false) : '') + '</div><p class="small muted detail-count">当前显示 ' + questions.length + ' 题</p>' +
      questions.slice(ui.detailPage * size, (ui.detailPage + 1) * size).map(function (q) {
        return '<details class="review"><summary><span class="review-meta">第 ' + q.Number + ' 题 · ' + esc(questionKind(q)) + ' · 满分 ' + fm(q.MaxScore || 1) + ' 分</span>' + esc(displayStem(q)) + '</summary><div class="review-body">' + questionDetailBody(q) + '</div></details>';
      }).join('') + (!questions.length ? '<p class="muted">没有符合条件的题目。</p>' : '') +
      (questions.length > size ? '<div class="actions pager">' + button('上一页', 'detail-prev', false, ui.detailPage ? '' : ' disabled') + '<span>' + (ui.detailPage + 1) + ' / ' + Math.ceil(questions.length / size) + '</span>' + button('下一页', 'detail-next', false, (ui.detailPage + 1) * size < questions.length ? '' : ' disabled') + '</div>' : '') + '</section>';
  }
  function copyState() { return JSON.parse(JSON.stringify(state)); }
  function managementNotice(message) { showNotice(message + (store.kind === 'memory' ? ' 当前仅暂存于本页，请备份数据。' : ''), store.kind === 'memory'); }
  function commitCandidate(candidate, success) {
    working = true; app.className = 'busy';
    var fields = Array.prototype.slice.call(document.querySelectorAll('#app input,#app textarea,#app select,#app button,#modal input,#modal button'));
    var disabled = fields.map(function (field) { var previous = field.disabled; field.disabled = true; return previous; });
    return store.save(candidate).then(function () {
      state = candidate; working = false; app.className = '';
      success();
      return true;
    }, function (error) {
      working = false; app.className = '';
      fields.forEach(function (field, index) { field.disabled = disabled[index]; });
      showNotice('保存失败，原有题库与记录未改变：' + errorText(error), true);
      if (view === 'editor') editorMessage('保存失败：' + errorText(error), true);
      if (modalKind === 'rename' && byId('rename-error')) { byId('rename-error').textContent = errorText(error); byId('rename-error').hidden = false; }
      return false;
    });
  }
  function editorDirty() { return !!editor && (editor.name !== editor.initialName || editor.xml !== editor.initialXml); }
  function discardChanges(next) {
    ask('未保存的题库修改将丢失，确认离开编辑器？', '放弃修改', function () {
      editor = null;
      next();
    });
  }
  function openEditor(bank) {
    editor = { bankId: bank ? bank.Id : '', name: bank ? bank.Name : '新题库', xml: bank ? C.currentXml(bank) : EXAMPLE_XML, returnView: view === 'bank-detail' ? 'bank-detail' : 'manage' };
    editor.initialName = editor.name; editor.initialXml = editor.xml;
    show('editor');
  }
  function renderEditor() {
    if (!editor) { show('manage'); return; }
    app.innerHTML = '<section class="card bank-editor"><div class="card-title"><h1>' + (editor.bankId ? '编辑题库' : '新建题库') + '</h1>' + button('取消', 'cancel-editor', false) + '</div>' +
      '<div class="field"><label for="editor-name">题库名称</label><input id="editor-name" type="text" maxlength="120" value="' + esc(editor.name) + '" autocomplete="off"></div>' +
      '<div class="field"><label for="editor-xml">题库 XML</label><textarea id="editor-xml" rows="20" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off">' + esc(editor.xml) + '</textarea></div>' +
      '<p class="small muted">保存时使用上面的题库名称。支持 multiple_choice 与 fill_blank；填空题语法、三种判分模式和完整示例见帮助页。XML 至少包含一道完整题目。</p><p id="editor-message" class="editor-message" role="status" hidden></p>' +
      '<div class="actions">' + button('校验 XML', 'validate-editor', false) + button('保存题库', 'save-editor', true) + button('取消', 'cancel-editor', false) + '</div></section>';
  }
  function readEditor() {
    if (editor && byId('editor-name')) { editor.name = byId('editor-name').value; editor.xml = byId('editor-xml').value; }
  }
  function editorMessage(message, error) {
    var target = byId('editor-message'); if (!target) return;
    target.textContent = message; target.className = 'editor-message ' + (error ? 'error-text' : 'success-text'); target.hidden = !message;
  }
  function validateEditor() {
    readEditor();
    try { var preview = C.previewBank(editor.name, editor.xml); editorMessage('校验通过，共 ' + preview.Questions.length + ' 题。', false); return preview; }
    catch (error) { editorMessage(errorText(error), true); return null; }
  }
  function saveEditor(confirmed) {
    if (!editor || working) return;
    readEditor();
    var candidate = copyState(), bank, oldId = editor.bankId;
    try { bank = editor.bankId ? C.replaceBank(candidate, editor.bankId, editor.name, editor.xml) : C.createBank(candidate, editor.name, editor.xml); }
    catch (error) { editorMessage(errorText(error), true); return; }
    var removed = state.Wrongs.length - candidate.Wrongs.length, resets = state.Active && !candidate.Active, historyRemoved = (state.History || []).length - (candidate.History || []).length;
    var impacts = [];
    if (removed > 0) impacts.push('移除 ' + removed + ' 道已修改或删除题目的错题记录');
    if (historyRemoved > 0) impacts.push('移除 ' + historyRemoved + ' 条引用已变题目的历史成绩');
    if (resets) impacts.push('结束该题库的当前答题进度');
    if (impacts.length && !confirmed) return ask('本次修改将' + impacts.join('，并') + '。其余未改题目的记录会保留。保存修改？', '保存修改', function () { saveEditor(true); });
    commitCandidate(candidate, function () {
      if (ui.bankFilter === oldId) { ui.bankFilter = bank.Id; ui.wrongPage = 0; }
      editor = null; ui.detailId = bank.Id; ui.detailQuery = ''; ui.detailPage = 0; ui.end = 0;
      show('bank-detail'); managementNotice('题库已保存。');
    });
  }
  function openRename(bank) {
    renameId = bank.Id; modalKind = 'rename'; modalReturnFocus = document.activeElement;
    modal.innerHTML = '<section class="modal" role="dialog" aria-modal="true" aria-labelledby="rename-title"><h2 id="rename-title">重命名题库</h2><div class="field section-title"><label for="rename-name">题库名称</label><input id="rename-name" type="text" maxlength="120" value="' + esc(bank.Name) + '" autocomplete="off"></div><p id="rename-error" class="error-text" role="alert" hidden></p><div class="actions">' + button('取消', 'close-modal', false) + button('保存名称', 'confirm-rename', true) + '</div></section>';
    modal.hidden = false; byId('rename-name').focus(); byId('rename-name').select();
  }
  function confirmRename() {
    var candidate = copyState(), bank;
    try { bank = C.renameBank(candidate, renameId, byId('rename-name').value); }
    catch (error) { byId('rename-error').textContent = errorText(error); byId('rename-error').hidden = false; return; }
    commitCandidate(candidate, function () { closeModal(); if (view === 'bank-detail') ui.detailId = bank.Id; show(view); managementNotice('题库名称已保存。'); });
  }
  function needsReplacement() { return state.Active && (!state.Active.Completed || state.Active.FeedbackPending); }
  function archiveActive() { if (state.Active && state.Active.Attempts && state.Active.Attempts.length) { C.archiveActive(state); ui.historyPage = 0; } }
  function getRange() {
    var b = selectedBank(), start = Number(ui.start), end = Number(ui.end);
    if (!b || Math.floor(start) !== start || Math.floor(end) !== end || start < 1 || end < start || end > b.Questions.length) throw new Error('请填写有效题号：1 ≤ 起始题号 ≤ 结束题号 ≤ ' + (b ? b.Questions.length : 0) + '。');
    return { bank: b, start: start, end: end };
  }
  function begin(random, count, confirmed) {
    var r = getRange(); if (!confirmed && needsReplacement()) return ask('本轮未完成的进度将被替换，已累计的错题次数保留。', '开始新一轮', function () { begin(random, count, true); });
    archiveActive();
    state.Active = C.createSession(r.bank, r.start, r.end, count || r.end - r.start + 1, random, random ? '随机考试' : '顺序练习');
    if (state.ShuffleOptions) C.shuffleOptions(r.bank, state.Active);
    state.SelectedBankId = r.bank.Id; persist(); show('quiz');
  }
  function beginQuestions(bank, ids, confirmed) {
    if (!ids.length) return;
    if (!confirmed && needsReplacement()) return ask('本轮未完成的进度将被替换，已累计的错题次数保留。', '开始重练', function () { beginQuestions(bank, ids, true); });
    archiveActive();
    state.Active = C.createSession(bank, 1, bank.Questions.length, 1, false, '错题重练');
    state.Active.QuestionIds = ids.slice(); state.Active.Position = 0; state.Active.Attempts = []; state.Active.Draft = []; state.Active.Completed = false; state.Active.FeedbackPending = false;
    var first = bank.Questions.filter(function (q) { return q.Id === ids[0]; })[0];
    if (first && isFill(first)) state.Active.Draft = first.Blanks.map(function () { return ''; });
    if (state.ShuffleOptions) C.shuffleOptions(bank, state.Active);
    state.SelectedBankId = bank.Id; persist(); show('quiz');
  }
  function openExam() {
    var range = getRange(), maximum = range.end - range.start + 1;
    modalKind = 'exam';
    modalReturnFocus = document.activeElement;
    modal.innerHTML = '<section class="modal" role="dialog" aria-modal="true" aria-labelledby="exam-title"><h2 id="exam-title">随机考试</h2><p>抽取范围：第 ' + range.start + '–' + range.end + ' 题</p><div class="field"><label for="exam-count">抽取题数（1–' + maximum + '）</label><input id="exam-count" type="number" min="1" max="' + maximum + '" step="1" inputmode="numeric" value="' + Math.min(20, maximum) + '"></div><p id="exam-error" class="error-text" role="alert" hidden></p><div class="actions">' + button('取消', 'close-modal', false) + button('进入考试', 'confirm-exam', true) + '</div></section>';
    modal.hidden = false; byId('exam-count').focus(); byId('exam-count').select();
  }
  var onConfirm = null;
  function ask(message, label, proceed) {
    modalReturnFocus = document.activeElement;
    modalKind = 'confirm';
    onConfirm = proceed;
    modal.innerHTML = '<section class="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-description">' +
      '<h2 id="confirm-title">' + esc(label) + '</h2><p id="confirm-description">' + esc(message) + '</p>' +
      '<div class="actions">' + button('取消', 'close-modal', false, ' id="confirm-cancel"') +
      button(label, 'accept-confirm', true) + '</div></section>';
    modal.hidden = false;
    byId('confirm-cancel').focus();
  }
  function closeModal() { onConfirm = null; modal.hidden = true; modal.innerHTML = ''; modalKind = ''; renameId = ''; if (modalReturnFocus && document.documentElement.contains(modalReturnFocus)) modalReturnFocus.focus(); }
  function choose(id) {
    var s = state.Active;
    if (!s || s.Completed || s.FeedbackPending || C.isReviewing(s)) return;
    var q = C.current(activeBank(), s);
    if (isFill(q) || !q.Options.some(function (o) { return o.Id === id; })) return;
    if (q.Answers.length === 1) s.Draft = [id];
    else if (s.Draft.indexOf(id) >= 0) s.Draft.splice(s.Draft.indexOf(id), 1); else s.Draft.push(id);
    persist(); show('quiz');
    // A selection replaces the buttons. Animate the new one, not the detached target.
    var options = app.querySelectorAll('[data-act="option"]');
    for (var i = 0; i < options.length; i++) {
      if (options[i].getAttribute('data-id') === id && options[i].animate && !reducedMotion.matches) {
        options[i].animate([{transform:'scale(.986)'}, {transform:'scale(1)'}],
          {duration:155, easing:'ease-out'});
        break;
      }
    }
  }
  function clearDraftTimer() { if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; } draftDirty = false; }
  function queueDraftPersist() {
    draftDirty = true;
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = setTimeout(function () { draftTimer = null; if (draftDirty) { draftDirty = false; persist(); } }, 350);
  }
  function flushDraftPersist() { var dirty = draftDirty; if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; } draftDirty = false; return dirty ? persist() : Promise.resolve(true); }
  function updateFillSubmitButton() {
    var s = state.Active, q = s && !s.Completed && !s.FeedbackPending ? C.current(activeBank(), s) : null, button = app.querySelector('button[data-act="submit"]');
    if (button && q && isFill(q)) button.disabled = !allFilled(q, s.Draft);
  }
  function updateDraftFromInput(input) {
    var s = state.Active;
    if (!s || s.Completed || s.FeedbackPending || C.isReviewing(s)) return;
    var q = C.current(activeBank(), s), index = Number(input.getAttribute('data-fill-index'));
    if (!isFill(q) || !(index >= 0 && index < q.Blanks.length)) return;
    s.Draft = fillValuesFor(q, s.Draft); s.Draft[index] = input.value;
    updateFillSubmitButton(); queueDraftPersist();
  }

  function maybeAutoGrade(bankId, sessionId, attemptId) {
    var items = pendingItems().filter(function (item) { return (!attemptId || item.attemptId === attemptId) && item.sessionId === sessionId && item.bankId === bankId; });
    if (!items.length) return;
    var problem = aiProblem();
    if (problem) { showNotice('已保存，有 ' + items.length + ' 空待复核。' + problem, false); return; }
    if (aiRunning) {
      items.forEach(function (item) {
        if (!ui.aiJob.keys[item.key]) {
          ui.aiJob.keys[item.key] = true;
          ui.aiJob.items.push(item);
        }
      });
      ui.aiJob.total = ui.aiJob.items.length;
      return;
    }
    runAIGrade(items);
  }
  function runAIGrade(items) {
    if (aiRunning) { showNotice('已有 AI 阅卷任务正在进行，请稍后重试。', false); return Promise.resolve(false); }
    var problem = aiProblem();
    if (problem) { showNotice(problem, true); return Promise.resolve(false); }
    if (!items) items = pendingItems();
    items = items.slice();
    if (!items.length) { showNotice('当前没有待批阅的填空。', false); return Promise.resolve(false); }
    var cursor = 0, failed = [], appliedTotal = 0, fatal = null;
    var activeState = state, settings = state.AI;
    function sameService() {
      return state === activeState && state.AI.BaseUrl === settings.BaseUrl &&
        state.AI.Model === settings.Model && state.AI.Provider === settings.Provider && state.AI.Prompt === settings.Prompt;
    }

    function keysFrom(start) { var output = []; for (var i = start; i < items.length; i++) output.push(items[i].key); return output; }
    function dedupe(values) { var seen = {}, output = []; values.forEach(function (v) { if (!seen[v]) { seen[v] = true; output.push(v); } }); return output; }
    aiRunning = true;
    ui.aiJob = { busy: true, total: items.length, done: 0, items: items, keys: Object.create(null) };
    ui.aiFailedKeys = [];
    items.forEach(function (item) { ui.aiJob.keys[item.key] = true; });
    if (view === 'pending') renderPending();
    function batch(index) {
      if (index >= items.length || !sameService()) return Promise.resolve();
      var currentProblem = aiProblem();
      if (currentProblem) { var blocked = new Error(currentProblem); blocked.code = 'ai_not_ready'; return Promise.reject(blocked); }
      var itemToGrade = items[index];
      if (!pendingItems().some(function (item) { return item.key === itemToGrade.key; })) {
        cursor = index + 1; return batch(cursor);
      }
      return AI.grade(settings, [itemToGrade]).then(function (results) {
        if (!sameService()) return;
        var unavailable = results[0] && results[0].Status === 'review' && !results[0].ByAI;
        if (unavailable) failed.push(itemToGrade.key);
        var outcome = C.applyAIGrades(state, results, 'auto');
        appliedTotal += outcome.applied;
        if (outcome.rejected > 0) { var bad = new Error('AI 返回的判分结果与题目不匹配，已保留为待批阅。'); bad.code = 'invalid_ai_response'; throw bad; }
        cursor = index + 1; ui.aiJob.done = cursor;
        if (view === 'pending') renderPending();
        return persist().then(function (saved) {
          if (!saved) throw new Error('AI 判分结果未能保存，请检查浏览器存储空间。');
          if (unavailable) throw new Error('AI 服务不可用，已保留作答。');
          return batch(cursor);
        });
      });
    }
    function finish() {
      aiRunning = false;
      ui.aiJob = { busy: false, total: items.length, done: cursor };
      failed = dedupe(failed); ui.aiFailedKeys = failed;
      var remaining = {}, still = 0;
      items.forEach(function (item) { remaining[item.key] = true; });
      pendingItems().forEach(function (item) { if (remaining[item.key]) still++; });
      var message, error = !!fatal;
      if (!sameService()) {
        message = '设置或数据已更改，未完成的作答可稍后在待复核列表处理。';
      } else if (fatal) {
        message = errorText(fatal) + (appliedTotal ? ' 已更新 ' + appliedTotal + ' 个结果。' : '') + ' 未完成的结果仍保留为待批阅，可稍后重试。';
      } else if (still) {
        message = 'AI 阅卷完成，已更新 ' + appliedTotal + ' 个结果；仍有 ' + still + ' 空待复核或待批阅。';
      } else {
        message = 'AI 阅卷完成，已更新 ' + appliedTotal + ' 个结果，成绩和错题记录已同步。';
      }
      refreshAfterStateChange();
      showNotice(message, error);
    }
    function batchFailure(error) {
      fatal = error || new Error('AI 阅卷失败。');
      failed = failed.concat(keysFrom(cursor));
      finish();
    }
    return batch(0).then(finish, batchFailure);
  }
  function refreshAfterStateChange() {
    var focused = document.activeElement, editing = focused && /^(INPUT|TEXTAREA|SELECT)$/.test(focused.tagName);
    if (view === 'pending') renderPending();
    else if (view === 'home') renderHome();
    else if (view === 'result') renderResult();
    else if (view === 'history') renderHistory();
    else if (view === 'wrong') renderWrongs();
    else if (view === 'quiz' && state.Active && (state.Active.FeedbackPending || C.isReviewing(state.Active)) && !editing) show('quiz');
  }
  function submit() {
    if (view !== 'quiz' || !state.Active || state.Active.Completed || state.Active.FeedbackPending || C.isReviewing(state.Active) || working) return;
    var s = state.Active, q = C.current(activeBank(), s), attempt;
    if (isFill(q) && !allFilled(q, s.Draft)) return;
    if (!isFill(q) && !(s.Draft && s.Draft.length)) return;
    clearDraftTimer();
    try { attempt = C.submit(state, activeBank()); } catch (error) { showNotice(errorText(error), true); return; }
    persist();
    show(s.Completed && !s.FeedbackPending ? 'result' : 'quiz');
    if (isFill(q)) maybeAutoGrade(s.BankId, s.SessionId, attempt.AttemptId);
  }
  function finish(confirmed) {
    if (!state.Active) return;
    if (!confirmed) return ask('现在交卷？已填写的答案会提交，其余未答题按 0 分计算。', '确认交卷', function () { finish(true); });
    var s = state.Active;
    C.finish(state, activeBank());
    clearDraftTimer(); persist(); show('result');
    maybeAutoGrade(s.BankId, s.SessionId);
  }
  function download(filename, text, type) {
    var blob = new Blob([text], { type: type || 'application/octet-stream' }), url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = filename; document.body.appendChild(link); link.click(); document.body.removeChild(link); setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }
  function safeName(text) { return String(text).replace(/[\\/:*?"<>|]/g, '_'); }
  function readFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file || file.size > 32 * 1024 * 1024) { reject(new Error('网页版最多导入 32 MB 文件。')); return; }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('无法读取文件。')); };
      reader.onload = function () {
        try {
          var bytes = new Uint8Array(reader.result), encoding = 'utf-8', prefix = '', i;
          if (bytes[0] === 255 && bytes[1] === 254) encoding = 'utf-16le';
          else if (bytes[0] === 254 && bytes[1] === 255) encoding = 'utf-16be';
          else { for (i = 0; i < Math.min(bytes.length, 250); i++) prefix += String.fromCharCode(bytes[i]); var match = /<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i.exec(prefix); if (match) encoding = match[1]; }
          if (window.TextDecoder) { resolve(new TextDecoder(encoding, { fatal: true }).decode(bytes).replace(/^\uFEFF/, '')); return; }
          var fallback = new FileReader(); fallback.onerror = reader.onerror; fallback.onload = function () { resolve(String(fallback.result).replace(/^\uFEFF/, '')); }; fallback.readAsText(file, encoding);
        } catch (error) { reject(error); }
      };
      reader.readAsArrayBuffer(file);
    });
  }
  function importFiles(files) {
    if (!files.length || working || !ready) return;
    if (view === 'editor' && editorDirty()) return discardChanges(function () { importFiles(files); });
    if (view === 'quiz') { showNotice('请先保存并返回首页，再导入题库。'); return; }
    working = true; app.className = 'busy';
    var imported = 0, duplicate = 0, errors = [], chain = Promise.resolve();
    Array.prototype.slice.call(files).forEach(function (file) {
      chain = chain.then(function () {
        if (!/\.(xml|csv)$/i.test(file.name)) throw new Error('请选择 CSV 或 XML 题库文件。');
        return readFile(file).then(function (xml) {
          var bank = /\.csv$/i.test(file.name) ? CSV.parse(xml, file.name) : C.parseXml(xml, file.name), exists = bankById(bank.Id);
          if (exists) { state.SelectedBankId = exists.Id; duplicate++; return; }
          var base = bank.Name, suffix = 2;
          while (state.Banks.some(function (b) { return b.Name === bank.Name; })) bank.Name = base + ' (' + suffix++ + ')';
          state.Banks.push(bank); state.SelectedBankId = bank.Id; imported++;
        });
      }).catch(function (error) { errors.push(file.name + '：' + errorText(error)); });
    });
    chain.then(function () { return persist(); }).then(function (saved) {
      working = false; app.className = ''; ui.end = 0; show('home');
      if (saved) showNotice('已导入 ' + imported + ' 个题库' + (duplicate ? '，' + duplicate + ' 个已存在' : '') + (errors.length ? '。' + errors.join('；') : '。'), errors.length > 0);
    });
  }
  function restore(file) {
    if (!file || working) return;
    if (view === 'editor' && editorDirty()) return discardChanges(function () { restore(file); });
    working = true; app.className = 'busy';
    readFile(file).then(function (text) {
      var next = C.validateState(JSON.parse(text));
      ask('备份中有 ' + next.Banks.length + ' 个题库、' + next.Wrongs.length + ' 道错题。恢复后将替换本机现有题库和记录。', '恢复备份', function () {
        commitCandidate(next, function () {
          AI.clearKey(); ready = true; ui.end = 0; clearDraftTimer(); applyDisplay();
          show('home'); showNotice('数据备份已恢复。API Key 需重新填写。');
        });
      });
    }).then(function () { working = false; app.className = ''; }, function (error) { working = false; app.className = ''; showNotice('恢复失败：' + errorText(error), true); });
  }

  function aiKeyStatusText() { return AI.hasKey() ? 'Key 已填写（不会显示）。刷新或关闭页面后需要重新填写。' : '本页还没有填写 Key。'; }
  function setAIMessage(text, error) {
    var target = byId('ai-test-message'); if (!target) return;
    target.textContent = text || ''; target.className = 'editor-message ' + (error ? 'error-text' : (text ? 'success-text' : '')); target.hidden = !text;
  }
  function updateAIKeyLabel() { var target = byId('ai-key-status'); if (target) target.textContent = aiKeyStatusText(); }
  function renderAI() {
    var settings = state.AI;
    app.innerHTML = '<section class="card ai-settings"><div class="card-title"><h1>AI 阅卷设置</h1>' + button('返回首页', 'home', false) + '</div>' +
      '<label class="check-label"><input type="checkbox" id="ai-ignore-case"' + checked(settings.IgnoreCase) + '>本地匹配忽略大小写</label>' +
      '<p class="analysis-box" id="ai-privacy-note">本地匹配成功或空白作答不调用 AI。填写密钥后，未匹配的填空会发送题干、参考答案、可接受答案、解析和作答给所选服务。服务商可能按用量收费。</p>' +
      '<div class="ai-grid"><div class="field"><label for="ai-provider">AI 服务提供商</label><select id="ai-provider"><option value="DEEPSEEK">DeepSeek</option><option value="OPENAI_COMPATIBLE">OpenAI Compatible</option></select></div>' +
      '<div class="field"><label for="ai-model">模型名称</label><input id="ai-model" type="text" value="' + esc(settings.Model) + '" autocomplete="off" autocapitalize="off" spellcheck="false"></div></div>' +
      '<div class="field"><label for="ai-base-url">API Base URL</label><input id="ai-base-url" type="url" value="' + esc(settings.BaseUrl) + '" autocomplete="off" spellcheck="false" autocapitalize="off"></div>' +
      '<div class="field"><label for="ai-key-input">API Key</label><input id="ai-key-input" type="password" placeholder="' + (AI.hasKey() ? '已填写（不会显示）' : '请输入自己的 API Key') + '" autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false"></div>' +
      '<p class="small muted" id="ai-key-status">' + esc(aiKeyStatusText()) + '</p>' +
      '<div class="field"><label for="ai-prompt">填空题自动阅卷提示词</label><textarea id="ai-prompt" rows="7" spellcheck="false">' + esc(settings.Prompt) + '</textarea></div>' +
      '<div class="actions">' + button('恢复默认提示词', 'reset-ai-prompt', false) + button('清除密钥', 'clear-ai-key', false) + '</div>' +
      '<p id="ai-test-message" class="editor-message" role="status" hidden></p>' +
      '<div class="actions">' + button('保存设置', 'save-ai-key', true) + button('测试 API 连接', 'test-ai', false, ' id="ai-test-button"' + (aiTestBusy ? ' disabled' : '')) + button('查看待复核', 'pending', false) + '</div>' +
      '<p class="storage-note">测试会向上方地址发送一次请求并保存设置。密钥仅在本页内存中使用，更换地址或刷新后请重新填写。离线或服务异常时，未匹配的答案会保留为待复核。</p></section>';
    byId('ai-provider').value = settings.Provider;
  }

  function saveAISettings() {
    var input = byId('ai-key-input'), key = trim(input.value), settings = {
      Provider: byId('ai-provider').value, BaseUrl: trim(byId('ai-base-url').value),
      Model: trim(byId('ai-model').value), IgnoreCase: byId('ai-ignore-case').checked,
      Prompt: byId('ai-prompt').value
    };
    if (!settings.Model || !settings.BaseUrl || !trim(settings.Prompt)) {
      setAIMessage('请填写服务地址、模型名称和提示词。', true);
      return false;
    }
    try {
      var endpoint = new URL(settings.BaseUrl);
      var loopback = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(endpoint.hostname);
      if (endpoint.username || endpoint.password || /[?#]/.test(settings.BaseUrl) ||
          !(endpoint.protocol === 'https:' || (loopback && endpoint.protocol === 'http:'))) {
        throw new Error();
      }
    } catch (invalidUrl) {
      setAIMessage('请填写 HTTPS 服务地址，勿在地址中填写密钥、账号或查询参数。本机调试可使用 http://localhost。', true);
      return false;
    }
    if (key && [settings.BaseUrl, settings.Prompt, settings.Model].some(function (field) { return field.indexOf(key) >= 0; })) {
      setAIMessage('请只在 API Key 栏填写密钥。', true);
      return false;
    }
    if (state.AI.BaseUrl !== settings.BaseUrl || state.AI.Provider !== settings.Provider) AI.clearKey();
    if (key) {
      try { AI.setKey(key, settings); }
      catch (error) { setAIMessage(errorText(error), true); return false; }
      input.value = '';
    }
    state.AI = settings;
    updateAIKeyLabel();
    persist().then(function (saved) {
      if (!saved && view === 'ai') setAIMessage('保存失败，请检查浏览器存储空间。', true);
    });
    return true;
  }
  function renderPending() {
    var items = pendingItems(), blocked = aiProblem(), failedPending = [], failedMap = {};
    ui.aiFailedKeys.forEach(function (key) { failedMap[key] = true; });
    items.forEach(function (item) { if (failedMap[item.key]) failedPending.push(item.key); });
    var batchDisabled = (aiRunning || !!blocked) ? ' disabled' : '';
    var head = '<section class="card"><div class="card-title"><h1>待批阅与复核</h1>' + button('返回首页', 'home', false) + '</div>' +
      '<p class="small muted">这里保留所有需要人工复核或等待 AI 的填空。答错次数、成绩和错题本只会在判分完成后更新。</p>' +
      (blocked ? '<p class="analysis-box warning-box">' + esc(blocked) + '</p>' : '') +
      (blocked ? '<div class="actions">' + button('去 AI 阅卷设置', 'ai', true) + '</div>' : '') +
      (ui.aiJob.busy ? '<div class="ai-progress" role="status"><p>AI 阅卷中：' + ui.aiJob.done + ' / ' + ui.aiJob.total + ' 个填空</p><div class="progress" aria-hidden="true"><span style="width:' + (ui.aiJob.total ? (100 * ui.aiJob.done / ui.aiJob.total).toFixed(2) : '0') + '%"></span></div></div>' : '') +
      (failedPending.length ? '<p class="error-text small">上次有 ' + failedPending.length + ' 空阅卷失败，作答仍安全保留，可重试。</p>' : '') +
      '<div class="actions">' + button('批量 AI 阅卷' + (items.length ? '（' + items.length + ' 空）' : ''), 'ai-grade-all', true, (!items.length || batchDisabled) ? ' disabled' : '') + (failedPending.length ? button('重试失败项', 'ai-retry-failed', false, batchDisabled) : '') + '</div>' +
      '<p class="small muted">逐空复核，AI 无法确认的答案可在这里人工判分。</p></section>';
    var cards = items.map(function (item) {
      var suggestion = item.suggestedStatus && item.suggestedStatus !== 'review' ? '<p class="blank-reason ai-suggestion">AI 建议：' + esc(statusLabel(item.suggestedStatus) + ' · ' + fm(item.suggestedScore) + ' / ' + fm(item.maxScore) + ' 分，需人工确认。') + '</p>' : '';
      var actions = '<div class="actions pending-actions">' + button('重新交给 AI', 'ai-grade-item', false, ' data-key="' + esc(item.key) + '"' + (aiRunning || !!blocked ? ' disabled' : '')) +
        button('采用 AI 建议', 'resolve-item', true, ' data-key="' + esc(item.key) + '" data-decision="suggestion"' + (item.suggestedStatus && item.suggestedStatus !== 'review' ? '' : ' disabled')) +
        button('判为正确', 'resolve-item', false, ' data-key="' + esc(item.key) + '" data-decision="correct"') + button('判为错误', 'resolve-item', false, ' data-key="' + esc(item.key) + '" data-decision="incorrect"') + '</div>';
      return '<article class="card pending-card"><div class="pending-head"><h2>' + esc(item.bankName + ' · 第 ' + item.questionNumber + ' 题 · 第 ' + item.blankNumber + ' 空') + '</h2><span class="status-badge ' + statusClass(item.status) + '">' + esc(statusLabel(item.status)) + '</span></div>' +
        '<p class="pending-question">' + esc(String(item.questionText).replace(/\[\[[^\]]+\]\]/g, '【填空】')) + '</p>' +
        '<p class="blank-answer"><span class="accepted-label">你的作答：</span><span class="answer-value">' + esc(item.response) + '</span></p>' +
        '<p class="blank-answer"><span class="accepted-label">标准答案（任一）：</span><span class="accepted-value">' + esc(item.answers.join(' ／ ')) + '</span>' + (item.synonyms.length ? '；预设同义答案：' + esc(item.synonyms.join(' ／ ')) : '') + '</p>' +
        (item.requirement ? '<p class="blank-reason"><span class="accepted-label">判分要求：</span>' + esc(item.requirement) + '</p>' : '') +
        (typeof item.confidence === 'number' ? '<p class="blank-reason">' + (item.byAI ? 'AI 判定' : '本地判定') + ' · 置信度 ' + fm(item.confidence * 100) + '%</p>' : '') +
        (item.reason ? '<p class="blank-reason"><span class="accepted-label">AI / 系统依据：</span>' + esc(item.reason) + '</p>' : '') + suggestion +
        '<p class="small muted">' + esc((item.sessionMode || '练习') + ' · 待批阅项不包含 API Key；它只保存题干、答案、判分要求、你的作答及判分依据。') + '</p>' + actions + '</article>';
    }).join('');
    app.innerHTML = head + (items.length ? cards : '<section class="card"><p class="success-text">当前没有待批阅或待复核的填空。</p></section>');
  }
  function historyEntries() {
    var entries = [];
    if (state.Active && state.Active.Attempts && state.Active.Attempts.length) entries.push({ session: state.Active, bank: activeBank(), current: true });
    (state.History || []).forEach(function (session) { var bank = bankById(session.BankId); if (bank) entries.push({ session: session, bank: bank, current: false }); });
    return entries;
  }
  function historyEntryHtml(entry) {
    var s = entry.session, bank = entry.bank, stats = C.sessionStats(bank, s), date = dateText(s.CompletedAt || s.ArchivedAt || s.StartedAt);
    var detail = s.Attempts.filter(function (a) { return a.Status !== 'correct'; }).map(function (a) {
      var q = bank.Questions.filter(function (x) { return x.Id === a.QuestionId; })[0];
      return q ? reviewAttempt(q, a, '原题号 ' + q.Number + ' · ' + statusLabel(a.Status), s) : '';
    }).join('');
    var open = entry.current ? '<div class="actions">' + button('继续 / 查看本次成绩', 'open-current', true) + '</div>' : '';
    return '<article class="card history-card"><div class="pending-head"><h2>' + esc(bank.Name) + '</h2><span class="badge">' + esc(s.Mode) + '</span></div>' +
      '<p class="small muted">' + esc((entry.current ? '当前进度 / 上次成绩' : '已归档历史') + (date ? ' · ' + date : '') + ' · ' + (s.Completed ? '已结束' : '未完成')) + '</p>' + summaryPanel(bank, s) + open +
      '<details class="review history-detail"><summary>查看非全对题目（' + s.Attempts.filter(function (a) { return a.Status !== 'correct'; }).length + ' 题）</summary><div class="review-body">' + (detail || '<p class="success-text">本次没有非全对题目。</p>') + '</div></details></article>';
  }
  function renderHistory() {
    var entries = historyEntries(), size = 8;
    ui.historyPage = Math.max(0, Math.min(ui.historyPage, Math.max(0, Math.ceil(entries.length / size) - 1)));
    app.innerHTML = '<section class="card"><div class="card-title"><h1>历史成绩</h1>' + button('返回首页', 'home', false) + '</div><p class="small muted">包含当前 / 上次答题和最近归档记录。开启新练习前会把上一轮保存为历史，最多保留最近 100 轮（含待批阅的轮次不会被自动清理）。</p></section>' +
      (entries.length ? entries.slice(ui.historyPage * size, (ui.historyPage + 1) * size).map(historyEntryHtml).join('') : '<section class="card"><p class="muted">还没有历史成绩。完成一轮答题后再来查看。</p></section>') +
      (entries.length > size ? '<section class="card"><div class="actions pager">' + button('上一页', 'history-prev', false, ui.historyPage ? '' : ' disabled') + '<span>' + (ui.historyPage + 1) + ' / ' + Math.ceil(entries.length / size) + '</span>' + button('下一页', 'history-next', false, (ui.historyPage + 1) * size < entries.length ? '' : ' disabled') + '</div></section>' : '');
  }

  function handle(action, element) {
    if (working) return;
    if (action === 'settings') { show('settings'); return; }
    var b, s, list, count, input, key, item, items;
    if (action === 'restore') { byId('backup-input').click(); return; }
    if (action === 'reload') { window.location.reload(); return; }
    if (!ready || working) return;
    if (action === 'home') {
      if (view === 'settings' && selectedBank()) { getRange(); rememberRange(); }
      if (view === 'quiz') {
        flushDraftPersist();
        if (state.Active && C.isReviewing(state.Active)) { C.goCurrent(state); persist(); }
      }
      show('home'); return;
    }
    if (action === 'manage') { show('manage'); return; }
    if (action === 'ai') { show('ai'); return; }
    if (action === 'pending') { show('pending'); return; }
    if (action === 'history') { show('history'); return; }
    if (action === 'new-bank') { openEditor(null); return; }
    if (action === 'view-bank') { ui.detailId = element.getAttribute('data-id'); ui.detailQuery = ''; ui.detailPage = 0; show('bank-detail'); return; }
    if (action === 'edit-bank') { b = bankById(element.getAttribute('data-id')); if (b) openEditor(b); return; }
    if (action === 'rename-bank') { b = bankById(element.getAttribute('data-id')); if (b) openRename(b); return; }
    if (action === 'confirm-rename') { confirmRename(); return; }
    if (action === 'search-banks') { ui.manageQuery = byId('bank-search').value.replace(/^\s+|\s+$/g, ''); show('manage', true); return; }
    if (action === 'clear-bank-search') { ui.manageQuery = ''; show('manage', true); return; }
    if (action === 'search-questions') { ui.detailQuery = byId('question-search').value.replace(/^\s+|\s+$/g, ''); ui.detailPage = 0; show('bank-detail', true); return; }
    if (action === 'clear-question-search') { ui.detailQuery = ''; ui.detailPage = 0; show('bank-detail', true); return; }
    if (action === 'detail-prev' || action === 'detail-next') { ui.detailPage += action === 'detail-prev' ? -1 : 1; show('bank-detail'); return; }
    if (action === 'cancel-editor') { var destination = editor ? editor.returnView : 'manage'; show(destination); return; }
    if (action === 'validate-editor') { validateEditor(); return; }
    if (action === 'save-editor') { saveEditor(); return; }
    if (action === 'import') { byId('xml-input').click(); return; }
    if (action === 'start') { begin(false); return; }
    if (action === 'exam') { openExam(); return; }
    if (action === 'check-update') { checkUpdate(); return; }
    if (action === 'guide-done') {
      byId('starter').open = false;
      byId('starter').querySelector('summary').focus();
      return;
    }
    if (action === 'accept-confirm' && onConfirm) {
      var proceed = onConfirm;
      closeModal();
      proceed();
      return;
    }
    if (action === 'close-modal') { closeModal(); return; }
    if (action === 'confirm-exam') {
      var r = getRange(); count = Number(byId('exam-count').value);
      if (Math.floor(count) !== count || count < 1 || count > r.end - r.start + 1) { byId('exam-error').textContent = '请填写有效的抽取题数。'; byId('exam-error').hidden = false; return; }
      closeModal(); begin(true, count); return;
    }
    if (action === 'resume') { show('quiz'); return; }
    if (action === 'result') { show('result'); return; }
    if (action === 'open-current') {
      s = state.Active;
      if (!s) { show('home'); return; }
      if (C.isReviewing(s)) { C.goCurrent(state); persist(); }
      if (s.Completed && !s.FeedbackPending) show('result'); else show('quiz');
      return;
    }
    if (view === 'quiz' && (action === 'mark' || action === 'jump' || action === 'skip')) {
      flushDraftPersist();
      if (action === 'mark') C.toggleMark(state.Active);
      if (action === 'jump') C.jump(state.Active, Number(element.getAttribute('data-index')));
      if (action === 'skip') C.moveNext(state.Active);
      persist(); show('quiz'); return;
    }
    if (action === 'previous') {
      C.goPrevious(state); persist(); show('quiz'); return;
    }

    if (action === 'next-review') {
      C.goNextReview(state); persist(); show('quiz'); return;
    }
    if (action === 'go-current') {
      C.goCurrent(state); persist(); show('quiz'); return;
    }
    if (action === 'option') { choose(element.getAttribute('data-id')); return; }
    if (action === 'submit') { submit(); return; }
    if (action === 'next') { if (state.Active.FeedbackPending) { C.advance(state); persist(); show(state.Active.Completed ? 'result' : 'quiz'); } return; }
    if (action === 'pause') {
      if (state.Active && C.isReviewing(state.Active)) C.goCurrent(state);
      flushDraftPersist(); persist(); show('home'); return;
    }
    if (action === 'finish') { finish(); return; }
    if (action === 'wrong' || action === 'wrong-current') { if (action === 'wrong-current') ui.bankFilter = state.Active ? state.Active.BankId : ''; ui.wrongPage = 0; show('wrong'); return; }
    if (action === 'remove-wrong' && view === 'wrong') { removeWrong(element); return; }
    if (action === 'export-wrongs') { exportWrongs(); return; }
    if (action === 'filter') {
      count = Number(byId('wrong-minimum').value); if (Math.floor(count) !== count || count < 1) throw new Error('次数请填写大于 0 的整数。');
      ui.minimum = count; ui.bankFilter = byId('wrong-bank').value; ui.wrongPage = 0; show('wrong'); return;
    }
    if (action === 'wrong-prev' || action === 'wrong-next') { ui.wrongPage += action === 'wrong-prev' ? -1 : 1; show('wrong'); return; }
    if (action === 'retry-result') { s = state.Active; beginQuestions(activeBank(), s.Attempts.filter(function (a) { return a.Status === 'partially_correct' || a.Status === 'incorrect'; }).map(function (a) { return a.QuestionId; })); return; }
    if (action === 'retry-filter') { list = filteredWrongs(); b = bankById(ui.bankFilter) || state.Banks[0]; beginQuestions(b, list.filter(function (w) { return w.BankId === b.Id; }).map(function (w) { return w.QuestionId; })); return; }
    if (action === 'theme') { state.Dark = !state.Dark; applyDisplay(); persist(); return; }
    if (action === 'larger' || action === 'smaller') { state.Zoom = Math.max(0.85, Math.min(1.5, Math.round((state.Zoom + (action === 'larger' ? 0.1 : -0.1)) * 100) / 100)); applyDisplay(); persist(); return; }
    if (action === 'fullscreen') {
      var request = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
      if (document.fullscreenElement || document.webkitFullscreenElement) { var exit = document.exitFullscreen || document.webkitExitFullscreen; if (exit) exit.call(document); }
      else if (request) { var result = request.call(document.documentElement); if (result && result.catch) result.catch(function () { showNotice('当前浏览器未允许全屏。'); }); }
      else showNotice('当前浏览器不支持全屏，可横屏或放大字号。');
      return;
    }
    if (action === 'pick-bank') { show('bank-picker'); return; }
    if (action === 'confirm-bank' && view === 'bank-picker') {
      var picked = app.querySelector('input[name="practice-bank"]:checked');
      if (!picked || !bankById(picked.value)) throw new Error('请选择一个题库。');
      if (state.SelectedBankId !== picked.value) {
        state.SelectedBankId = picked.value; ui.end = 0; persist();
      }
      show('home'); return;
    }
    if (action === 'use-bank') { state.SelectedBankId = element.getAttribute('data-id'); ui.end = 0; persist(); show('home'); return; }
    if (action === 'export-bank') {
      b = bankById(element.getAttribute('data-id'));
      var canonical = b.Questions.some(function (q) { return q.NVFill; });
      var xml = C.currentXml(canonical ? { Name: b.Name, Questions: b.Questions } : b);
      download(safeName(b.Name) + '.xml', xml, 'application/xml;charset=utf-8');
      return;
    }
    if (action === 'delete-bank') {
      b = bankById(element.getAttribute('data-id'));
      return ask('删除「' + b.Name + '」及其错题次数、相关答题进度和历史成绩？', '删除题库', function () {
        var deletion = copyState(); C.deleteBank(deletion, b.Id);
        commitCandidate(deletion, function () { if (ui.bankFilter === b.Id) { ui.bankFilter = ''; ui.wrongPage = 0; } ui.end = 0; show('manage'); managementNotice('题库已删除。'); });
      });
    }
    if (action === 'backup') { C.validateState(state); download('EasyChooser备份-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(state), 'application/json;charset=utf-8'); return; }
    if (action === 'history-prev' || action === 'history-next') { ui.historyPage += action === 'history-prev' ? -1 : 1; show('history'); return; }
    if (action === 'reset-ai-prompt') {
      byId('ai-prompt').value = AI.defaults().Prompt;
      setAIMessage('已恢复默认提示词，请保存设置。', false); return;
    }
    if (action === 'clear-ai-key') {
      aiTestToken++; aiTestBusy = false; byId('ai-test-button').disabled = false;
      AI.clearKey(); byId('ai-key-input').value = ''; updateAIKeyLabel();
      setAIMessage('已清除密钥。', false); return;
    }
    if (action === 'save-ai-key') {
      aiTestToken++; aiTestBusy = false; byId('ai-test-button').disabled = false;
      if (saveAISettings()) setAIMessage('已应用设置。' + aiKeyStatusText(), false);
      return;
    }
    if (action === 'test-ai') {
      if (aiTestBusy || !saveAISettings()) return;
      if (!AI.hasKey()) { setAIMessage('请填写 API Key。', true); return; }
      aiTestBusy = true; aiTestToken++; var token = aiTestToken; var testButton = byId('ai-test-button'); if (testButton) testButton.disabled = true;
      updateAIKeyLabel(); setAIMessage('正在测试，请稍等…', false);
      AI.test(state.AI).then(function (result) {
        if (token === aiTestToken && view === 'ai') { setAIMessage('连接成功，可以使用。', false); updateAIKeyLabel(); }
      }, function (error) {
        if (token === aiTestToken && view === 'ai') { setAIMessage('连接失败：' + errorText(error), true); updateAIKeyLabel(); }
      }).then(function () { if (token === aiTestToken) { aiTestBusy = false; var btn = byId('ai-test-button'); if (btn) btn.disabled = false; } });
      return;
    }
    if (action === 'ai-grade-all') { runAIGrade(); return; }
    if (action === 'ai-retry-failed') {
      items = pendingItems(); var wanted = {}; ui.aiFailedKeys.forEach(function (v) { wanted[v] = true; });
      runAIGrade(items.filter(function (item) { return wanted[item.key]; })); return;
    }
    if (action === 'ai-grade-item') {
      key = element.getAttribute('data-key'); items = pendingItems().filter(function (item) { return item.key === key; });
      if (items.length) runAIGrade(items); else showNotice('该空已经完成判分。', false); return;
    }
    if (action === 'resolve-item') {
      key = element.getAttribute('data-key'); item = pendingItems().filter(function (entry) { return entry.key === key; })[0];
      if (!item) { showNotice('该空已经完成判分，不能重复修改。', true); return; }
      try { C.resolvePending(state, item.attemptId, item.blankId, element.getAttribute('data-decision')); } catch (error) { showNotice(errorText(error), true); return; }
      persist().then(function () { if (view === 'pending') renderPending(); else refreshAfterStateChange(); showNotice('已保存人工复核结果。', false); });
      return;
    }
  }

  function actionElement(node) { while (node && node !== document) { if (node.getAttribute && node.getAttribute('data-act')) return node; node = node.parentNode; } return null; }
  function linkElement(node) { while (node && node !== document) { if (node.tagName === 'A' && node.getAttribute('href')) return node; node = node.parentNode; } return null; }
  document.addEventListener('click', function (event) {
    var link = linkElement(event.target);
    if (working) { if (actionElement(event.target) || link) event.preventDefault(); return; }
    if (link && !link.getAttribute('data-act') && view === 'editor' && editorDirty()) {
      event.preventDefault();
      discardChanges(function () { link.click(); });
      return;
    }
    var element = actionElement(event.target); if (!element || element.disabled) return;
    if (element.animate && element.getAttribute('data-act') !== 'option' && !reducedMotion.matches) {
      element.animate([{opacity:0.7}, {opacity:1}], {duration:150, easing:'ease-out'});
    }
    event.preventDefault(); try { handle(element.getAttribute('data-act'), element); } catch (error) { showNotice(errorText(error), true); }
  });
  document.addEventListener('input', function (event) {
    if (working) return;
    var target = event.target;
    if (target && target.getAttribute && target.getAttribute('data-fill-index') !== null) { updateDraftFromInput(target); return; }
    if (target.id === 'range-start') ui.start = target.value;
    if (target.id === 'range-end') ui.end = target.value;
    if (target.id === 'editor-name' || target.id === 'editor-xml') { readEditor(); editorMessage('', false); }
  });
  document.addEventListener('change', function (event) {
    if (!ready || working) return;
    var el = event.target, setting = el.getAttribute('data-setting');
    if (view === 'bank-picker' && el.name === 'practice-bank') {
      var boxes = app.querySelectorAll('input[name="practice-bank"]');
      for (var i = 0; i < boxes.length; i++) {
        if (boxes[i] !== el) boxes[i].checked = false;
      }
      app.querySelector('[data-act="confirm-bank"]').disabled = !el.checked;
      return;
    }
    if (el.getAttribute && el.getAttribute('data-fill-index') !== null) { flushDraftPersist(); return; }
    if (el.id === 'ai-provider' || el.id === 'ai-base-url') {
      if (el.id === 'ai-provider' && el.value === 'DEEPSEEK') {
        byId('ai-base-url').value = AI.defaults().BaseUrl;
        byId('ai-model').value = AI.defaults().Model;
      }
      byId('ai-key-input').value = '';
      setAIMessage('切换服务时请重新填写对应的密钥。', false);
      return;
    }
    if (setting && /^(AllowPreviousQuestion|ImmediateScoring|ShowAnswers|ShuffleOptions)$/.test(setting)) {
      var flag = !!el.checked;
      if (setting === 'AllowPreviousQuestion') {
        state.AllowPreviousQuestion = flag;
        if (flag) state.ImmediateScoring = false;
      } else if (setting === 'ImmediateScoring') {
        state.ImmediateScoring = flag;
        if (flag) state.AllowPreviousQuestion = false;
      } else state[setting] = flag;
      persist();
      if (view === 'quiz') show('quiz');
      else if (view === 'settings') show('settings', true);
      else if (view === 'home') show('home', true);
    }
    if (el.id === 'range-start' || el.id === 'range-end') rememberRange();
  });
  byId('xml-input').addEventListener('change', function () {
    var files = this.files;
    if (files.length) importFiles(files);
    this.value = '';
  });
  byId('backup-input').addEventListener('change', function () { restore(this.files[0]); this.value = ''; });
  document.addEventListener('dragover', function (event) { if (event.dataTransfer && event.dataTransfer.types && Array.prototype.indexOf.call(event.dataTransfer.types, 'Files') >= 0) event.preventDefault(); });
  document.addEventListener('drop', function (event) { if (event.dataTransfer && event.dataTransfer.files.length) { event.preventDefault(); var files = event.dataTransfer.files; importFiles(files); } });
  document.addEventListener('keydown', function (event) {
    if (ready && !working && view === 'home' && modal.hidden && (event.ctrlKey || event.metaKey) && event.keyCode === 79) {
      event.preventDefault(); handle('import'); return;
    }
    if (working) { event.preventDefault(); return; }
    if (!modal.hidden) {
      if (event.key === 'Escape' || event.keyCode === 27) { closeModal(); event.preventDefault(); }
      if (modalKind !== 'confirm' && (event.key === 'Enter' || event.keyCode === 13)) {
        try { handle(modalKind === 'rename' ? 'confirm-rename' : 'confirm-exam'); } catch (error) { showNotice(errorText(error), true); } event.preventDefault(); }
      if ((event.key === 'Tab' || event.keyCode === 9)) {
        var controls = modal.querySelectorAll('input,textarea,button'), first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { last.focus(); event.preventDefault(); }
        else if (!event.shiftKey && document.activeElement === last) { first.focus(); event.preventDefault(); }
      }
      return;
    }
    if ((event.key === 'Enter' || event.keyCode === 13) && event.target.id === 'bank-search') { handle('search-banks'); event.preventDefault(); return; }
    if ((event.key === 'Enter' || event.keyCode === 13) && event.target.id === 'question-search') { handle('search-questions'); event.preventDefault(); return; }
    if ((event.key === 'Enter' || event.keyCode === 13) && event.target.getAttribute && event.target.getAttribute('data-fill-index') !== null) {
      if (!event.isComposing && !event.target.disabled) { event.preventDefault(); submit(); }
      return;
    }
    if (!ready || working || view !== 'quiz' || event.ctrlKey || event.altKey || event.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
    var key = String(event.key || String.fromCharCode(event.keyCode)).toUpperCase(), s = state.Active;
    if (!s) return;
    if (key === 'ENTER' && event.target.tagName === 'BUTTON') return;
    if (key === 'ENTER' || event.keyCode === 13) { event.preventDefault(); if (C.isReviewing(s)) handle('next-review'); else if (s.FeedbackPending) handle('next'); else submit(); return; }
    if (s.FeedbackPending || s.Completed || C.isReviewing(s)) return;
    var q = C.current(activeBank(), s), options = C.displayOptions(q, s), id = options.filter(function (o, i) { return optionLabel(q, s, o, i) === key; })[0], digit = Number(key);
    if (id) { choose(id.Id); event.preventDefault(); }
    else if (/^[1-9]$/.test(key) && digit <= options.length) { choose(options[digit - 1].Id); event.preventDefault(); }
  });
  window.addEventListener('online', function () { if (ready && view === 'pending') { showNotice('网络已恢复。待批阅题目仍保留，请点击“批量 AI 阅卷”主动发起请求。', false); renderPending(); } });
  window.addEventListener('offline', function () { if (ready) showNotice('网络已离线。答题、本地判分、错题、备份和已缓存页面仍可使用。', false); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && draftDirty) flushDraftPersist(); });
  window.addEventListener('pagehide', function () { if (ready && state && draftDirty) flushDraftPersist(); });
  window.addEventListener('hashchange', function () {
    if (ready && !working && location.hash === '#home') {
      if (view === 'quiz') {
        flushDraftPersist();
        if (state.Active && C.isReviewing(state.Active)) { C.goCurrent(state); persist(); }
      }
      show('home');
    }
  });
  window.addEventListener('beforeunload', function (event) { if (working || editorDirty()) { event.preventDefault(); event.returnValue = ''; } });

  function getDefault() {
    return new Promise(function (resolve, reject) {
      var request = new XMLHttpRequest(); request.open('GET', 'default.xml', true); request.timeout = 10000;
      request.onload = function () { if (request.status >= 200 && request.status < 300) resolve(request.responseText); else reject(new Error('首次载入题库失败，可联网重试或自行导入 XML。')); };
      request.onerror = request.ontimeout = function () { reject(new Error('未能载入默认题库，可自行导入 XML。')); }; request.send();
    });
  }
  function boot() {
    var initialWarning = '';
    if (!C || !AI || !CSV || !window.ChooserStorage || !window.Promise) { showNotice('页面脚本未加载完整，请刷新页面后重试。', true); return; }
    window.ChooserStorage.open().then(function (opened) { store = opened; return store.load(); }).then(function (saved) {
      if (saved) return saved;
      return getDefault().then(function (xml) { var fresh = C.createState(), bank = C.parseXml(xml, '2025新版大信_选择题.xml'); fresh.Banks.push(bank); fresh.SelectedBankId = bank.Id; return fresh; }, function (error) { initialWarning = errorText(error); return C.createState(); });
    }).then(function (loaded) {
      state = C.validateState(loaded); ready = true; applyDisplay(); show('home');
      return persist().then(function (saved) { if (saved && (store.warning || initialWarning)) showNotice([initialWarning, store.warning].filter(function (x) { return !!x; }).join(' '), store.kind === 'memory'); });
    }).catch(function (error) {
      showNotice(errorText(error), true);
      app.innerHTML = '<section class="card"><h1>EasyChooser</h1><div class="actions">' + button('重试读取', 'reload', true) + button('恢复数据备份', 'restore', false) + '</div></section>';
    });
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      window.addEventListener('load', function () { navigator.serviceWorker.register('./sw.js').catch(function () { /* IndexedDB and ordinary HTTP cache remain available. */ }); });
    }
  }
  boot();
}());
