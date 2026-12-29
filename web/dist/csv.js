/* Convert the desktop CSV format to the same validated, editable bank as XML. */
(function (root) {
  'use strict';
  var LIMIT = 32 * 1024 * 1024;
  var headings = ['题目', 'A', 'B', 'C', 'D', '答案', '解析'];
  var required = ['题目', 'A', 'B', '答案'];

  function fail(line, message) {
    throw new Error('CSV 第 ' + line + ' 行：' + message);
  }

  function readRows(text, visit) {
    var position = text.charAt(0) === '\uFEFF' ? 1 : 0, line = 1;
    function newline() {
      if (text.charAt(position++) === '\r' && text.charAt(position) === '\n') position++;
      line++;
    }
    function field() {
      var start = position, firstLine = line, chunks = [];
      if (text.charAt(position) !== '"') {
        while (position < text.length && !/[,\r\n]/.test(text.charAt(position))) {
          if (text.charAt(position) === '"') fail(line, '双引号必须围住整个字段。');
          position++;
        }
        return text.slice(start, position);
      }
      start = ++position;
      while (position < text.length) {
        var ch = text.charAt(position);
        if (ch === '"') {
          chunks.push(text.slice(start, position++));
          if (position === text.length || /[,\r\n]/.test(text.charAt(position))) return chunks.join('');
          if (text.charAt(position) !== '"') fail(line, '结束双引号后应为英文逗号或换行。');
          start = position++;
        } else if (ch === '\r' || ch === '\n') {
          chunks.push(text.slice(start, position), '\n');
          newline();
          start = position;
        } else position++;
      }
      fail(firstLine, '字段开头的双引号没有闭合。');
    }
    while (position < text.length) {
      var row = [], rowLine = line;
      do {
        if (row.length === headings.length) fail(rowLine, '最多支持 7 列。含英文逗号的字段请用双引号包住。');
        row.push(field().trim());
        if (text.charAt(position) !== ',') break;
        position++;
      } while (true);
      if (position < text.length) newline();
      if (row.some(Boolean)) visit(row, rowLine);
    }
  }

  function readHeader(fields, line) {
    var columns = Object.create(null);
    fields.forEach(function (value, index) {
      var name = value.toUpperCase();
      if (headings.indexOf(name) < 0) fail(line, '无法识别第 ' + (index + 1) + ' 列表头。请使用：' + headings.join(',') + '。');
      if (name in columns) fail(line, '表头「' + name + '」重复。');
      columns[name] = index;
    });
    var missing = required.filter(function (name) { return !(name in columns); });
    if (missing.length) fail(line, '缺少列：' + missing.join('、') + '。');
    return columns;
  }

  function questionXml(fields, columns, line) {
    function cell(name) { return fields[columns[name]] || ''; }
    function escapeXml(value) {
      if (/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(value)) fail(line, '题目内容包含无效控制字符。');
      return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    required.forEach(function (name) {
      if (!cell(name)) fail(line, '「' + name + '」不能为空。');
    });
    var answer = cell('答案').toUpperCase();
    if (answer.length > 64) fail(line, '答案只需填写选项字母，例如 B 或 AC。');
    var ids = answer.indexOf(',') < 0 ? answer.split('') : answer.split(',').map(function (id) { return id.trim(); });
    ids.forEach(function (id, index) {
      if (!/^[ABCD]$/.test(id)) fail(line, '答案请填写 A、B、C、D 中的选项字母。多选可填 AC。');
      if (!cell(id)) fail(line, '答案引用了空选项 ' + id + '。');
      if (ids.indexOf(id) !== index) fail(line, '答案中的选项字母不能重复。');
    });
    var xml = '<question><text>' + escapeXml(cell('题目')) + '</text>';
    ['A', 'B', 'C', 'D'].forEach(function (id) {
      if (cell(id)) xml += '<option id="' + id + '">' + escapeXml(cell(id)) + '</option>';
    });
    xml += '<answer>' + ids.join(',') + '</answer>';
    if (cell('解析')) xml += '<explanation>' + escapeXml(cell('解析')) + '</explanation>';
    return xml + '</question>';
  }

  function parse(text, filename) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('CSV 题库内容为空。');
    if (text.length > LIMIT) throw new Error('CSV 文件过大，最多支持 32 MB。');
    var columns, headerLine, width, xml = '<quiz>';
    readRows(text, function (fields, line) {
      if (!columns) {
        columns = readHeader(fields, line);
        headerLine = line;
        width = fields.length;
        return;
      }
      if (fields.length > width) fail(line, '这一行的列比表头多。含英文逗号的字段请用双引号包住。');
      xml += questionXml(fields, columns, line);
      if (xml.length > LIMIT - 7) fail(line, '转成题库后超过 32 MB，请拆成多个文件。');
    });
    if (!columns) throw new Error('CSV 题库内容为空。');
    if (xml === '<quiz>') fail(headerLine, '表头下面至少需要一道题。');
    return root.ChooserCore.parseXml(xml + '</quiz>', filename || '题库.csv');
  }

  root.ChooserCsv = { parse: parse };
}(typeof window !== 'undefined' ? window : this));
