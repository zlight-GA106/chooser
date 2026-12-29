/* Test-only fill-blank, migration, AI write-back and history regressions.
 * Runs unchanged with native browser DOMParser or the optional Node @xmldom/xmldom. */
(function (root) {
  'use strict';
  var FIXTURE = '<quiz title="填空验证">' +
    '<question type="fill_blank" score="4"><text>值 [[a]]，词 [[b]]，语义 [[c]]，同义 [[d]]。</text>' +
    '<blank id="a" mode="exact" score="1"><answer>X=1</answer><synonym>EXACT-SYN</synonym></blank>' +
    '<blank id="b" mode="normalized" score="1"><answer>Not Found</answer><synonym>NF-OK</synonym><requirement>忽略大小写与空白。</requirement></blank>' +
    '<blank id="c" mode="semantic" score="1"><answer>动态主机配置协议</answer><synonym>动态主机设置协议</synonym><requirement>必须填写中文全称。</requirement></blank>' +
    '<blank id="d" mode="exact" score="1"><answer>UDP 67</answer></blank>' +
    '<explanation>解析 &amp; 说明。</explanation></question>' +
    '<question type="fill_blank" score="1"><text>唯一空 [[only]] 的答案是什么？</text><blank id="only" mode="semantic" score="1"><answer>传输控制协议</answer><requirement>必须填写中文全称。</requirement></blank><explanation>TCP 的全称。</explanation></question>' +
    '</quiz>';

  function run(C, fillExampleXml) {
    var output = { done: false, passed: 0, failures: [], tests: [] };
    function check(condition, message) { if (!condition) throw new Error(message); }
    function equal(actual, expected, message) { if (actual !== expected) throw new Error(message + '：期望 ' + expected + '，实际 ' + actual); }
    function reject(action, message) {
      var rejected = false;
      try { action(); } catch (error) { rejected = true; }
      check(rejected, message || '本应拒绝的输入被接受');
    }
    function test(name, body) {
      try { body(); output.passed++; output.tests.push('PASS ' + name); }
      catch (error) { output.failures.push(name + ': ' + error.message); output.tests.push('FAIL ' + name + ': ' + error.message); }
    }
    function clone(value) { return JSON.parse(JSON.stringify(value)); }
    function close(actual, expected, message) { check(Math.abs(actual - expected) < 1e-9, message + '：期望 ' + expected + '，实际 ' + actual); }
    function fixture() { return C.parseXml(FIXTURE, 'fixture.xml'); }
    function fresh(xml) {
      if (xml === undefined) xml = FIXTURE;
      var bank = typeof xml === 'string' ? C.parseXml(xml, 'fixture.xml') : xml;
      var state = C.createState();
      state.Banks.push(bank); state.SelectedBankId = bank.Id;
      state.Active = C.createSession(bank, 1, bank.Questions.length, bank.Questions.length, false, '验证');
      return { state: state, bank: bank };
    }
    function submitDraft(state, bank, draft) {
      state.Active.Draft = draft;
      return C.submit(state, bank);
    }
    function pending(session) {
      var first = C.createSession(session.bank, 1, 1, 1, false, 'AI');
      stateForPending = session.state;
      stateForPending.Active = first;
      if (session.index === 1) {
        var only = C.createSession(session.bank, 2, 2, 1, false, 'AI');
        stateForPending.Active = only;
      }
      var attempt = submitDraft(stateForPending, session.bank, session.draft);
      var items = C.pendingItems(stateForPending);
      return { attempt: attempt, item: items[0], items: items, state: stateForPending, bank: session.bank };
    }
    var stateForPending;
    function aiResult(item, status, score, reason) {
      return { AttemptId: item.attemptId, QuestionId: item.questionId, BlankId: item.blankId, Status: status, Score: score, MaxScore: item.maxScore, Reason: reason || 'AI 判分依据' };
    }

    test('NVVocab 填空示例与 XML 往返', function () {
      var bank = C.parseXml(fillExampleXml, 'fill-blank-example.xml');
      equal(bank.Questions.length, 2, '示例题数');
      equal(bank.Questions[0].Type, 'fill_blank', '题型');
      equal(bank.Questions[0].Blanks[0].Answers[0], 'pwd', '参考答案');
      equal(bank.Questions[0].Blanks[0].Answers.length, 3, '可接受答案');
      equal(bank.Questions[0].Category, '文件管理', '分类');
      equal(bank.Questions[0].Source, '课堂练习', '来源');
      equal(bank.Questions[1].MaxScore, 2, '第二题满分');
      bank.Xml = '';
      var exported = C.currentXml(bank), again = C.parseXml(exported, 'again.xml');
      equal(again.Id, bank.Id, '导出再导入的题库 ID');
      equal(again.Questions.map(function (q) { return q.Id; }).join(','), bank.Questions.map(function (q) { return q.Id; }).join(','), '导出再导入的题目 ID');
    });

    test('旧选择题 XML 兼容，旧题目 ID 与哈希算法不变', function () {
      var oldXml = '<quiz title="旧版"><question><text>单选</text><option id="A">甲</option><option id="B">乙</option><answer>B</answer></question><question type="multiple_choice"><prompt>多选</prompt><option id="A">甲</option><option id="B">乙</option><option id="C">丙</option><answer>AC</answer></question><question><text>判断</text><option id="T">正确</option><option id="F">错误</option><answer>T</answer></question></quiz>';
      var bank = C.parseXml(oldXml, 'old.xml');
      equal(bank.Questions.length, 3, '旧版题数');
      equal(bank.Questions[0].Type, 'multiple_choice', '缺省 type 迁移');
      equal(bank.Questions[0].MaxScore, 1, '旧题固定 1 分');
      equal(bank.Questions[1].Answers.join(','), 'A,C', '旧多选答案解析');
      equal(bank.Questions[2].Answers[0], 'T', '旧判断答案解析');
      equal(bank.Questions[0].Blanks.length, 0, '旧题不产生填空');
      var expected = '<text>单选</text><option id="A">甲</option><option id="B">乙</option><answer>B</answer>';
      check(expected.indexOf('单选') > 0, 'fixture');
      var bank2 = C.parseXml('<quiz title="旧版2">' + oldXml.slice(oldXml.indexOf('<question>'), oldXml.indexOf('<question type="multiple_choice"')) + '</quiz>', 'one.xml');
      equal(bank2.Questions[0].Id, bank.Questions[0].Id, '旧题 ID 由旧 canonical 规则生成');
    });

    test('非法填空题 XML 全部拒绝并指出原因', function () {
      var cases = [
        '<quiz><question type="fill_blank"><text>x</text></question></quiz>',
        '<quiz><question type="fill_blank"><text>x</text><blank id="a" mode="exact"><answer>x</answer></blank></question></quiz>',
        '<quiz><question type="fill_blank"><text>[[a]] [[a]]</text><blank id="a" mode="exact"><answer>x</answer></blank></question></quiz>',
        '<quiz><question type="fill_blank"><text>[[a]]</text><blank id="a" mode="exact"><answer>x</answer></blank><blank id="a" mode="exact"><answer>y</answer></blank></question></quiz>',
        '<quiz><question type="fill_blank"><text>[[a]]</text><blank id="a" mode="fuzzy"><answer>x</answer></blank></question></quiz>',
        '<quiz><question type="fill_blank"><text>[[a]]</text><blank id="a" mode="exact"></blank></question></quiz>',
        '<quiz><question type="fill_blank"><text>[[a]]</text><blank id="a" mode="exact"><answer>   </answer></blank></question></quiz>',
        '<quiz><question type="fill_blank"><text>[[a b]]</text><blank id="a b" mode="exact"><answer>x</answer></blank></question></quiz>',
        '<quiz><question type="fill_blank"><text>[[a]]</text><blank id="a" mode="exact" score="0"><answer>x</answer></blank></question></quiz>',
        '<quiz><question type="fill_blank"><text>[[a]]</text><blank id="a" mode="exact" score="101"><answer>x</answer></blank></question></quiz>',
        '<quiz><question type="essay"><text>x</text></question></quiz>',
        '<quiz><question type="fill_blank"><text>[[a]]</text><blank id="a" mode="exact"><answer>x</answer></blank><blank id="b" mode="exact"><answer>y</answer></blank></question></quiz>'
      ];
      cases.forEach(function (xml, index) { reject(function () { C.parseXml(xml, 'bad-' + index + '.xml'); }, '非法填空 XML #' + index + ' 未拒绝'); });
      var many = '<quiz><question type="fill_blank"><text>[[a]]</text><blank id="a" mode="exact">';
      for (var i = 0; i < 13; i++) many += '<answer>a' + i + '</answer>';
      reject(function () { C.parseXml(many + '</blank></question></quiz>', 'many.xml'); }, '超过 12 个标准答案未拒绝');
    });

    test('exact：标准答案优先、预设同义答案可用，不做大小写或空白归一化', function () {
      var t = fresh(), bank = t.bank, state = t.state;
      var attempt = submitDraft(state, bank, ['X=1', 'Not Found', '动态主机配置协议', 'UDP 67']);
      equal(attempt.Status, 'correct', '全对状态'); equal(attempt.Score, 4, '全对得分'); equal(state.Wrongs.length, 0, '全对不计错题');
      t = fresh(); state = t.state; bank = t.bank;
      attempt = submitDraft(state, bank, ['x=1', 'Not Found', '动态主机配置协议', 'UDP 67']);
      equal(attempt.Blanks[0].Status, 'incorrect', 'exact 错大小写');
      equal(attempt.Status, 'partially_correct', '部分正确状态'); close(attempt.Score, 3, '部分正确得分'); equal(state.Wrongs[0].Count, 1, '部分正确计错一次');
      t = fresh(); attempt = submitDraft(t.state, t.bank, ['EXACT-SYN', 'Not Found', '动态主机配置协议', 'UDP 67']);
      equal(attempt.Blanks[0].Method, 'exact_synonym', 'exact 使用同义答案'); equal(attempt.Status, 'correct', '同义答案得分');
      t = fresh(); attempt = submitDraft(t.state, t.bank, ['X=1 ', 'Not Found', '动态主机配置协议', 'UDP 67']);
      equal(attempt.Blanks[0].Status, 'incorrect', 'exact 不修剪空格');
    });

    test('normalized：NFKC、空白、大小写和有限同义匹配；不做模糊或去标点', function () {
      var t = fresh(), state = t.state, bank = t.bank;
      var attempt = submitDraft(state, bank, ['X=1', '  ｎｏｔ　ｆｏｕｎｄ  ', '动态主机配置协议', 'UDP 67']);
      equal(attempt.Blanks[1].Status, 'correct', 'normalized 全半角与空白');
      equal(attempt.Blanks[1].Method, 'normalized_standard', 'normalized 标准答案匹配');
      equal(attempt.Status, 'correct', '归一化全对');
      t = fresh(); attempt = submitDraft(t.state, t.bank, ['X=1', 'Not_Found', '动态主机配置协议', 'UDP 67']);
      equal(attempt.Blanks[1].Status, 'incorrect', 'normalized 不去除标点/下划线');
      t = fresh(); attempt = submitDraft(t.state, t.bank, ['X=1', ' nf-ok ', '动态主机配置协议', 'UDP 67']);
      equal(attempt.Blanks[1].Method, 'normalized_synonym', 'normalized 同义答案匹配');
      equal(attempt.Blanks[1].Status, 'correct', 'normalized 同义词得分');
      t = fresh(); attempt = submitDraft(t.state, t.bank, ['X=1', 'not found', ' 动态主机配置协议 ', 'UDP 67']);
      equal(attempt.Blanks[1].Status, 'correct', 'normalized 大小写'); equal(attempt.Blanks[2].Method, 'normalized_standard', 'semantic 在调用 AI 前做本地归一化');
      equal(C.pendingItems(t.state).length, 0, 'semantic 本地命中不产生待批阅');
    });

    test('semantic：精确/同义/归一化优先，未命中才进入待批阅且不自动判错', function () {
      var t = fresh(), state = t.state, bank = t.bank;
      var attempt = submitDraft(state, bank, ['X=1', 'Not Found', '它会自动分配 IP 地址。', 'UDP 67']);
      equal(attempt.Status, 'pending', '未命中状态'); equal(attempt.Blanks[2].Status, 'pending', '空状态'); close(attempt.Score, 3, '已判分'); close(attempt.MaxScore, 4, '满分');
      equal(state.Wrongs.length, 0, '待批阅不计错题'); equal(C.pendingItems(state).length, 1, '待批阅数量');
      var item = C.pendingItems(state)[0];
      equal(item.blankId, 'c', '待批阅空 ID'); equal(item.questionId, bank.Questions[0].Id, '待批阅题目 ID'); check(item.answer === undefined && item.apiKey === undefined, '待批阅项不得包含答案输出或 API Key 字段');
      check(JSON.stringify(item).indexOf('sk-') < 0, '待批阅项不得含 API Key');
      equal(C.sessionStats(bank, state.Active).pending, 1, '统计待批阅题'); equal(C.sessionStats(bank, state.Active).score, 3, '统计已判分');

      t = fresh(); attempt = submitDraft(t.state, t.bank, ['X=1', 'Not Found', '动态主机设置协议', 'UDP 67']);
      equal(attempt.Blanks[2].Method, 'exact_synonym', 'semantic 先命中同义'); equal(C.pendingItems(t.state).length, 0, '同义命中不调用 AI');
      equal(attempt.Status, 'correct', '同义命中全对');
    });

    test('AI 语义写回：正确/部分/错误/待复核、整题得分与幂等', function () {
      var t = fresh(), state = t.state, bank = t.bank;
      var attempt = submitDraft(state, bank, ['X=1', 'Not Found', '它会自动分配 IP 地址。', 'UDP 67']);
      var item = C.pendingItems(state)[0];
      var result = C.applyAIGrades(state, [aiResult(item, 'partially_correct', 0.5, '核心接近但缺少中文全称。')], 'auto');
      equal(result.applied, 1, 'AI 部分结果应用'); equal(attempt.Status, 'partially_correct', 'AI 部分正确整题状态'); close(attempt.Score, 3.5, 'AI 部分得分'); equal(state.Wrongs.length, 1, 'AI 部分正确计入错题'); equal(state.Wrongs[0].Count, 1, 'AI 部分正确只计一次');
      var again = C.applyAIGrades(state, [aiResult(item, 'correct', 1, '改判')], 'auto');
      equal(again.applied, 0, '已完成判分不重复应用'); equal(again.skipped, 1, '重复结果跳过'); close(attempt.Score, 3.5, '重复结果不改分'); equal(state.Wrongs[0].Count, 1, '重复结果不重复计错');
      equal(C.pendingItems(state).length, 0, '写回后待批阅清空');
      var wrong = C.applyAIGrades(state, [aiResult(item, 'incorrect', 0, '错误')], 'auto');
      equal(wrong.skipped, 1, '已判分结果不能被后续 AI 覆盖');
      t = fresh(); state = t.state; bank = t.bank; attempt = submitDraft(state, bank, ['X=1', 'Not Found', '它会自动分配 IP 地址。', 'UDP 67']); item = C.pendingItems(state)[0];
      result = C.applyAIGrades(state, [aiResult(item, 'review', 0, '无法可靠判定')], 'auto');
      equal(result.applied, 1, 'AI 待复核应用'); equal(attempt.Status, 'review', '整题待复核'); equal(attempt.Blanks[2].Status, 'review', '空待复核'); equal(state.Wrongs.length, 0, '待复核不计错题'); equal(attempt.Score, 3, '待复核不计分');
      C.resolvePending(state, attempt.AttemptId, 'c', 'correct'); equal(attempt.Status, 'correct', '人工复核后整题正确'); equal(attempt.Score, 4, '人工复核后满分'); equal(state.Wrongs.length, 0, '人工正确不计错题');
      reject(function () { C.resolvePending(state, attempt.AttemptId, 'c', 'incorrect'); }, '已判分空不能被重复修改');
    });

    test('AI 返回非法结构/错 ID/越界分值会被核心拒绝且不产生错误计分', function () {
      var t = fresh(), state = t.state, bank = t.bank, attempt = submitDraft(state, bank, ['X=1', 'Not Found', '它会自动分配 IP 地址。', 'UDP 67']), item = C.pendingItems(state)[0];
      var wrongQuestion = aiResult(item, 'correct', 1, 'x'); wrongQuestion.QuestionId = 'other';
      var rejected = C.applyAIGrades(state, [wrongQuestion], 'auto'); equal(rejected.rejected, 1, '错题目 ID 被拒绝'); equal(attempt.Status, 'pending', '错题目 ID 不改变状态'); equal(state.Wrongs.length, 0, '拒绝结果不计错题');
      var badScore = aiResult(item, 'correct', 0, 'x');
      rejected = C.applyAIGrades(state, [badScore], 'auto'); equal(rejected.rejected, 1, 'correct 分数不足被拒绝'); equal(attempt.Status, 'pending', '非法分值不改变状态');
      var badStatus = aiResult(item, 'pending', 0, 'x');
      rejected = C.applyAIGrades(state, [badStatus], 'auto'); equal(rejected.rejected, 1, '非法 AI 状态被拒绝');
      var wrongMax = aiResult(item, 'correct', 1, 'x'); wrongMax.MaxScore = 2;
      rejected = C.applyAIGrades(state, [wrongMax], 'auto'); equal(rejected.rejected, 1, '错误满分被拒绝');
      equal(C.pendingItems(state).length, 1, '非法结果全部保留待批阅');
    });

    test('批阅模式 confirm：AI 只提供建议，人工确认后一次性写回成绩和错题', function () {
      var t = fresh(), state = t.state, bank = t.bank, attempt = submitDraft(state, bank, ['X=1', 'Not Found', '它会自动分配 IP 地址。', 'UDP 67']), item = C.pendingItems(state)[0];
      var result = C.applyAIGrades(state, [aiResult(item, 'incorrect', 0, '功能描述不是中文全称。')], 'confirm');
      equal(result.applied, 1, '建议应用'); equal(attempt.Status, 'review', '确认模式保持待复核'); equal(attempt.Score, 3, '建议不计分'); equal(state.Wrongs.length, 0, '建议不计错题'); equal(attempt.Blanks[2].SuggestedStatus, 'incorrect', '保存 AI 建议'); equal(attempt.Blanks[2].SuggestedScore, 0, '保存建议分值');
      var items = C.pendingItems(state); equal(items.length, 1, '建议模式仍在待批阅'); equal(items[0].suggestedStatus, 'incorrect', '待批阅暴露建议');
      C.resolvePending(state, attempt.AttemptId, 'c', 'suggestion'); equal(attempt.Status, 'partially_correct', '采用建议后状态'); equal(attempt.Score, 3, '采用建议后得分'); equal(state.Wrongs.length, 1, '采用错误建议计错题'); equal(state.Wrongs[0].Count, 1, '只计一次');
      reject(function () { C.resolvePending(state, attempt.AttemptId, 'c', 'suggestion'); }, '重复采用建议被拒绝');
      var late = C.applyAIGrades(state, [aiResult(item, 'correct', 1, 'late')], 'auto');
      equal(late.skipped, 1, '已完成的结果不再交给 AI'); equal(late.applied, 0, '已完成的结果不被 AI 覆盖');
      equal(state.Wrongs[0].Count, 1, '重复确认不重复计错');
      // A pending answer can be manually judged correct without any AI suggestion.
      var other = fresh(), otherState = other.state, otherBank = other.bank, otherAttempt = submitDraft(otherState, otherBank, ['X=1', 'Not Found', '它会自动分配 IP 地址。', 'UDP 67']);
      C.resolvePending(otherState, otherAttempt.AttemptId, 'c', 'correct');
      equal(otherAttempt.Status, 'correct', '人工判对'); equal(otherAttempt.Score, 4, '人工判对满分'); equal(otherState.Wrongs.length, 0, '人工判对不计错');
    });

    test('多空、多标准答案按空独立得分，整题显示部分正确与错误', function () {
      var t = fresh(), state = t.state, bank = t.bank;
      var attempt = submitDraft(state, bank, ['wrong', 'Not Found', '动态主机配置协议', 'wrong']);
      equal(attempt.Status, 'partially_correct', '多空部分正确'); close(attempt.Score, 2, '按空汇总'); close(attempt.MaxScore, 4, '整题满分');
      equal(attempt.Blanks.map(function (b) { return b.Status; }).join(','), 'incorrect,correct,correct,incorrect', '每空独立状态');
      equal(state.Wrongs.length, 1, '部分正确计一道错题'); equal(state.Wrongs[0].LastAttempt.Blanks.length, 4, '错题保存逐空记录'); equal(state.Wrongs[0].LastSelected.length, 0, '填空错题不伪造选项');
      equal(state.Wrongs[0].LastAttempt.Score, 2, '错题保存最近得分');
      t = fresh(); attempt = submitDraft(t.state, t.bank, ['wrong', 'wrong', '动态主机配置协议', 'wrong']);
      equal(attempt.Status, 'partially_correct', '仅一个空正确也是部分正确'); close(attempt.Score, 1, '仅一个空得分'); equal(t.state.Wrongs.length, 1, '计错一次');
      t = fresh(); attempt = submitDraft(t.state, t.bank, ['wrong', 'wrong', 'wrong', 'wrong']);
      equal(attempt.Status, 'pending', '未匹配的 semantic 空先待批阅');
      var pendingItem = C.pendingItems(t.state)[0];
      C.applyAIGrades(t.state, [aiResult(pendingItem, 'incorrect', 0, '不含中文全称。')], 'auto');
      equal(attempt.Status, 'incorrect', '所有空错误'); close(attempt.Score, 0, '全错零分');
      equal(t.state.Wrongs.length, 1, '全错只增加一道错题');
    });

    test('错题次数：每次非全对只加一次，重做正确保留历史次数，重复提交不重复', function () {
      var t = fresh(), state = t.state, bank = t.bank, q = bank.Questions[0];
      submitDraft(state, bank, ['wrong', 'Not Found', '动态主机配置协议', 'UDP 67']);
      equal(state.Wrongs[0].Count, 1, '首次部分正确加一次');
      state.Active = C.createSession(bank, 1, 1, 1, false, '再练');
      submitDraft(state, bank, ['X=1', 'wrong', '动态主机配置协议', 'UDP 67']);
      equal(state.Wrongs[0].Count, 2, '第二次部分正确再加一次');
      state.Active = C.createSession(bank, 1, 1, 1, false, '再练');
      submitDraft(state, bank, ['X=1', 'Not Found', '动态主机配置协议', 'UDP 67']);
      equal(state.Wrongs[0].Count, 2, '之后答对保留历史次数');
      reject(function () { submitDraft(state, bank, ['X=1', 'Not Found', '动态主机配置协议', 'UDP 67']); }, '同一题重复提交被拒绝');
      equal(state.Wrongs[0].Count, 2, '重复提交不增加次数');
    });

    test('答题进度/草稿/立即评分与填空题恢复', function () {
      var t = fresh(), state = t.state, bank = t.bank;
      state.ImmediateScoring = true; state.AllowPreviousQuestion = false;
      var attempt = submitDraft(state, bank, ['X=1', 'Not Found', '它会自动分配 IP 地址。', 'UDP 67']);
      equal(state.Active.FeedbackPending, true, '立即评分停留'); equal(C.current(bank, state.Active).Id, bank.Questions[0].Id, '反馈仍显示当前题'); equal(state.Active.Draft.length, 0, '反馈时不保留草稿');
      var restored = C.validateState(clone(state)); equal(restored.Active.FeedbackPending, true, '恢复反馈状态'); equal(restored.Active.Attempts[0].Blanks[2].Status, 'pending', '恢复待批阅空');
      C.advance(restored); equal(restored.Active.FeedbackPending, false, '下一题解除反馈'); equal(C.current(restored.Banks[0], restored.Active).Id, bank.Questions[1].Id, '下一题'); check(restored.Active.Draft.join('') === '', '下一题草稿为空'); equal(restored.Active.Position, 1, '位置');
      equal(submitDraft(clone(restored), restored.Banks[0], ['']).Status, 'incorrect', '空答案直接判错');
      var completeDraft = ['传输控制协议'];
      var second = submitDraft(restored, restored.Banks[0], completeDraft);
      equal(second.Status, 'correct', '第二题语义精确命中'); equal(restored.Active.Completed, true, '完成答题');
    });

    test('上一题回顾：已答题目只读查看，下一题回到当前题，不改变进度、成绩或错题', function () {
      var t = fresh(), state = t.state, bank = t.bank;
      equal(C.canGoPrevious(state.Active), false, '第一题之前没有上一题');
      reject(function () { C.goPrevious(state); }, '第一题不能继续往前');
      var first = submitDraft(state, bank, ['X=1', 'Not Found', '动态主机配置协议', 'UDP 67']);
      equal(first.Status, 'correct', '第一题提交');
      equal(state.Active.Position, 1, '当前进度进入第二题');
      equal(C.canGoPrevious(state.Active), true, '第二题可返回上一题');
      equal(C.goPrevious(state), 0, '返回第一题');
      equal(C.isReviewing(state.Active), true, '进入回顾状态');
      equal(C.displayedIndex(state.Active), 0, '显示位置为第一题');
      equal(C.displayed(bank, state.Active).Id, bank.Questions[0].Id, '显示上一题');
      equal(C.current(bank, state.Active).Id, bank.Questions[1].Id, '实际当前题仍是第二题');
      equal(C.displayedAttempt(state.Active).QuestionId, bank.Questions[0].Id, '显示上一题作答');
      reject(function () { C.goPrevious(state); }, '回顾第一题时不能再往前');
      reject(function () { C.submit(state, bank); }, '回顾时不能提交下一题答案');
      reject(function () { C.goNextReview(state); C.goNextReview(state); }, '回到当前题后不能继续回顾前进');
      C.goPrevious(state);
      var saved = C.validateState(clone(state));
      equal(saved.Active.ViewIndex, 0, '回顾位置可保存恢复');
      equal(C.isReviewing(saved.Active), true, '恢复后仍在回顾');
      C.goNextReview(saved);
      equal(C.isReviewing(saved.Active), false, '下一题退出回顾');
      equal(C.displayedIndex(saved.Active), 1, '回到当前待答题');
      equal(saved.Active.Position, 1, '提交进度未变'); equal(saved.Active.Attempts.length, 1, '作答记录未变');
      equal(C.score(saved.Active), 4, '成绩未变'); equal(saved.Wrongs.length, 0, '错题未变');
      C.goPrevious(saved); C.goCurrent(saved);
      equal(C.isReviewing(saved.Active), false, '回到当前题'); equal(saved.Active.ViewIndex, null, '清除回顾位置');
      C.goPrevious(saved); C.archiveActive(saved);
      equal(saved.Active, null, '归档清空当前进度'); equal(saved.History[0].ViewIndex, null, '归档清除回顾位置');
      // A review position must point at a submitted question and never at the next unanswered one.
      var badSource = fresh(); submitDraft(badSource.state, badSource.bank, ['X=1', 'Not Found', '动态主机配置协议', 'UDP 67']);
      var bad = clone(badSource.state); bad.Active.ViewIndex = 2; reject(function () { C.validateState(bad); }, '越界回顾位置被拒绝');
      var bad2 = clone(badSource.state); bad2.Active.ViewIndex = -1; reject(function () { C.validateState(bad2); }, '负数回顾位置被拒绝');
    });

    test('上一题与立即评分互斥，旧数据默认值和设置校验符合预期', function () {
      var freshState = C.createState();
      equal(freshState.AllowPreviousQuestion, true, '新状态默认允许上一题'); equal(freshState.ImmediateScoring, false, '新状态默认不立即评分');
      var t = fresh(), state = t.state;
      submitDraft(state, t.bank, ['X=1', 'Not Found', '动态主机配置协议', 'UDP 67']);
      var both = clone(state); both.AllowPreviousQuestion = true; both.ImmediateScoring = true;
      var valid = C.validateState(both);
      equal(valid.AllowPreviousQuestion, true, '互斥校验保留上一题'); equal(valid.ImmediateScoring, false, '互斥校验关闭立即评分');
      valid.Active.ViewIndex = 0; C.validateState(valid);
      var noPrevious = clone(state); delete noPrevious.AllowPreviousQuestion; noPrevious.ImmediateScoring = true;
      var migrated = C.validateState(noPrevious);
      equal(migrated.AllowPreviousQuestion, false, '旧版立即评分数据默认关闭上一题'); equal(migrated.ImmediateScoring, true, '旧版立即评分保留');
      noPrevious = clone(state); delete noPrevious.AllowPreviousQuestion; noPrevious.ImmediateScoring = false;
      migrated = C.validateState(noPrevious);
      equal(migrated.AllowPreviousQuestion, true, '旧版普通数据默认开启上一题'); equal(migrated.ImmediateScoring, false, '旧版普通数据保持普通模式');
      var forced = fresh(); forced.state.AllowPreviousQuestion = false; forced.state.ImmediateScoring = true;
      reject(function () { C.goPrevious(forced.state); }, '关闭上一题/开启立即评分时不能返回上一题');
      var previewState = clone(fresh().state); previewState.Active.ViewIndex = 0; previewState.AllowPreviousQuestion = false; previewState.ImmediateScoring = true;
      reject(function () { C.goPrevious(previewState); }, '立即评分下不能返回上一题');
      // Real immediate scoring requires previous-question mode to be off.
      var quick = fresh(); quick.state.ImmediateScoring = true; quick.state.AllowPreviousQuestion = true;
      var submitted = submitDraft(quick.state, quick.bank, ['X=1', 'Not Found', '动态主机配置协议', 'UDP 67']);
      equal(submitted.Status, 'correct', '提交');
      equal(quick.state.Active.FeedbackPending, false, '上一题模式开启时不会进入立即评分反馈');
    });

    test('历史归档、历史中的待批阅写回、题库编辑/删除的关联处理', function () {
      var t = fresh(), state = t.state, bank = t.bank;
      var pendingAttempt = submitDraft(state, bank, ['X=1', 'Not Found', '它会自动分配 IP 地址。', 'UDP 67']);
      equal(pendingAttempt.Status, 'pending', '待批阅');
      var entry = C.archiveActive(state);
      check(!!entry, '应生成历史记录'); equal(state.Active, null, '归档后清空当前进度'); equal(state.History.length, 1, '历史条数');
      equal(entry.Completed, true, '归档标记完成'); equal(entry.FeedbackPending, false, '归档清除反馈'); equal(entry.Draft.length, 0, '归档清空草稿'); equal(C.pendingItems(state).length, 1, '历史中的待批阅可恢复');
      var items = C.pendingItems(state); equal(items[0].sessionId, entry.SessionId, '历史待批阅携带会话 ID');
      var result = C.applyAIGrades(state, [aiResult(items[0], 'incorrect', 0, '功能描述不是全称。')], 'auto');
      equal(result.applied, 1, '历史待批阅 AI 写回'); equal(state.History[0].Attempts[0].Status, 'partially_correct', '历史状态更新'); equal(state.History[0].Attempts[0].Score, 3, '历史得分更新'); equal(state.Wrongs.length, 1, '历史写回计入错题');
      var validated = C.validateState(clone(state)); equal(validated.History.length, 1, '历史备份校验');
      var renamed = C.renameBank(state, bank.Id, '改名后的填空');
      equal(renamed.Questions[0].Id, bank.Questions[0].Id, '重命名保留题目 ID'); equal(state.History.length, 1, '重命名保留历史'); equal(state.Wrongs.length, 1, '重命名保留错题');
      var changedXml = FIXTURE.replace('必须填写中文全称。</requirement>', '必须填写中文全称或官方认可的英文缩写。</requirement>');
      var changed = C.replaceBank(state, bank.Id, '改名后的填空', changedXml);
      check(changed.Id !== bank.Id, '修改填空内容应改变题库 ID'); equal(changed.Questions[0].Id !== bank.Questions[0].Id, true, '修改的空题应改变题目 ID'); equal(state.History.length, 0, '受影响历史记录被移除'); equal(state.Wrongs.length, 0, '受影响错题记录被移除');
      C.deleteBank(state, changed.Id); equal(state.History.length, 0, '删除题库清除历史');
    });

    test('旧版状态迁移：保留题库/题目 ID、错题、进度，补默认值并清除任何意外密钥字段', function () {
      var oldBank = { Id: 'legacy-bank', Name: '旧版题库', Xml: '<quiz title="旧版"><question><text>旧题</text><option id="A">对</option><option id="B">错</option><answer>A</answer></question></quiz>', ImportedAt: '2025-01-01T00:00:00.000Z', Questions: [{ Id: 'legacy-q', Number: 1, Text: '旧题', Explanation: '', Options: [{ Id: 'A', Text: '对' }, { Id: 'B', Text: '错' }], Answers: ['A'] }] };
      var old = {
        Banks: [oldBank], SelectedBankId: 'legacy-bank',
        Wrongs: [{ BankId: 'legacy-bank', QuestionId: 'legacy-q', Count: 3, LastSelected: ['B'], LastAt: '' }],
        Active: { BankId: 'legacy-bank', Mode: '顺序练习', QuestionIds: ['legacy-q'], Attempts: [{ QuestionId: 'legacy-q', Selected: ['B'], Correct: false }], Position: 1, Draft: [], Completed: true, FeedbackPending: false },
        AI: { Enabled: true, Model: 'deepseek-v4-pro', Mode: 'confirm', ApiKey: 'sk-legacy-unexpected', apiKey: 'sk-legacy-unexpected', Token: 'sk-legacy-unexpected' },
        apiKey: 'sk-top-unexpected', DEEPSEEK_API_KEY: 'sk-top-unexpected'
      };
      var migrated = C.validateState(old);
      equal(migrated.Banks[0].Id, 'legacy-bank', '旧题库 ID'); equal(migrated.Banks[0].Questions[0].Id, 'legacy-q', '旧题目 ID'); equal(migrated.Wrongs[0].Count, 3, '旧错题次数'); equal(migrated.Active.BankId, 'legacy-bank', '旧进度引用');
      equal(migrated.Banks[0].Questions[0].Type, 'multiple_choice', '补题型'); equal(migrated.Banks[0].Questions[0].MaxScore, 1, '补满分'); equal(migrated.SelectedBankId, 'legacy-bank', '保留选中题库'); equal(migrated.ShowAnswers, false, '补显示设置'); equal(migrated.ImmediateScoring, false, '补立即评分');
      check(Array.isArray(migrated.History) && migrated.History.length === 0, '补历史'); equal(migrated.AI.Provider, 'DEEPSEEK', '默认服务'); equal(migrated.AI.IgnoreCase, true, '默认忽略大小写');
      check(migrated.Active.Attempts[0].Status === 'incorrect' && migrated.Active.Attempts[0].Score === 0, '旧作答迁移'); check(!!migrated.Active.SessionId && !!migrated.Active.Attempts[0].AttemptId, '补记录 ID');
      var serialized = JSON.stringify(migrated); check(serialized.indexOf('sk-legacy-unexpected') < 0 && serialized.indexOf('sk-top-unexpected') < 0, '备份/状态不得保留意外 Key'); check(migrated.AI.ApiKey === undefined && migrated.apiKey === undefined, '意外 Key 字段应被剥离');
      var roundtrip = C.validateState(JSON.parse(serialized)); equal(roundtrip.Wrongs.length, 1, '迁移后备份恢复');
    });

    test('状态校验拒绝被篡改的填空判分、重复历史与非法错题引用', function () {
      var t = fresh(), state = t.state, bank = t.bank;
      submitDraft(state, bank, ['X=1', 'Not Found', '它会自动分配 IP 地址。', 'UDP 67']);
      var valid = C.validateState(clone(state)); equal(valid.Active.Attempts[0].Status, 'pending', '合法待批阅');
      var bad = clone(state); bad.Active.Attempts[0].Blanks[2].Score = 1; reject(function () { C.validateState(bad); }, '待批阅空伪造分数');
      bad = clone(state); bad.Active.Attempts[0].Score = 4; reject(function () { C.validateState(bad); }, '整题分数不一致');
      bad = clone(state); bad.Banks[0].Questions[0].Blanks[1].Mode = 'fuzzy'; reject(function () { C.validateState(bad); }, '非法模式');
      bad = clone(state); bad.Wrongs.push({ BankId: bank.Id, QuestionId: bank.Questions[0].Id, Count: 1, LastSelected: [], LastAt: '' }); reject(function () { C.validateState(bad); }, '填空错题缺少 LastAttempt');
      var archived = fresh(); submitDraft(archived.state, archived.bank, ['X=1', 'Not Found', '动态主机配置协议', 'UDP 67']); C.archiveActive(archived.state);
      var duplicate = clone(archived.state); duplicate.Active = clone(duplicate.History[0]); reject(function () { C.validateState(duplicate); }, '当前进度与历史重复');
      var ok = C.validateState(clone(archived.state)); equal(ok.History.length, 1, '合法历史');
    });

    test('填空草稿、多空输入数量和空值在持久化校验中得到保护', function () {
      var t = fresh(), state = t.state, bank = t.bank;
      state.Active.Draft = ['X=1', '', '', ''];
      equal(C.submit(clone(state), bank).Blanks[2].Status, 'incorrect', '空答案不进入 AI 队列');
      var saved = C.validateState(clone(state)); equal(saved.Active.Draft.length, 4, '保存前补全空草稿数组'); equal(saved.Active.Draft[1], '', '保留未填草稿');
      state.Active.Draft = ['X=1', 'Not Found', '动态主机配置协议', 'UDP 67', 'extra'];
      reject(function () { C.submit(state, bank); }, '多余草稿被拒绝');
      var invalidDraft = clone(state); invalidDraft.Active.Draft = ['X=1', 2, '', 'UDP 67']; reject(function () { C.validateState(invalidDraft); }, '非字符串草稿被拒绝');
    });

    test('性能与规模边界：空 ID 占位符精确定位、题量与分值上限', function () {
      var t = fresh(), bank = t.bank;
      equal(bank.Questions[0].Blanks[1].Requirement, '忽略大小写与空白。', 'requirement 解析');
      var many = '<quiz><question type="fill_blank">';
      var text = '', blanks = '';
      for (var i = 0; i < 15; i++) { text += '[[' + 'b' + i + ']] '; blanks += '<blank id="b' + i + '" mode="exact"><answer>a' + i + '</answer></blank>'; }
      many += '<text>' + text + '</text>' + blanks + '</question></quiz>';
      var parsed = C.parseXml(many, 'multi.xml'); equal(parsed.Questions[0].Blanks.length, 15, '15 空解析'); equal(parsed.Questions[0].MaxScore, 15, '15 空满分');
      var overText = '', overBlanks = '';
      for (var j = 0; j < 11; j++) { overText += '[[x' + j + ']] '; overBlanks += '<blank id="x' + j + '" mode="exact" score="100"><answer>v' + j + '</answer></blank>'; }
      var over = '<quiz><question type="fill_blank"><text>' + overText + '</text>' + overBlanks + '</question></quiz>';
      reject(function () { C.parseXml(over, 'over.xml'); }, '整题超过 1000 分应拒绝');
    });

    var linuxXml = '<ncre_linux_fill_bank title="Linux"><volume id="3"><question source="资料 1">' +
      '<prompt>命令 &amp; 用法</prompt><correct_answer>pwd / /bin/pwd；foo 或 bar</correct_answer>' +
      '<accepted_answer>cwd</accepted_answer><analysis>解析</analysis></question></volume></ncre_linux_fill_bank>';
    test('Linux 导入、参考答案拆分、卷和来源、判分设置', function () {
      var t = fresh(linuxXml), q = t.bank.Questions[0];
      equal(q.Category, '第3卷', '卷号');
      equal(q.Source, '资料 1', '来源');
      equal(q.Explanation, '解析', '解析');
      equal(q.MaxScore, 10, '默认分值');
      var hit = submitDraft(t.state, t.bank, [' 【 “ PwD ” 】 ']);
      equal(hit.Score, 10, '首尾符号');
      equal(hit.Blanks[0].ByAI, false, '本地判分');
      equal(hit.Blanks[0].Confidence, 1, '本地置信度');
      equal(C.pendingItems(t.state).length, 0, '本地命中跳过 AI');
      t = fresh(linuxXml);
      equal(submitDraft(t.state, t.bank, ['cwd']).Status, 'correct', '备选答案');
      t = fresh(linuxXml);
      equal(submitDraft(t.state, t.bank, ['【；】']).Status, 'incorrect', '空答案');
      equal(C.pendingItems(t.state).length, 0, '空答案不请求 AI');
      t = fresh(linuxXml);
      t.state.AI.IgnoreCase = false;
      equal(submitDraft(t.state, t.bank, ['PWD']).Status, 'review', '大小写敏感');
      equal(C.normalizeFillAnswer(' （ cat   -a ） '), 'cat -a', '空白压缩');
      equal(C.normalizeFillAnswer('PWD.'), 'pwd.', '保留英文句点');
      equal(C.normalizeFillAnswer('ＰＷＤ'), 'ｐｗｄ', '不做宽窄字符转换');
    });
    test('NVVocab 待复核、失败重试、AI 判定写回和错题去重', function () {
      var t = fresh(linuxXml), state = t.state;
      submitDraft(state, t.bank, ['no']);
      var item = C.pendingItems(state)[0];
      equal(item.referenceAnswer, 'pwd / /bin/pwd；foo 或 bar', '参考答案');
      equal(item.explanation, '解析', '上下文');
      equal(state.Wrongs.length, 0, '待复核不计错题');
      var result = { AttemptId:item.attemptId, QuestionId:item.questionId, BlankId:item.blankId,
        Status:'review', Reason:'网络失败', ByAI:false, Confidence:0 };
      equal(C.applyAIGrades(state, [result]).applied, 1, '异常待复核');
      equal(C.pendingItems(state)[0].byAI, false, '失败来源标记');
      C.archiveActive(state);
      state = C.validateState(clone(state));
      result.Status = 'incorrect'; result.ByAI = true; result.Confidence = 0.83; result.Reason = '命令用途不同';
      equal(C.applyAIGrades(state, [result, result]).applied, 1, '重复结果只写回一次');
      equal(state.Wrongs[0].Count, 1, '错题只记一次');
      var restored = C.validateState(clone(state)), record = restored.History[0].Attempts[0].Blanks[0];
      equal(record.ByAI, true, '备份保留来源');
      equal(record.Confidence, 0.83, '备份保留置信度');
      equal(record.Reason, result.Reason, '备份保留判定原因');
    });
    test('选择题混排、人工和 AI 判对、分数持久化', function () {
      var t = fresh('<quiz><question type="fill_blank" score="120"><text>x</text><reference_answer>a</reference_answer></question>' +
        '<question type="multiple_choice"><text>y</text><option id="A">1</option><option id="B">2</option><answer>A</answer></question></quiz>');
      submitDraft(t.state, t.bank, ['other']);
      var item = C.pendingItems(t.state)[0];
      var reply = { AttemptId:item.attemptId, QuestionId:item.questionId, BlankId:item.blankId, Status:'correct', ByAI:true, Confidence:1.4, Reason:'等价' };
      equal(C.applyAIGrades(t.state, [reply]).rejected, 1, '无效置信度不计分');
      equal(C.pendingItems(t.state).length, 1, '无效结果仍可复核');
      reply.Confidence = 0.9;
      C.resolvePending(clone(t.state), item.attemptId, item.blankId, 'correct');
      equal(C.applyAIGrades(t.state, [reply]).applied, 1, 'AI 判对');
      submitDraft(t.state, t.bank, ['A']);
      var saved = C.validateState(clone(t.state));
      equal(C.score(saved.Active), 121, '混合题库总分');
      equal(saved.Wrongs.length, 0, '判对不计错题');
    });
    output.done = true;
    return output;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = run;
  else root.runFillTests = run;
}(typeof window !== 'undefined' ? window : this));
