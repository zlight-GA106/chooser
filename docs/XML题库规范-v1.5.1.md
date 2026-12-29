# EasyChooser Web v1.5.1 题库 XML 规范

本规范适用于 EasyChooser Web v1.5.1 的导入、新建、编辑、校验和导出。旧版 `multiple_choice` 题库完全兼容；新增 `fill_blank` 填空题。完整可导入示例见 [fill-blank-example.xml](../web/dist/fill-blank-example.xml)，旧版选择题示例见 [example.xml](../web/dist/example.xml)。桌面版 v1.6.2 仍只支持旧版选择题格式，请勿把含 `fill_blank` 的文件交给桌面版导入。

## 1. 通用规则

- 编码建议 UTF-8；XML 声明、实际编码和根节点必须合法。
- 根节点为 `<quiz title="题库名">`，`title` 或 `name` 属性可省略；省略时使用文件名。
- 一个 `<quiz>` 至少含一道完整题目，题目顺序即题号（从 1 开始）。
- 单文件最大 32 MB。
- 禁止 `<!DOCTYPE>`、`<!ENTITY>`、自定义实体和外部实体；导入器会直接拒绝。
- 每道题是一个 `<question>`，不能嵌套 `<question>`。
- `<text>`（兼容 `<prompt>`）必须有非空题干。
- `<explanation>`（兼容 `<analysis>`）可选。
- XML 特殊字符必须转义：`&` → `&amp;`，`<` → `&lt;`，`>` 可写 `&gt;`；属性中的 `"` 写 `&quot;`、`'` 写 `&apos;`。也可用 CDATA，但不能在 CDATA 内直接出现 `]]>` 结束标记。
- 旧版选择题的 `score` 属性不改变计分，每题固定 1 分。填空题按各空 `score` 求和，见下文。

## 2. 选择题与判断题

```xml
<question type="multiple_choice" score="1">
  <text>2 + 2 等于多少？</text>
  <option id="A">3</option>
  <option id="B">4</option>
  <option id="C">5</option>
  <answer>B</answer>
  <explanation>2 + 2 = 4。</explanation>
</question>
```

- `type` 可省略或写 `multiple_choice`；其他未支持的值（例如 `essay`）会拒绝。
- 至少两个非空 `<option>`，同一题中 ID 唯一；导入时选项 ID 转为大写。ID 不能包含空白、逗号、顿号、分号、斜杠、竖线、加号等答案分隔符。
- `<answer>`、`<correct_answer>`：填选项 ID。单选一个；多选可写 `A,C`、`A C` 或单字符 ID 连写 `AC`。答案必须完整匹配已有选项。
- 判断题使用两个选项 `T`/`F`（正文通常为“正确/错误”），答案写选项 ID。
- 旧题库 ID = 所有题目 ID 按顺序用换行连接的 UTF-8 SHA-256；题目 ID = 旧 canonical 内容的 UTF-8 SHA-256（题干、选项 ID/正文、答案、解析按原顺序）。v1.5 没有改变旧选择题的 canonical 布局，因此旧题库和旧题目 ID 不变。
- 同一文件出现内容完全相同的重复题时，第二道题 ID 会追加 `-2`，第三道 `-3`，以此类推。

## 3. 填空题 `fill_blank`

### 3.1 基本结构

```xml
<question type="fill_blank" score="3">
  <text>IPv4 地址 192.168.1.10/24 的网络地址是 [[net]]，DHCP 的中文全称是 [[dhcp]]。</text>
  <blank id="net" mode="exact" score="1">
    <answer>192.168.1.0</answer>
  </blank>
  <blank id="dhcp" mode="semantic" score="2">
    <answer>动态主机配置协议</answer>
    <synonym>动态主机设置协议</synonym>
    <requirement>必须写出中文全称；只描述“自动分配 IP 地址”等功能不得得分。</requirement>
  </blank>
  <explanation>DHCP 的全称是动态主机配置协议。</explanation>
</question>
```

- 题干中为每个空写**恰好一次**占位符 `[[空ID]]`。空 ID 必须与对应 `<blank id="...">` 一致；缺失、重复占位符或重复空 ID 都会被拒绝。
- `<blank>` 必须是 `<question>` 的直接子节点。
- 空 ID 只能由字母、数字、下划线、连字符组成，长度 1–64，同一题内唯一。建议使用有语义的短 ID（如 `net`、`dhcp`），不要用空格。
- 题干保留换行和内部空格，只去掉首尾空白；不要用 `clean` 方式重排代码/公式文本。
- 每个空至少一个非空 `<answer>`；同一空可以有多个 `<answer>`，表示都算正确的标准答案。最多 12 个标准答案。
- 每个空可以有 0–12 个 `<synonym>`，表示**预设同义答案**，同样按该空的模式参与匹配。`<synonym>` 只接受精确或有限归一化后的匹配，不会自动扩大为语义判断。
- 可选的 `<requirement>` 写判分要求；语义模式应写清边界、必须写出的内容和不接受什么。
- 每个空 `score` 可省略，默认 1 分；必须大于 0、最多三位小数、单空不超过 100 分。整题总分由各空求和，不超过 1000 分。题目上的 `score` 属性对填空只作为可读提示保存，实际满分以各空求和为准；建议保持两者一致。
- 未写 type 的旧题按选择题处理；新题必须写 `type="fill_blank"`。

### 3.2 三种判分模式

每个空独立设置 `mode`；顺序为：

1. **`exact`（严格匹配）**：先比较标准答案原文，再比较预设同义答案原文。不删除空格、不忽略大小写、不转换全半角，不做模糊匹配。适合代码、命令、IP 地址、路径、数值、数学表达式、大小写敏感术语和精确术语。
2. **`normalized`（有限格式归一化）**：先做 exact 的标准答案与同义答案比较；未命中时再做有限归一化：Unicode NFKC（兼容全半角等）、统一换行、去首尾空白并把连续空白压成一个空格、Unicode 忽略大小写。**不删除标点，不做编辑距离、拼音/拼写纠错、自动补充或未预置的语义推断。** `not_found` 不会变成 `notfound`，`Not Found` 与 `not found` 可以视为相同。
3. **`semantic`（AI 语义）**：先做标准答案和同义答案的精确匹配；再做 `normalized` 允许的有限格式匹配；仍未命中时，才在启用 AI、当前页有 Key、网络可用且批阅模式允许时调用 AI。若条件不满足，该空保存为“待批阅”，不计错题、不扣分。AI 可返回 `correct`、`partially_correct`、`incorrect`、`review`；`review` 进入“待复核”。

不得把代码、命令、IP、数值、大小写敏感术语等设为 `semantic` 后再期望宽松语义给分；如果确实需要，必须在 `<requirement>` 中写明严格规则，并在批阅设置中使用人工确认模式或复核结果。

### 3.3 多空计分与状态

- 每个空单独记录：作答原文、状态、实际得分、该空满分、匹配方法/依据、AI 建议（如有）。
- 整题状态由各空汇总：
  - 全部正确 → `correct`
  - 已判分且有部分得分 → `partially_correct`
  - 已判分且总分为 0 → `incorrect`
  - 存在待批阅（没有待复核）→ `pending`
  - 存在待复核 → `review`
- 整题得分 = 各空已判分得分之和；整题满分 = 各空满分之和。
- “部分正确”和“错误”属于已判分；计入错题次数各一次。待批阅/待复核不算错题，也不计入已得分。
- 一个空的分数在 0 到满分之间：`correct` 等于满分，`incorrect`/`review` 为 0，`partially_correct` 严格在 0 与满分之间。
- 同一个作答结果重复提交或重复 AI 写回不会重复计分、不会重复增加错题次数；已经判分的空不能被后续 AI 结果覆盖，只能通过尚未判分时的人工复核修改。
- AI 返回非法 JSON、缺失/重复 ID、非法状态或越界分值不会写入成绩；该空仍为待批阅。

### 3.4 示例：多空、多答案、同义答案与公式

```xml
<quiz title="混合示例">
  <question type="fill_blank" score="3">
    <text>某主机的 IPv4 地址为 192.168.1.10/24，网络地址是 [[net]]，主机地址可以写为 [[host]]，DHCP 的中文全称是 [[dhcp]]。</text>
    <blank id="net" mode="exact" score="1"><answer>192.168.1.0</answer></blank>
    <blank id="host" mode="normalized" score="1">
      <answer>0.0.0.10</answer>
      <answer>10</answer>
      <requirement>填写主机位形式 0.0.0.10，或十进制主机号 10。</requirement>
    </blank>
    <blank id="dhcp" mode="semantic" score="1">
      <answer>动态主机配置协议</answer>
      <synonym>动态主机设置协议</synonym>
      <requirement>必须写出 DHCP 的中文全称；只描述“自动分配 IP 地址”等功能不得得分。</requirement>
    </blank>
    <explanation>DHCP 的全称是动态主机配置协议。</explanation>
  </question>
  <question type="fill_blank" score="1">
    <text>把二次式 x² + 2x + 1 因式分解（使用 ^ 表示乘方，不要加入空格）：[[factored]]</text>
    <blank id="factored" mode="exact" score="1">
      <answer>(x+1)^2</answer>
      <answer>(x+1)(x+1)</answer>
    </blank>
    <explanation>两个答案展开后等价。</explanation>
  </question>
</quiz>
```

完整示例文件另含单空语义题、Python 表达式、数字/中文数字等，可直接导入校验。

## 4. 导入校验与数据迁移

- 导入器是唯一权威校验入口，遇到任一非法题目会拒绝整个文件并指出题号/原因；不会部分导入。
- 相同内容重复导入会复用已有题库；不同内容但同名的题库会追加后缀。
- 编辑已保存题库时，未改变题目的内容哈希不变，因此旧题目的错题和历史可继续关联；改题或删题会清理对应错题/进度/受影响历史并提前提示确认。
- 重命名只改变题库名称，不改变题目或题库 ID。
- 旧版备份（无 `History`、`AI`、`Type`、`Blanks`、`MaxScore`、`SessionId`、`AttemptId` 等字段）通过默认值迁移；题目/题库 ID 和现有错题次数保留。
- 备份 JSON 不包含 API Key；恢复时也会重新构造白名单 AI 配置，剥离任何意外混入的 Key 字段。

## 5. AI 数据与输出契约

只对 `mode="semantic"` 且本地未匹配的空调用 AI。每个请求项仅含：不透明记录 ID、题目 ID、空 ID、题干、标准答案、同义答案、判分要求、用户作答、该空满分和模式。服务端不接收题库名称、历史或用户身份。

模型必须输出：

```json
{
  "results": [
    {
      "attemptId": "不透明记录 ID",
      "questionId": "题目 ID",
      "blankId": "空 ID",
      "status": "correct|partially_correct|incorrect|review",
      "score": 1,
      "maxScore": 1,
      "reason": "简短中文依据"
    }
  ]
}
```

Go 服务端使用 JSON Output、`thinking: {"type":"disabled"}` 和严格 JSON 解码，逐项检查 ID 是否与请求一致、数量是否一致、状态合法、得分范围与 `maxScore` 一致性。详细安全约束和限制见 [Web 使用说明](使用说明-Web-v1.5.1.md) 与 `web/README-server.md`。
