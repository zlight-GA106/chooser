/* NVVocab AiPracticeGateway. Credentials are bound to one endpoint in page memory. */
(function (root) {
  'use strict';
  var prompt = "你是考试填空题的等价答案复核器。只能判断用户答案是否与给定参考答案在语义、命令效果或标准写法上等价，禁止自行创造新答案。\n\n对命令、参数、路径、变量和符号采用严格判定。参考答案与可接受答案优先；无法确定时必须返回 review。只返回 JSON，结构为 {\"result\":\"correct|incorrect|review\",\"reason\":\"简短原因\",\"confidence\":0.0}，不得输出其他内容。";
  var key = '', bound = '';
  function defaults() {
    return { Provider: 'DEEPSEEK', BaseUrl: 'https://api.deepseek.com', Model: 'deepseek-v4-flash', Prompt: prompt, IgnoreCase: true };
  }
  function base(settings) {
    return String(settings.BaseUrl || '').trim().replace(/\/+$/, '');
  }
  function clearKey() { key = ''; bound = ''; }
  function setKey(value, settings) {
    var nextKey = String(value || '').trim();
    if (nextKey && !/^[!-~]+$/.test(nextKey)) throw new Error('API Key 包含无效字符，请重新填写。');
    key = nextKey;
    bound = base(settings || defaults());
  }
  function hasKey() { return !!key; }

  function request(settings, messages, tokens) {
    return Promise.resolve().then(function () {
      var address = base(settings), url;
      try { url = new URL(address); } catch (_) { throw new Error('AI 服务地址无效。'); }
      if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname))) ||
          url.username || url.password || url.search || url.hash) throw new Error('请填写 HTTPS 服务地址或本机测试地址。');
      if (!key || bound !== address || !/^[!-~]+$/.test(key)) throw new Error('请为当前服务重新填写有效的 API Key。');
      if (!settings.Model.trim()) throw new Error('请填写模型名称。');
      var body = { model: settings.Model, messages: messages, temperature: 0, max_tokens: tokens, stream: false };
      if (settings.Provider === 'DEEPSEEK') body.thinking = { type: 'disabled' };
      var controller = root.AbortController && new root.AbortController();
      var options = {
        method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify(body)
      };
      if (controller) options.signal = controller.signal;
      return new Promise(function (resolve, reject) {
        // A stalled connection and a slow completion have different deadlines.
        function timeout() {
          if (controller) controller.abort();
          reject(new Error('AI 服务超时。'));
        }
        var timer = setTimeout(timeout, 20000);
        root.fetch(address + '/chat/completions', options).then(function (response) {
          clearTimeout(timer);
          timer = setTimeout(timeout, 120000);
          if (response.redirected) throw new Error('AI 服务发生重定向。');
          if (!response.ok) throw new Error(response.status === 402 ? 'AI 服务余额不足。' : 'AI 请求失败，HTTP ' + response.status);
          return response.json().catch(function () { throw new Error('AI 响应解析失败。'); });
        }, function () { throw new Error('无法连接 AI 服务，请检查网络和服务的跨域设置。'); }).then(function (data) {
          var choice = data && data.choices && data.choices[0], content = choice && choice.message && choice.message.content;
          if (typeof content !== 'string' || !content.trim()) throw new Error('AI 服务返回了空响应。');
          return content.trim();
        }).then(function (content) { clearTimeout(timer); resolve(content); }, function (error) { clearTimeout(timer); reject(error); });
      });
    });
  }
  function test(settings) {
    return request(settings, [{role:'user', content:'Reply with OK only.'}], 4).then(function () { return {ok:true}; });
  }
  function evaluate(settings, item) {
    var secret = key;
    var context = { question: item.questionText, reference_answer: (item.referenceAnswer || item.answers[0]) || '',
      accepted_answers: (item.acceptedAnswers || item.synonyms).slice().sort(), explanation: item.explanation || '', user_answer: item.response };
    function grade(status, reason, confidence, byAI) {
      return { AttemptId:item.attemptId, QuestionId:item.questionId, BlankId:item.blankId,
        Status:status, Score:status === 'correct' ? item.maxScore : 0, MaxScore:item.maxScore,
        Reason:String(reason || 'AI 未提供判定原因').split(secret || '\u0000').join('***').slice(0, 1000), Confidence:confidence, ByAI:byAI };
    }
    if (!item.response.trim()) return Promise.resolve(grade('incorrect', '未填写答案', 1, false));
    if (!settings.Prompt.trim()) return Promise.resolve(grade('review', '请设置阅卷提示词。', 0, false));
    return request(settings, [{role:'system',content:settings.Prompt},{role:'user',content:JSON.stringify(context)}], 180)
      .then(function (content) {
        var data;
        try { data = JSON.parse(content.replace(/^\x60\x60\x60(?:json)?/, '').replace(/\x60\x60\x60$/, '').trim()); }
        catch (_) { throw new Error('AI 响应解析失败。'); }
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('AI 响应格式无效。');
        var status = typeof data.result === 'string' ? data.result.toLowerCase() : 'review';
        if (status !== 'correct' && status !== 'incorrect') status = 'review';
        return grade(status, String(data.reason || '').trim() || 'AI 未提供判定原因', Math.min(1, Math.max(0, Number(data.confidence) || 0)), true);
      }).catch(function (error) {
        return grade('review', error.message || 'AI 服务暂时不可用。', 0, false);
      });
  }
  // One completion per answer, as in the Android practice session.
  function grade(settings, items) {
    var results = [];
    return items.reduce(function (chain, item) {
      return chain.then(function () { return evaluate(settings, item); }).then(function (result) { results.push(result); });
    }, Promise.resolve()).then(function () { return results; });
  }
  root.ChooserAI = { defaults:defaults, test:test, grade:grade, hasKey:hasKey, setKey:setKey, clearKey:clearKey };
})(window);
