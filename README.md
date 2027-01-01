# EasyChooser（原“选择器”）by zlight106

**[网页版 v1.6.3 下载](https://github.com/zlight-GA106/chooser/releases/tag/web-v1.6.3)** · [Windows 桌面版](https://github.com/zlight-GA106/chooser/releases/tag/v1.6.2) · [使用与题库编写指南](web/dist/help.html) · [服务端部署说明](web/README-server.md)

EasyChooser 支持课堂练习、随机考试和错题重练。网页版把网页、示例和默认题库打包到一个 Go 可执行文件中。学生用手机、平板或电脑的浏览器访问，题库和进度保存在各自设备上。

## Web v1.6.4 使用说明

[首次答题](web/dist/help.html#start) · [CSV 导入](web/dist/help.html#csv) · [填空 XML](web/dist/help.html#fill) · [错题导出](web/dist/help.html#history) · [换设备](web/dist/help.html#safety) · [离线更新](web/dist/help.html#deploy)

下载区指向已经发布的 v1.6.3。要使用下面的新版功能，请使用 main 分支构建，或由网站管理员更新部署。

- 网站、标签页和 PWA 安装名称统一为 EasyChooser，手机桌面和浏览器使用同一套蓝色勾选图标。
- 交卷、移除错题、覆盖进度、恢复备份、删除题库和更新页面均在网页内确认。按 Esc 或点击取消可返回。关闭标签页时的未保存提醒仍由浏览器显示。

- 新手指引默认收起，点击标题即可展开。帮助页支持目录跳转和返回目录，章节切换、展开与点击反馈遵循系统的减少动态效果设置。
- 在错题本点「筛选」，再点「导出错题到xml」，一次导出筛选结果的全部页。导出的题库可直接导入练习。
- 页面、题目和按钮加入短动画，跟随系统的减少动态效果设置。
- 联网时点击首页「检查更新」，确认后重新下载应用缓存并刷新，保留答题记录和本机题库。部署源码更新后请先重新构建 Go 程序或更新静态文件。

## Web v1.6.3 更新

- 同一轮答题中，切换题号、标记、提交、查看即时反馈和 AI 阅卷更新时保留滚动位置。遇到较短的题目，页面最多滚到新内容的底部。
- 在错题本点击「移除错题」并确认，可清除当前题库里这一题的错误次数。成绩、历史作答和原题保留。以后再答错时从 1 次开始累计。
- 升级已安装的 PWA 时，联网打开一次，关闭该站点所有旧标签页和应用窗口，再重新打开。无需清理站点数据。

## 选择下载文件

| 使用场景 | 文件 |
| --- | --- |
| Linux x86-64 服务器 | [easychooser-web-v1.6.3-linux-amd64](https://github.com/zlight-GA106/chooser/releases/download/web-v1.6.3/easychooser-web-v1.6.3-linux-amd64) |
| Windows x86-64 服务器 | [easychooser-web-v1.6.3-windows-amd64.exe](https://github.com/zlight-GA106/chooser/releases/download/web-v1.6.3/easychooser-web-v1.6.3-windows-amd64.exe) |
| 两个平台的服务端、说明和 Go 许可证 | [easychooser-server-v1.6.3.zip](https://github.com/zlight-GA106/chooser/releases/download/web-v1.6.3/easychooser-server-v1.6.3.zip) |
| 已有静态网站，直接部署网页文件 | [easychooser-web-v1.6.3.zip](https://github.com/zlight-GA106/chooser/releases/download/web-v1.6.3/easychooser-web-v1.6.3.zip) |
| 校验以上四个文件 | [SHA256-WEB-v1.6.3.txt](https://github.com/zlight-GA106/chooser/releases/download/web-v1.6.3/SHA256-WEB-v1.6.3.txt) |

Windows 网页服务端启动后需用浏览器访问。如需独立运行的 Windows 桌面 App，请查看[桌面版使用说明](使用说明.md)。

## 开始使用

1. 选择内置题库，或在首页点击 **导入题库**，选择 CSV 或 XML。进入 **设置 → 题库管理** 可搜索、新建、编辑、重命名、导出、删除题库，或备份及恢复全部数据。网页版直接进入设置，无需密码。
2. 用 **设置** 指定起止题号，选择是否显示答案、允许上一题或立即评分。允许上一题和立即评分互斥。在首页可勾选随机选项，选择顺序练习或随机抽题。
3. 答题时展开答题卡，点击题号切换。红色为未完成，绿色为已完成，黄色为已标记。已提交的题目锁定，未提交的草稿可继续编辑。可暂停，随后从首页继续。
4. 交卷后查看本轮得分、历史成绩和错题次数。填空题遇到待复核时，可在待批阅中重试或手动处理。

### 编写题库

选择题、判断题可从 [CSV 示例](web/dist/example.csv) 或 [XML 示例](web/dist/example.xml) 开始。Excel 保存请选择 **CSV UTF-8（逗号分隔）**。多选答案可以写成 `AC`。XML 可以混排选择和填空题。

```xml
<?xml version="1.0" encoding="UTF-8"?>
<quiz title="Linux 命令练习">
  <question type="fill_blank" score="1">
    <text>显示当前目录绝对路径的命令是什么？</text>
    <reference_answer>pwd</reference_answer>
    <accepted_answer>/bin/pwd</accepted_answer>
    <accepted_answer>/usr/bin/pwd</accepted_answer>
    <explanation>pwd 输出当前工作目录的路径。</explanation>
    <category>文件管理</category>
    <source>课堂练习</source>
  </question>
</quiz>
```

支持 NVVocab-APP 的 `fill_blank` 题目和 `ncre_linux_fill_bank` 专项题库。每道填空题可添加多个可接受答案。旧版网页多空题库继续按原有数据读取。完整样例和可复制的出题提示词见[填空 XML](web/dist/fill-blank-example.xml)与[帮助页](web/dist/help.html)。

### AI 阅卷与离线使用

- 空答案判错。按设置处理空白、首尾标点和大小写，命中参考答案或等价答案后直接判对。以上步骤均在本地完成。
- 其他答案在已配置密钥且联网时自动复核。未配置密钥、服务余额不足、请求失败、响应解析失败或模型无法确定时，答案保留为待复核。记录包含判定原因、置信度和来源。
- 在 **设置 → AI 阅卷设置** 选择 DeepSeek 或 OpenAI Compatible，填写服务地址、模型和自己的 API Key，可测试连接、编辑提示词或恢复默认值。连接测试也会调用模型。
- 浏览器向选定服务的 `/chat/completions` 直接发送题干、参考答案、可接受答案、解析和本次作答。密钥只保存在当前页面内存中，刷新后需重新填写。Go 服务不转发 AI 请求。服务商须允许网页来源跨域访问及 `Authorization`、`Content-Type` 请求头。
- 首次通过 HTTPS 或 localhost 在线访问并完成缓存后，可离线答题和本地判分。IndexedDB 按浏览器和站点保存进度。更换浏览器、设备或站点来源前，请先导出 JSON 备份。恢复备份会替换当前浏览器中的数据。

## Linux 部署

在 Linux x86-64 上运行以下命令。下载目录中同时放置校验文件即可核验下载的程序。

```bash
release=https://github.com/zlight-GA106/chooser/releases/download/web-v1.6.3
curl -fLO "$release/easychooser-web-v1.6.3-linux-amd64"
curl -fLO "$release/SHA256-WEB-v1.6.3.txt"
grep '  easychooser-web-v1.6.3-linux-amd64$' SHA256-WEB-v1.6.3.txt | sha256sum -c -
chmod +x easychooser-web-v1.6.3-linux-amd64
./easychooser-web-v1.6.3-linux-amd64 -addr 127.0.0.1:8088 -base-path /quiz/
```

在另一终端运行 `curl -fsS http://127.0.0.1:8088/quiz/healthz`。本机预览地址为 [http://127.0.0.1:8088/quiz/](http://127.0.0.1:8088/quiz/)。供手机访问时，在 Nginx HTTPS 站点中配置以下反向代理。保留 `proxy_pass` 中的原始路径，网页与 Go 服务都使用 `/quiz/` 前缀。

```nginx
location /quiz/ {
    proxy_pass http://127.0.0.1:8088;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

检查配置并重载 Nginx 后访问 `https://你的域名/quiz/`。如部署在根目录，省略 `-base-path /quiz/` 并把 location 改为 `/`。

### systemd 常驻

使用 [deploy/easychooser.service](deploy/easychooser.service)，或直接管理：

```bash
sudo install -m 644 deploy/easychooser.service /etc/systemd/system/easychooser.service
sudo systemctl daemon-reload
sudo systemctl enable --now easychooser
sudo systemctl status easychooser --no-pager
```

服务默认执行 `/opt/easychooser/easychooser-web-v1.6.3-linux-amd64 -addr 127.0.0.1:8088`。子目录部署时在 `ExecStart` 追加 `-base-path /quiz/`。需要页脚备案号时设置 `-icp '<真实备案号>'` 或 `Environment=CHOOSER_ICP=<真实备案号>`；留空则不显示页脚，示例不提供任何虚构备案号。修改单元后执行 `daemon-reload` 和 `restart`。

## Windows 部署

在下载目录用 PowerShell 执行：

```powershell
Get-FileHash .\easychooser-web-v1.6.3-windows-amd64.exe -Algorithm SHA256
.\easychooser-web-v1.6.3-windows-amd64.exe -addr 127.0.0.1:8088
```

在本机访问 [http://127.0.0.1:8088/](http://127.0.0.1:8088/)。局域网授课可将监听地址改为 `0.0.0.0:8088`，学生访问教师机局域网 IP 和对应端口。远程设备需要 HTTPS 才能启用离线缓存。

## 更新和源码构建

升级前备份浏览器数据。替换服务端程序时保持原协议、域名、端口和路径，重启服务，关闭旧标签页再打开。静态部署时将静态包完整解压到同一目录，确保 `sw.js` 和入口 HTML 可重新验证缓存。

在仓库根目录用 Go 1.22 或更高版本构建。Go 会嵌入 `web/dist/`，网页变更后需重新编译。

```bash
cd web
go build -trimpath -ldflags="-s -w" -o chooser-server .
./chooser-server -addr 127.0.0.1:8088
```

在 Windows 上用 PowerShell 运行 `./web/package-release.ps1` 可生成上述两个服务端、两个 ZIP 和 SHA-256 校验文件。测试入口见 [服务端说明](web/README-server.md#验证)。

## 许可证

本项目遵循 [LICENSE](LICENSE) 中的 GPL-3.0。Go 许可证说明见 [web/LICENSE-Go.txt](web/LICENSE-Go.txt)。
