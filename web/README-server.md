# EasyChooser Web v1.6.4 Go 服务端

只使用 Go 标准库。编译时把 `dist/` 中的网页、题库、图标、帮助、示例和 AI 提示词一起嵌入服务端；运行不需要 Node.js、Python、Go 运行时、外置网页目录或数据库。答题、题库、错题、进度和历史仍保存在访问者浏览器。

## 选择版本

已发布的 v1.6.3 下载包对应旧版网页。部署当前源码请按下文构建。Go 程序在编译时嵌入 dist，修改帮助、图标或样式后要重新构建。纯静态站点需完整同步 dist，保留原有站点地址。

升级后，联网打开站点，关闭旧页面并重新打开。新版首页点击「检查更新」，在页面内确认后会重新下载应用资源。不要清空 IndexedDB。可打开 help.html 检查新版目录、返回目录按钮和 EasyChooser 图标。详细使用步骤见 [网页版帮助](dist/help.html)。

## Windows 部署

在源码的 web 目录打开 PowerShell，使用 Go 1.22 或以上版本构建和启动。

```powershell
go build -trimpath -o EasyChooser.exe .
.\EasyChooser.exe -addr 127.0.0.1:8088
```

打开 http://127.0.0.1:8088/。服务端已嵌入网页和默认题库。

## Linux 部署

下载单文件，或在本目录用 Go 构建。默认内嵌 dist，更新网页后重新编译即可。

```bash
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o easychooser-web-v1.6.4-linux-amd64 .
chmod +x easychooser-web-v1.6.4-linux-amd64
./easychooser-web-v1.6.4-linux-amd64 -addr 127.0.0.1:8088 -base-path /quiz/
```

Nginx 的 HTTPS 站点中加入以下配置，保留子路径。根路径部署时将两处 /quiz/ 改成 /。

```nginx
location /quiz/ {
    proxy_pass http://127.0.0.1:8088;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

检查 `curl -fsS http://127.0.0.1:8088/quiz/healthz`，访问 `https://你的域名/quiz/`。systemd 的 ExecStart 使用上述启动命令和可执行文件绝对路径。升级时保持协议、域名和端口，先备份浏览器题库，再替换程序、重启服务，关闭旧标签页重新打开。旧的 IndexedDB 数据、错题、答题进度和历史会在原浏览器中读取。

## 设置与 AI

在首页点击“设置”或“导入题库”即可直接操作。题库管理支持 CSV、XML、备份与恢复。详见 [使用说明](dist/help.html)。

在设置中选择 DeepSeek 或兼容服务。填写 API Base URL、模型和个人密钥。密钥绑定当前页面所选服务地址，仅保存在内存中。服务地址需要允许站点跨域请求、POST 以及 Authorization 和 Content-Type 请求头。浏览器直接向所选地址追加 /chat/completions 发起请求。生产环境请使用 HTTPS。Go 仅提供网页、静态文件、healthz 和 api/version。删除旧反代中的 AI 路由。PWA 仅在 HTTPS 或本机安全上下文启用。

## 验证

在 web 目录执行 `go test ./...`。Node 测试依赖见 tests/package.json。用 `node tests/core-node-tests.js`、`node tests/csv-node-tests.js`、`node tests/management-node-tests.js`、`node tests/fill-node-tests.js`、`node tests/ai-gateway-tests.cjs` 验证答题、题库和模拟 AI。在本机启动子路径服务并设置 CHOOSER_URL 后运行 `node tests/ui-v162-tests.cjs` 和 `node tests/ui-v163-tests.cjs`。浏览器测试使用独立临时用户数据。AI 测试只使用模拟响应。

v1.6.3 回归用例覆盖题号跳转、立即评分与异步反馈的滚动位置，以及错题移除、写入回滚、分页、刷新恢复和再次计数。服务端和测试程序都在同一台电脑运行时，可用 `-base-path /quiz/` 参数，环境变量 `CHOOSER_URL` 指向完整入口地址。

Web v1.6.4 专项验证：将环境变量 CHOOSER_URL 指向本机服务地址（含尾部斜杠），运行 `node tests/ui-v164-tests.cjs`。该脚本使用独立浏览器上下文，检查筛选后的 XML、首次指引、动画和手动刷新后的本地记录。
