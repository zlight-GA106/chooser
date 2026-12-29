# EasyChooser v1.5 生产部署文件

本目录提供 Linux x86-64 + systemd + Nginx HTTPS 的参考配置，目标域名为 `easychooser.zlight106.cn`，Go 仅监听 `127.0.0.1:8088`。**这些文件不会被构建脚本自动安装到服务器**；请先检查域名、证书路径、程序路径和备案号，再由部署者手动部署。现有生产旧版本不会被本项目自动覆盖。

## 1. 安装程序与专用用户

```bash
sudo install -d -m 755 /opt/easychooser
sudo install -m 755 ./easychooser-web-v1.5.1-linux-amd64 /opt/easychooser/easychooser-web
id -u easychooser >/dev/null 2>&1 || sudo useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin easychooser
/opt/easychooser/easychooser-web -version
```

`-version` 应显示 EasyChooser server `1.5.1`。程序内嵌静态前端，不需要 Go、Node.js、Python 或数据库运行时，也不需要配置页面目录。

## 2. systemd

`easychooser.service` 默认启动：

```bash
/opt/easychooser/easychooser-web -addr 127.0.0.1:8088
```

如部署在子目录 `/chooser/`，在 `ExecStart` 末尾追加 `-base-path /chooser/`。如需要页脚备案号，取消 `Environment=CHOOSER_ICP=...` 的注释并填入**你实际取得的备案号**；Go 的 `-icp` 参数优先于环境变量。留空时页脚隐藏，配置示例中不包含任何虚构备案号。

```bash
sudo install -m 644 deploy/easychooser.service /etc/systemd/system/easychooser.service
sudo systemctl daemon-reload
sudo systemctl enable --now easychooser
curl -f http://127.0.0.1:8088/healthz
curl -f http://127.0.0.1:8088/api/version
```

`/api/version` 应返回 `name: EasyChooser`、`version: 1.5.1`、`backend: go`、`storage: browser-local`。服务状态和日志：

```bash
sudo systemctl status easychooser --no-pager
sudo journalctl -u easychooser -n 100 --no-pager
```

Go 不会持久化 API Key，也不会把请求体写入日志。仍建议限制服务器日志访问权限，并不要在生产环境启动调试日志代理。

## 3. Nginx 与 HTTPS

`nginx-easychooser.conf` 包含：

- HTTP 到 HTTPS 跳转；
- `ssl_certificate` / `ssl_certificate_key` 使用真实证书的占位路径；
- `client_max_body_size 1m;`（Go AI 接口自身限制为 512 KiB）；
- `proxy_read_timeout 50s;` 与 `proxy_send_timeout 50s;`（Go 上游 DeepSeek 超时为 30 秒）；
- `proxy_buffering off;`，避免 AI 响应被代理缓存或延迟；
- 转发 `Host`、`X-Real-IP`、`X-Forwarded-For`、`X-Forwarded-Proto` 和 `Connection ""`；
- 默认根路径反代，以及带注释的子目录 `/chooser/` 变体。

安装前请先把占位证书路径换成实际路径：

```bash
sudo cp deploy/nginx-easychooser.conf /etc/nginx/conf.d/easychooser.conf
# 编辑 server_name 和证书路径后：
sudo nginx -t
sudo systemctl reload nginx
```

证书可由已有 ACME 客户端（如 Certbot）申请。证书续期后按实际方式重载 Nginx；如直接使用 Go 的 `-cert` / `-key`，续期后需要重启 Go 服务。不要关闭浏览器证书校验。

### 子目录示例

Go：

```bash
/opt/easychooser/easychooser-web -addr 127.0.0.1:8088 -base-path /chooser/
```

Nginx 启用配置文件中注释的 `location = /chooser` 与 `location /chooser/`，并去掉默认的 `location /`（否则会重复反代）。`proxy_pass http://127.0.0.1:8088;` 末尾**不要加斜杠**，以保留 `/chooser/` 前缀。随后依次检查：

```bash
curl -f https://easychooser.zlight106.cn/chooser/healthz
curl -f https://easychooser.zlight106.cn/chooser/api/version
curl -f https://easychooser.zlight106.cn/chooser/sw.js
```

首页、帮助、Manifest、示例、AI 提示词及 `/chooser/api/grade`、`/chooser/api/ai/test` 都由同一前缀提供。Service Worker 范围由脚本目录决定，所有业务请求均使用相对路径。

## 4. 安全与 AI 转发

- AI 接口仅接受同源 POST 和 `application/json`；不发送 CORS 允许头。
- 浏览器只把自己的 DeepSeek API Key 随请求发到同源 Go 服务；Go 以 `Authorization: Bearer` 发往固定的 `https://api.deepseek.com/chat/completions`，不读取用户提供的转发地址，不跟随上游重定向，不持久化 Key。
- 服务端限制请求体 512 KiB、单次 64 空、每 IP 每分钟 20 次且突发 5 次、全服务端 4 个并发、上游 30 秒超时，并处理 400/401/402/429/5xx、超时、网络异常和非法 JSON/JSON Output。
- 反向代理应覆盖传 `X-Real-IP`；Go 仅在直接连接来源为回环地址时信任它，避免直连客户端伪造限流桶。
- API Key 不在 URL 查询参数中；不要在 Nginx/代理访问日志中启用请求体记录。
- 正式访问必须为 HTTPS。PWA 安装、Service Worker 和完整离线页面在受信任 HTTPS 下工作。

## 5. 静态部署说明

纯静态 Nginx/对象存储部署可使用 `easychooser-web-v1.5.1.zip`，支持全部本地选择题/填空题判分、错题、历史、PWA 和备份。**纯静态部署没有 `/api/grade` 与 `/api/ai/test`，因此不能使用 DeepSeek AI 阅卷**；填空题 semantic 空会保留为待批阅。若需要 AI 阅卷，请部署 Go 服务端（可放在 Nginx 后）。

站点备案号在纯静态部署中编辑 `site-config.js` 的 `window.CHOOSER_SITE_ICP`，填写真实备案号；留空时页脚隐藏。不要编造备案号。

## 6. 升级与回滚

先备份服务器旧二进制并确认访问者已导出重要浏览器记录；本仓库不包含自动覆盖生产版本的动作。建议：

```bash
sudo cp -p /opt/easychooser/easychooser-web /opt/easychooser/easychooser-web.previous
sudo install -m 755 ./easychooser-web-v1.5.1-linux-amd64 /opt/easychooser/easychooser-web.next
sudo systemctl stop easychooser
sudo mv /opt/easychooser/easychooser-web.next /opt/easychooser/easychooser-web
sudo systemctl start easychooser
curl -f http://127.0.0.1:8088/healthz
```

回滚只替换程序；浏览器中的旧题库与学习数据由 IndexedDB `chooser-classroom-web-v1` 持久化，Service Worker 仅清理旧的静态缓存，不清理 IndexedDB。升级前仍建议在应用内导出备份。清空站点数据、无痕模式或浏览器存储回收可能删除浏览器记录，服务器不保存这些数据。
