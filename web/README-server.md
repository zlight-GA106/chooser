# EasyChooser Web v1.5.0 Go 服务端

只使用 Go 标准库。编译时把 `dist/` 中的网页、题库、图标、帮助、示例和 AI 提示词一起嵌入服务端；运行不需要 Node.js、Python、Go 运行时、外置网页目录或数据库。答题、题库、错题、进度和历史仍保存在访问者浏览器。

Web v1.5.0 新增填空题与 DeepSeek BYOK AI 阅卷。Go 服务端新增同源 `POST /api/grade`、`POST /api/ai/test`，只用于把用户主动提交的最小填空判分数据转发到固定的 DeepSeek 官方 Chat Completions 接口。Key 不持久化、不写日志、不进入响应。纯静态部署没有这两个接口。

## 运行

Linux x86-64：

```bash
chmod +x ./easychooser-web-v1.5.0-linux-amd64
./easychooser-web-v1.5.0-linux-amd64 -addr 0.0.0.0:8088
```

Windows：

```powershell
.\easychooser-web-v1.5.0-windows-amd64.exe -addr 0.0.0.0:8088
```

客户端访问 `http://服务器实际IP:8088/`（本机为 `http://127.0.0.1:8088/`），不是 `0.0.0.0`。生产环境推荐：

```bash
./easychooser-web-v1.5.0-linux-amd64 -addr 127.0.0.1:8088
```

由 Nginx 提供 HTTPS。`-cert` / `-key` 也可让 Go 直接提供 TLS：

```bash
./easychooser-web-v1.5.0-linux-amd64 -addr :8443 -cert /path/fullchain.pem -key /path/privkey.pem
```

## 参数

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `-addr` | `0.0.0.0:8088` | 监听地址；生产推荐 `127.0.0.1:8088` |
| `-base-path` | `/` | 子目录前缀，如 `/chooser/`；必须以 `/` 开头且不能包含 `..` 等 |
| `-cert` | 空 | TLS 证书 PEM；必须与 `-key` 一起提供 |
| `-key` | 空 | TLS 私钥 PEM；必须与 `-cert` 一起提供 |
| `-icp` | 环境变量 `CHOOSER_ICP`，空 | 站点页脚真实备案号；留空时隐藏。Go 用参数/环境变量覆盖嵌入的 `site-config.js`，不会编造值 |
| `-version` | — | 输出版本并退出 |

HTTP 服务保留 `/healthz`、`/api/version`，子目录部署时位于 `/chooser/healthz`、`/chooser/api/version`。`/api/version` 返回 `name: EasyChooser`、`version: 1.5.0`、`backend: go`、`storage: browser-local`。静态资源支持 gzip、强 ETag/304，`index.html`、`help.html`、`sw.js`、`site-config.js` 使用 `no-cache`；带 `?v=1.5.0` 的资源长期不可变缓存。服务端只接受 GET/HEAD（AI 接口除外），不暴露 `main.go`、`_headers`、`.openai`、测试目录或源码。

## AI 接口

### `POST ./api/grade`

只接受同源 JSON POST（无 CORS 允许头）。请求体：

```json
{
  "apiKey": "用户自己的 DeepSeek API Key（仅本次请求）",
  "model": "deepseek-flash",
  "items": [
    {
      "attemptId": "不透明记录 ID",
      "questionId": "题目 ID",
      "blankId": "空 ID",
      "mode": "semantic",
      "text": "题干",
      "answers": ["标准答案"],
      "synonyms": ["预设同义答案"],
      "requirement": "判分要求",
      "response": "用户作答",
      "maxScore": 1
    }
  ]
}
```

只接受 `mode=semantic`；exact/normalized 填空不能通过该接口调用 AI。服务端验证所有字段和数量，随后向用户 Key 对应的 DeepSeek 官方 `https://api.deepseek.com/chat/completions` 发送请求，使用 `response_format={"type":"json_object"}`、`thinking={"type":"disabled"}` 和低延迟模型白名单 `deepseek-flash` / `deepseek-v4-pro`。不接受请求指定上游地址，不跟随上游重定向。

返回：

```json
{
  "results": [
    {
      "attemptId": "不透明记录 ID",
      "questionId": "题目 ID",
      "blankId": "空 ID",
      "status": "correct",
      "score": 1,
      "maxScore": 1,
      "reason": "简短判分依据"
    }
  ],
  "model": "deepseek-flash"
}
```

服务端对模型输出使用严格 JSON 解码（未知字段拒绝），检查数量、ID 对应、无重复、状态白名单、得分范围、满分一致性和依据长度。不合法输出返回 502 `invalid_ai_response`，由前端保留待批阅并允许重试，绝不写为错误分数。

### `POST ./api/ai/test`

请求 `{"apiKey":"...","model":"deepseek-flash"}`，以非思考 JSON Output 做一次最小的 Chat Completions 响应测试。成功返回 `{"ok":true,"model":"..."}`。消耗少量 DeepSeek token。

### 错误和安全限制

| HTTP | 错误码示例 | 场景 |
| --- | --- | --- |
| 400 | `invalid_request` / `invalid_api_key` / `unsupported_model` / `too_many_items` / `unsupported_mode` | 请求参数非法 |
| 401 | `invalid_api_key` | DeepSeek 认证失败 |
| 402 | `insufficient_balance` | DeepSeek 余额不足 |
| 413 | `payload_too_large` | 请求体超过上限 |
| 415 | `unsupported_media_type` | 非 JSON Content-Type |
| 429 | `service_rate_limited` / `ai_rate_limited` | 本服务或 DeepSeek 限流；带 `Retry-After` |
| 502 | `ai_unavailable` / `invalid_ai_response` | 上游 5xx、网络异常、非法 JSON/结构 |
| 504 | `ai_timeout` | 上游调用超时 |

- 请求体最多 512 KiB；单次最多 64 空。
- 每 IP 每分钟 20 次、突发 5 次；全服务端最多 4 个并发上游请求；上游超时 30 秒。
- 仅当直接连接来源是回环地址（Nginx 在本机）时才信任 `X-Real-IP`，避免直连客户端伪造限流桶。
- 同源校验：若带 `Origin`，Host 必须与请求 Host 一致；`Sec-Fetch-Site` 必须是 `same-origin`/`none`。
- 不输出上游原始错误体，不记录/回显/持久化 API Key；错误信息不会包含 Key。
- 服务端无数据库、无用户账号、无 Key 存储；日志只有启动信息与 Go 默认 HTTP 服务错误，不主动记录请求体。

## Nginx、systemd、HTTPS 与子目录

生产目标：Linux x86-64、systemd、Nginx HTTPS、Go `127.0.0.1:8088`。可直接使用仓库的 [deploy/](../deploy/README.md) 参考文件：

- `deploy/easychooser.service`：专用用户、只读系统、失败重启，默认 `ExecStart=/opt/easychooser/easychooser-web -addr 127.0.0.1:8088`。
- `deploy/nginx-easychooser.conf`：真实域名占位、HTTP→HTTPS、`client_max_body_size 1m`、`proxy_read_timeout 50s`、`proxy_send_timeout 50s`、`proxy_buffering off`、`X-Real-IP` 和子目录注释示例。
- 子目录时 Go 加 `-base-path /chooser/`，Nginx 的 `proxy_pass http://127.0.0.1:8088;` 末尾不加 `/`；启用 `/chooser/` 的 location 并移除根 `location /`。
- 证书使用真实 ACME 证书；不要跳过浏览器证书校验。
- 备案号由部署者填写真实值：Go 可用 `-icp` 或 `CHOOSER_ICP`；静态部署编辑 `site-config.js`。不填写时页脚隐藏，参考配置没有虚构号码。

## 构建、测试与发布

安装 Go 1.22+（本次使用 Go 1.24.6）。在 `web/`：

```powershell
.\build-go.ps1
.\package-release.ps1
```

`build-go.ps1` 先执行 `go test ./...`，再以 `CGO_ENABLED=0`、`-trimpath`、`-ldflags '-s -w'` 构建 Linux/Windows amd64 到 `release/`，不覆盖桌面发布文件。`package-release.ps1` 生成服务端合集 ZIP、纯静态 PWA ZIP 和 `SHA256-WEB-v1.5.0.txt`。

测试覆盖见仓库根目录 [README](../README.md)、[测试与验收报告](../docs/测试与验收-v1.5.0.md)。所有 AI 自动化测试使用模拟 DeepSeek 服务，不需要真实 Key，也不消耗 API 额度。修改 `dist/` 后必须重新编译 Go；仅替换旁边的 HTML/JS 不会更新内嵌内容。升级前先备份旧程序与浏览器数据，不要未经确认直接覆盖生产服务器旧版本。
