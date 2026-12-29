/* EasyChooser AI transport. The API Key lives only in this closure (page memory). */
(function (root) {
  'use strict';
  var apiKey = '';

  function trim(value) { return String(value == null ? '' : value).replace(/^\s+|\s+$/g, ''); }
  function setKey(value) { apiKey = trim(value); }
  function clearKey() { apiKey = ''; }
  function hasKey() { return apiKey.length > 0; }
  function baseUrl() {
    var clean = String(root.location.href).split('#')[0].split('?')[0];
    return clean.substring(0, clean.lastIndexOf('/') + 1);
  }
  function endpoint(path) { return baseUrl() + path; }
  function requestError(message, code, status, retryAfter) {
    var error = new Error(message);
    error.code = code || 'ai_request_failed';
    error.status = status || 0;
    error.retryAfter = retryAfter || 0;
    return error;
  }
  function send(path, payload, timeout) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest(), settled = false;
      function finish(handler, value) { if (!settled) { settled = true; handler(value); } }
      try {
        xhr.open('POST', endpoint(path), true);
        xhr.timeout = timeout || 40000;
        xhr.withCredentials = false;
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.setRequestHeader('Accept', 'application/json');
        xhr.onload = function () {
          var data = null;
          try { data = JSON.parse(xhr.responseText); } catch (error) { data = null; }
          if (xhr.status >= 200 && xhr.status < 300 && data) { finish(resolve, data); return; }
          var detail = data && data.error ? data.error : {};
          finish(reject, requestError(detail.message || ('AI 服务返回错误（HTTP ' + xhr.status + '）。'), detail.code || 'ai_request_failed', xhr.status, Number(xhr.getResponseHeader('Retry-After')) || 0));
        };
        xhr.onerror = function () { finish(reject, requestError('无法连接 AI 代理服务，作答仍保留为待批阅。', 'network_error', 0, 0)); };
        xhr.ontimeout = function () { finish(reject, requestError('AI 阅卷请求超时，作答仍保留为待批阅。', 'timeout', 0, 0)); };
        xhr.onabort = function () { finish(reject, requestError('AI 阅卷请求已取消，作答仍保留为待批阅。', 'aborted', 0, 0)); };
        xhr.send(JSON.stringify(payload));
      } catch (error) { finish(reject, requestError('无法发起 AI 请求，请检查当前浏览器。', 'request_error', 0, 0)); }
    });
  }
  function test(model) {
    if (!apiKey) return Promise.reject(requestError('请先输入 DeepSeek API Key（仅保存在当前页面内存）。', 'missing_api_key', 0, 0));
    return send('api/ai/test', { apiKey: apiKey, model: model }, 40000).then(function (data) {
      if (!data || data.ok !== true) throw requestError('DeepSeek 连接测试未通过。', 'invalid_ai_response', 200, 0);
      return data;
    });
  }
  function grade(model, items) {
    if (!apiKey) return Promise.reject(requestError('当前页面内存中还没有 DeepSeek API Key。', 'missing_api_key', 0, 0));
    if (!items || !items.length) return Promise.resolve([]);
    var payloadItems = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      payloadItems.push({
        attemptId: item.attemptId,
        questionId: item.questionId,
        blankId: item.blankId,
        mode: 'semantic',
        text: item.questionText,
        answers: item.answers,
        synonyms: item.synonyms,
        requirement: item.requirement,
        response: item.response,
        maxScore: item.maxScore
      });
    }
    return send('api/grade', { apiKey: apiKey, model: model, items: payloadItems }, 40000).then(function (data) {
      if (!data || !Array.isArray(data.results) || data.results.length !== payloadItems.length) throw requestError('AI 服务返回的判分结果不完整。', 'invalid_ai_response', 200, 0);
      return data.results.map(function (result) {
        return { AttemptId: result.attemptId, QuestionId: result.questionId, BlankId: result.blankId, Status: result.status, Score: result.score, MaxScore: result.maxScore, Reason: result.reason };
      });
    });
  }

  root.ChooserAI = { setKey: setKey, clearKey: clearKey, hasKey: hasKey, test: test, grade: grade };
}(typeof window !== 'undefined' ? window : this));
