# EasyChooser（原“选择器”）by zlight106

轻量化、离线优先、无需注册账号的智能题库练习工具：Windows 单文件桌面版，以及 Go 标准库服务端内嵌网页的 PWA Web 版。题库、答案、错题、历史与设置保存在当前浏览器；没有数据库、账号系统或外部 CDN。

本次交付为 **EasyChooser Web v1.5.1**：在原有单选、多选、判断题基础上增加填空题、多空独立判分、旧版数据迁移、DeepSeek BYOK AI 语义阅卷、待批阅队列与完整 PWA 离线支持；本版新增上一题回顾（与立即评分互斥）、CSV 题库导入和面向新手的 AI 设置说明。**Windows WPF 桌面版保持 v1.6.2 原样，不支持本次新增的填空和 AI 功能。**

- Web v1.5.1 源码标签：`web-v1.5.1`（桌面版已有历史标签 `v1.5.0`，两者不可混用）
- [Web 使用说明与 XML 规范](web/dist/help.html) · [填空题 XML 规范](docs/XML题库规范-v1.5.1.md) · [填空题示例](web/dist/fill-blank-example.xml) · [AI 出题提示词](web/dist/ai-prompt.txt)
- [桌面版 v1.6.2 说明](使用说明.md) · [更新日志与升级说明](CHANGELOG.md) · [测试报告与已知限制](docs/测试与验收-v1.5.1.md)

## 功能

- 单选、多选、T/F 判断、填空及混合题型；顺序练习、范围练习、随机考试、错题重练。
- 可以返回上一题查看已答内容；“可以返回上一题”和“立即评分”只能选一个，勾选一个会自动取消另一个。
- 填空支持单空/多空、多标准答案、预设同义答案、判分要求和 `exact`、`normalized`、`semantic` 三种模式。
- 每空独立记录答案、状态和得分，整题显示总分；支持正确、部分正确、错误、待批阅、待复核。
- 旧版 XML、旧题库 ID、旧题目 ID、错题次数和答题进度保持兼容；新增字段自动迁移。
- 旧版选择题每题 1 分；填空题按空配置分值。多空题、AI 部分得分均按空汇总。
- 错题本保存累计答错次数与最近一次逐空作答；历史成绩保留当前/上次和最近归档。
- AI 阅卷使用用户自己的 DeepSeek API Key：启用/禁用、模型选择、连通性测试、自动采纳或人工确认模式、清除 Key。
- 批量 AI 阅卷、失败重试、待批阅/待复核列表和人工采纳/判对/判错；Key 只驻留当前页面内存。
- Service Worker、PWA Manifest、离线本地判分、离线错题/历史/题库管理和备份恢复。
- CSV（Excel/记事本，7 列、引号与换行转义）与 XML 题库导入；题目编辑/校验/重命名/导出/删除；全部数据备份/恢复。
- 可选页脚备案号：Go `-icp` / `CHOOSER_ICP`，纯静态部署编辑 `site-config.js`；不填写时隐藏，不包含任何编造号码。
- 原生 HTML、CSS、ES5 JavaScript；移动端 320/360px、平板和桌面响应式布局。

## 数据属于各自设备

普通题库、错题、历史、进度和 AI 启用/模型/模式设置保存在当前来源的 IndexedDB（不可用时回退 localStorage 或内存并提示）。没有账号、UID、多端同步或服务器题库数据库。

AI 仅在以下条件同时满足时发送数据：用户启用 AI、当前页面输入了 Key、填空空明确为 `semantic`、本地精确/同义/归一化匹配未命中、网络可用。发送给 DeepSeek 的内容仅包括该空的题干、标准答案、预设同义答案、判分要求、用户作答、该空满分和必要的不透明记录 ID；不发送题库名称、整库、历史成绩、错题本、账号或设备标识。服务端不持久化 Key，不使用用户指定的转发地址，不将 Key 写入响应或日志。

**AI 是可选能力。** 纯静态部署没有 Go 的 `/api/grade` 和 `/api/ai/test`，不能调用 DeepSeek；semantic 填空会保留为待批阅。需要 AI 时请部署 Go 服务端。

## 发布附件

正式 Web v1.5.1 发布前，请用仓库构建脚本重新生成并校验；本交付目录已生成以下同名文件：

| 文件 | 用途 |
| --- | --- |
| `easychooser-web-v1.5.1-linux-amd64` | Linux x86-64 单文件 Go 服务端，内嵌完整前端 |
| `easychooser-web-v1.5.1-windows-amd64.exe` | Windows x86-64 网页服务端 |
| `easychooser-server-v1.5.1.zip` | 上述两个服务端、服务端说明、Go 许可证合集 |
| `easychooser-web-v1.5.1.zip` | 纯静态 PWA 文件，适合已有 Nginx/Apache/静态托管 |
| `SHA256-WEB-v1.5.1.txt` | 本次 Web 发布附件 SHA-256 校验值 |
| `SHA256.txt` | 历史 v1.4/桌面发布校验值，保持原样不覆盖 |
| `chooser-desktop-v1.6.2.exe` | Windows 桌面离线版，沿用已有发布，不在本次修改 |

Linux 先执行 `uname -m`，输出 `x86_64` 可使用 Linux amd64 文件；ARM/aarch64 需从源码另行编译。校验示例：

```bash
sha256sum -c SHA256-WEB-v1.5.1.txt
# 或 PowerShell：
Get-FileHash -Algorithm SHA256 -LiteralPath '.\easychooser-web-v1.5.1-linux-amd64'
```

**桌面版发布文件不在本次构建范围内。** 构建 Web 版不会覆盖桌面 EXE，也不会部署到任何生产服务器。

## 一、快速使用 Web 版

1. 本地临时使用：运行 Linux 或 Windows 网页服务端，默认监听 `0.0.0.0:8088`，浏览器访问 `http://服务器实际IP:8088/`。正式域名推荐使用 Go 监听 `127.0.0.1:8088`，由 Nginx 提供 HTTPS。
2. 首次打开带回内置的 196 道旧版选择题；可点击“导入题库（CSV / XML）”导入自己的文件，或在“管理题库”新建/编辑。CSV 可用 Excel 或记事本编写，示例见 [example.csv](web/dist/example.csv)。
3. 首页题目下方可勾选“可以返回上一题”“立即评分”“显示答案”。前两项互斥：开启“可以返回上一题”后，每道题会显示“← 上一题”按钮；已作答的题只能回看、不能改答案，点“回到当前题”继续。开启“立即评分”后每次提交先显示评分，再点击下一题，此时不显示上一题按钮。
4. 填空题在题干内显示输入框；多空题须填写全部空后提交。提交后逐空显示你的作答、标准答案、同义答案、判分要求、得分和依据。
5. 未配置 AI 或离线时，未匹配的 semantic 空进入“待批阅”，不计错题、不扣分。稍后在“待批阅与复核”中主动批量 AI 阅卷、重试失败项或人工复核。
6. “AI 阅卷设置”中可开启、粘贴自己的 DeepSeek API Key、选择模型、选择“直接算成绩”或“先给我看，确认后再算”、测试能不能连上、清除 Key。首次开启会明确提示题目、答案和你的填写将发送至 DeepSeek。Key 只记在当前页面，刷新或关闭页面后需要重新填写。
7. “历史成绩”查看当前/上次和归档记录；“错题本”查看累计错误及最近逐空作答；“管理题库”备份和恢复全部非密钥数据。

完整操作、XML 写法和 AI 安全说明见 [使用说明与题库 XML 规范](web/dist/help.html) 或 [Web 使用说明](docs/使用说明-Web-v1.5.1.md)。

### 旧数据与升级

- 原有 IndexedDB 数据库名 `chooser-classroom-web-v1` 与存储结构不变；v1.5.1 在状态对象内增量增加 `History`、`AI`、上一题回顾位置和题目/作答的新字段，加载时自动迁移。
- 旧题库 ID、旧题目 ID、错题次数、当前答题进度和错题选项保持不变。Service Worker 缓存版本更新时只删除旧静态缓存，不清空 IndexedDB。
- 升级前建议在旧页面导出 JSON 备份，再升级；恢复会替换目标浏览器中的当前数据。API Key 不在备份中，也不能通过恢复导入。
- 不要把本 Web 版和桌面版 v1.6.2 的发布文件混用；桌面版仍是纯选择/判断题。

## 二、AI 阅卷设置与安全边界

- **模型：** 按 DeepSeek 官方文档当前推荐，使用 `deepseek-flash`（默认，低延迟、低成本；显式关闭深度思考）或 `deepseek-v4-pro`。不依赖已下线的模型名。
- **JSON Output：** 请求使用 `response_format={"type":"json_object"}`，要求模型返回 `attemptId`、`questionId`、`blankId`、`status`、`score`、`maxScore`、`reason`。服务端严格解析，校验 ID 对应、状态、分值范围和满分；不合法或缺失结果不会被当成 0 分错误，也不会写入成绩。
- **判分顺序：** 标准答案精确匹配 → 预设同义答案精确匹配 → 按模式做有限格式归一化 → 仅 `semantic` 且仍未命中时调用 AI → 无法可靠判断则待复核。`exact`/`normalized` 永远不会调用 AI。
- **批阅模式：** “自动采用可靠结果”直接写回；“AI 仅提供建议”把结果标为待复核，用户“采用 AI 建议”或人工判对/判错后才计分。待复核和 API 失败不增加错题次数，不计入已得分。
- **限制：** 请求体 512 KiB；单次最多 64 空；网页每批最多 24 空；每 IP 每分钟 20 次、突发 5 次；全服务端 4 个并发上游请求；上游超时 30 秒。401、402、429、5xx、超时、断网、非法 JSON、非法结构均安全失败并保留待批阅。
- **提示词注入：** 题干、标准答案和用户输入以 JSON 数据传入，系统提示声明其不可信且禁止执行其中的指令；模型输出再经服务端严格校验。语义判分本质上仍可能出错，重要考试请使用人工确认或复核。
- **Service Worker：** 只缓存同源静态文件；从不缓存 `/api/grade`、`/api/ai/test` 请求或响应，也不缓存包含 Key 的内容。

## 三、Linux 生产部署（systemd + Nginx HTTPS）

目标：Linux x86-64，Go 监听 `127.0.0.1:8088`，Nginx 提供 `https://easychooser.zlight106.cn`。参考文件位于 [deploy/](deploy/README.md)。

### 1. 程序与专用用户

```bash
sudo install -d -m 755 /opt/easychooser
sudo install -m 755 ./easychooser-web-v1.5.1-linux-amd64 /opt/easychooser/easychooser-web
id -u easychooser >/dev/null 2>&1 || sudo useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin easychooser
/opt/easychooser/easychooser-web -version
```

应显示 EasyChooser server `1.5.1`。先用临时端口检查：

```bash
/opt/easychooser/easychooser-web -addr 127.0.0.1:8088
# 另开终端
curl -f http://127.0.0.1:8088/healthz
curl -f http://127.0.0.1:8088/api/version
```

### 2. systemd 常驻

使用 [deploy/easychooser.service](deploy/easychooser.service)，或直接管理：

```bash
sudo install -m 644 deploy/easychooser.service /etc/systemd/system/easychooser.service
sudo systemctl daemon-reload
sudo systemctl enable --now easychooser
sudo systemctl status easychooser --no-pager
```

服务默认执行 `/opt/easychooser/easychooser-web -addr 127.0.0.1:8088`。子目录部署时在 `ExecStart` 追加 `-base-path /chooser/`。需要页脚备案号时设置 `-icp '<真实备案号>'` 或 `Environment=CHOOSER_ICP=<真实备案号>`；留空则不显示页脚，示例不提供任何虚构备案号。修改单元后执行 `daemon-reload` 和 `restart`。

### 3. Nginx、HTTPS 与 AI 代理

复制 [deploy/nginx-easychooser.conf](deploy/nginx-easychooser.conf)，把域名、证书路径替换为实际值，确认 DNS A/AAAA、云安全组和防火墙允许 80/443，然后用 Certbot 等 ACME 客户端申请真实证书。配置包含：

```nginx
client_max_body_size 1m;
location / {
    proxy_pass http://127.0.0.1:8088;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Connection "";
    proxy_connect_timeout 5s;
    proxy_send_timeout 50s;
    proxy_read_timeout 50s;
    proxy_buffering off;
}
```

不要给 `index.html`、`help.html`、`sw.js` 和 `site-config.js` 设置长期缓存。Go 已生成 gzip 与 ETag，代理保留其响应头。`X-Real-IP` 用于 AI 接口按访问者限流；Go 仅对来自本地回环代理的该头进行信任。与 AI 相关的代理超时、请求体大小和 HTTPS 细节见 [deploy/README.md](deploy/README.md)。

```bash
sudo nginx -t
sudo systemctl reload nginx
curl -f https://easychooser.zlight106.cn/healthz
curl -f https://easychooser.zlight106.cn/api/version
```

也可让 Go 直接提供 HTTPS（需受信任证书）：

```bash
./easychooser-web-v1.5.1-linux-amd64 -addr :8443 -cert /path/fullchain.pem -key /path/privkey.pem
```

### 4. 子目录 `/chooser/`

```bash
/opt/easychooser/easychooser-web -addr 127.0.0.1:8088 -base-path /chooser/
```

Nginx 改用配置文件中带注释的 `location = /chooser` 与 `location /chooser/`，并移除根 `location /`。`proxy_pass http://127.0.0.1:8088;` 末尾不要加 `/`。此时：

- 首页：`https://easychooser.zlight106.cn/chooser/`
- 健康：`/chooser/healthz`
- 版本：`/chooser/api/version`
- AI：`/chooser/api/grade`、`/chooser/api/ai/test`
- Service Worker 范围、Manifest、帮助、示例和 AI 提示词均由相对路径自动带前缀。

### 5. 缓存、离线与回滚

- 正常答题、导入、管理、错题和历史不需要服务器请求；Service Worker 缓存静态文件。首次打开需联网加载页面，之后在受信任 HTTPS 下可离线重新打开。
- 升级替换内嵌前端的 Go 二进制并重启；只替换旁边的 HTML 不会更新已内嵌内容。
- 新 Service Worker 只删除旧 `chooser-shell-*` 缓存，**不删除 IndexedDB 题库/答题数据**。升级前仍建议备份。
- 回滚程序不等于回滚浏览器数据。保留旧二进制，按需停止服务、替换后启动并重新检查健康接口。详细升级/回滚见 [deploy/README.md](deploy/README.md)。
- 不要未经确认直接覆盖生产服务器旧版本。

## 四、Windows 网页服务端

1. 下载 `easychooser-web-v1.5.1-windows-amd64.exe`，可重命名为 `easychooser-web.exe`。它只是网页服务端，与桌面离线版 EXE 不同。
2. PowerShell 运行：

   ```powershell
   .\easychooser-web.exe -addr '0.0.0.0:8088'
   ```

3. 本机访问 `http://127.0.0.1:8088/`，手机访问 `http://这台电脑的局域网IP:8088/`；公网需放行安全组/防火墙端口。需要 HTTPS 或 AI 时建议使用 Linux+Nginx 正式部署。
4. 可用任务计划程序设置开机启动，参数 `-addr 0.0.0.0:8088`，起始目录为程序目录。
5. 不联网的纯本地使用仍可用；AI 阅卷需要在设置页输入自己的 Key 并保证服务端可访问 DeepSeek。

## 五、纯静态部署

使用 `easychooser-web-v1.5.1.zip` 全部文件（解压后目录直接包含 `index.html`、`help.html`、`app.js`、`sw.js`、`fill-blank-example.xml` 等），上传到 Nginx/Apache/静态托管的根目录或子目录。`index.html`、`help.html`、`sw.js`、`site-config.js` 不长期缓存，资源带版本号。纯静态模式支持所有本地功能和 PWA 离线，**不提供 Go 的 AI 接口**；需要 AI 阅卷请用 Go 服务端。详细 Nginx 静态示例见 [网页版部署说明](网页版部署说明.md)。

如需备案号页脚，编辑上传后的 `site-config.js`：

```js
window.CHOOSER_SITE_ICP = '请填写真实备案号';
```

不要填写示例或猜测号码。

## 六、测试与验收

不使用真实 DeepSeek Key 或额度，AI 全部由模拟上游/模拟浏览器请求测试。实际执行结果和限制见 [测试与验收报告](docs/测试与验收-v1.5.1.md)。

```bash
# Go 服务端（含模拟 DeepSeek、限流、并发、TLS、子目录与静态/ICP 测试）
cd web
go test ./...
cd ..

# JavaScript 核心/存储/填空/管理测试（开发依赖，不是生产依赖）
node web/tests/core-node-tests.js
node web/tests/storage-tests.js
npm install --prefix web/tests
node web/tests/fill-node-tests.js
node web/tests/csv-node-tests.js
node web/tests/management-node-tests.js

# 浏览器、离线 PWA、IndexedDB 迁移、桌面/320/360 UI 回归
BROWSER_PATH=/path/to/chrome-or-edge node web/tests/ui-v15-tests.cjs
```

`fill-node-tests.js` 和浏览器套件所需 `@xmldom/xmldom`、`playwright-core` 只列在 [web/tests/package.json](web/tests/package.json) 中，不进入服务端二进制、静态包或生产运行环境。浏览器套件在找不到 Edge/Chrome 时可通过 `BROWSER_PATH` 指定；Linux 可安装 Chromium/Chrome。测试仅生成截图/报告到已忽略目录。

验收结果摘要（详见测试报告）：

- Go 1.24.6 下 `go test ./...` 通过；覆盖静态资源与旧/新 XML 示例提供、AI 请求校验、模拟 DeepSeek、401/402/429/5xx、超时、断网、非法 JSON、提示词隔离、Key 不泄漏、限流、并发、同源、子目录接口、真实 HTTPS 服务启动。
- Node 核心 7 组、存储 8 组、填空/迁移/AI 写回/上一题与互斥 19 组、CSV 1 组、管理 8 组通过。
- 浏览器套件 8 组全部通过：桌面与 320/360 布局、离线待批阅/AI 重试/隐私/备份、部分正确/错题/历史、旧 IndexedDB 迁移、子目录/旧缓存清理/离线整页、CSV 导入、上一题/立即评分互斥与只读回顾、核心浏览器页与无外部 CDN。
- 已保存 320/360 截图用于回归；未使用真实 DeepSeek 额度。PWA “安装”按钮由浏览器控制，自动化验证的是 Manifest、Service Worker、离线页面和缓存隔离，不等同于在每台实体设备上点击安装。

## 七、已知限制

- 语义 AI 判分不是确定性判定，无法保证冷门术语、代码语境和复杂数学表达式全部正确；重要考试请配置“AI 仅提供建议”或人工复核待复核项。
- 纯静态部署无 AI；普通局域网 HTTP 仍可保存数据，但手机通常不能启用 Service Worker，完整离线重新打开需要受信任 HTTPS。
- 一个空最多 12 个标准答案和 12 个同义答案；单空分值最大 100，单题总分最大 1000。
- 当前未开发服务器题库下载中心、公共题库商城、教师管理后台、集中成绩管理、账号系统或多端同步。
- Windows 桌面版 v1.6.2 不支持填空和 AI；本次未修改桌面版。
- 自动化测试使用 Edge/Chromium headless 环境，未逐一实机验证 Android 8–16 每个版本。

## 八、源码构建与发布准备

需 Go 1.22 或更新版本（本次使用 Go 1.24.6）。生产运行只需要单文件二进制或静态文件。

```bash
cd web
go test ./...
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -buildvcs=false -trimpath -ldflags '-s -w' -o ../easychooser-web-v1.5.1-linux-amd64 .
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -buildvcs=false -trimpath -ldflags '-s -w' -o ../easychooser-web-v1.5.1-windows-amd64.exe .
```

或使用仓库 PowerShell 脚本（先测试，再构建到 `release/` 并附带合集/静态 ZIP 与 SHA-256）：

```powershell
.\web\build-go.ps1
.\web\package-release.ps1
```

`web/build-go.ps1` 可接受 `-Go 'Go可执行文件完整路径'` 与 `-OutputDirectory`。构建脚本不接触桌面发布文件，不自动部署。

发布校验值使用 `SHA256-WEB-v1.5.1.txt`；历史 `SHA256.txt` 保留原有内容。更新日志、升级注意事项及限制见 [CHANGELOG.md](CHANGELOG.md)。

| 路径 | 内容 |
| --- | --- |
| `src/` | Windows WPF 桌面版（本次未改） |
| `assets/` | 桌面题库、图标、示例、指南（本次未改） |
| `web/main.go`、`web/ai.go` | Go 静态服务、AI 转发与安全限制 |
| `web/dist/` | 完整 PWA 静态前端 |
| `web/tests/` | 核心、存储、填空、管理、浏览器/PWA 测试 |
| `docs/` | XML 规范、Web 使用说明、测试报告 |
| `deploy/` | systemd、Nginx HTTPS 参考配置与部署说明 |

## 许可证

本项目遵循 [LICENSE](LICENSE) 中的 GPL-3.0。Go 许可证说明见 [web/LICENSE-Go.txt](web/LICENSE-Go.txt)。
