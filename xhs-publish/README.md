# 小红书内容生成流水线（Node + MCP）

输入一个主题 → 搜索真实热门笔记 → 拆解爆款规律 → 生成标题/正文/标签 → 渲染封面图集

![license](https://img.shields.io/badge/license-MIT-blue.svg)
![node](https://img.shields.io/badge/node-%3E%3D18-339933.svg)
![platform](https://img.shields.io/badge/platform-Windows-lightgrey.svg)
![deps](https://img.shields.io/badge/dependencies-0-brightgreen.svg)

---

## 这是什么

一个开源的小红书内容生产流水线。它不是让模型凭空写一篇"小红书风"的文案，而是先把真实爆款拆开看：

1. **抓**：按关键词搜小红书，取热度前 N 篇（标题 / 作者 / 赞藏评 / 正文 / 话题标签）
2. **拆**：提炼标题套路、正文结构、高频词、可借鉴的技巧和要避开的坑
3. **写**：照着拆出来的规律写标题、封面前言、正文、SEO 标签
4. **画**：本地渲染 6 张 1080×1440 封面（封面页 + 内容页 + 结尾页）
5. **存**：`result.json` + `covers/*.png` + `article.md` 归档

项目有两种形态：

- **网页应用**（`src/` + `public/`）：浏览器里填主题、点按钮，SSE 实时看进度
- **AI 技能**（`skills/xhs-note-optimizer/`）：装进支持技能的 AI 客户端，由对话里的 AI 直接写文案，不需要模型 Key

> 纯 Node 内置模块实现，`npm install` 都不用跑；封面用 PowerShell 绘制，不依赖浏览器。

## 效果

### 一句话出整套内容

![完整流程](docs/xhs-demo.gif)

> 填主题 → 搜索真实笔记 → 分析爆款 → 写文案 → 出封面，全程约 1 分钟。

### 数据不是编的：真实打开小红书搜索

![站内搜索](docs/xhs-browse.gif)

> 真的在浏览器里输入关键词、搜索、点开笔记详情。每一篇参考笔记都是当时真实抓到的。

## 以前 vs 现在

| 以前 | 现在 |
|---|---|
| 搜关键词，翻十几篇笔记 | 一句话，自动搜前 N 篇 |
| 手动总结"它们为什么火" | 自动拆解标题套路 / 正文结构 / 高频词 / 避坑 |
| 对着爆款硬憋文案 | 照着拆出来的套路写，不照抄 |
| 找模板、调字号、配封面 | 本地出 6 张 1080×1440 封面 |

## 特性

| | |
|---|---|
| 🔍 **真数据** | 走本地登录态真实搜索，不是让模型瞎编热点 |
| ✍️ **真套路** | 先拆解、再动笔；参考笔记的标题/赞藏评随时可点开核对 |
| 🖼 **真出图** | 本地 PowerShell 绘制，3 套模板轮换，文字自动换行、自动降字号 |
| 🔐 **登录只扫一次** | 扫码后长期有效；等待期间不轮询、不刷页面 |
| 🪶 **零依赖** | 只用 Node 内置模块 |
| 🧾 **可追溯** | 每篇参考笔记都留了标题、作者、互动数据、链接 |
| 🎯 **可控** | 笔记数 1–50、封面模板自选、搜索源可切（真实 / 示例数据 / 兼容接口） |

## 它怎么工作

```
主题
 └─▶ 小红书搜索（MCP，本地登录态）
      └─▶ 爆款分析（标题套路 / 结构 / 高频词 / 技巧 / 避坑）
           ├─▶ 标题
           └─▶ 正文
                └─▶ 封面前言
                     └─▶ 封面渲染（PowerShell，1080×1440 × 6 张）
                          └─▶ 归档 result.json / covers/*.png / article.md
```

四个环节的提示词都在 `src/pipeline.js`，改一行就能换风格：

| 环节 | 提示词常量 | 输出 |
|---|---|---|
| 爆款分析 | `ANALYZE_SYSTEM` | 标题套路 / 结构 / 高频词 / 技巧 / 避坑 |
| 标题 | `TITLE_SYSTEM` | 短、抓人，10–20 字，不带 emoji |
| 正文 | `BODY_SYSTEM` | 痛点开场 → 分步说明 → 求助式收尾 |
| 封面前言 | `FOREWORD_SYSTEM` | ≤40 字，引导看正文 |

## 快速开始（网页版）

环境：Windows 10/11 + Node.js 18+

```bash
git clone <你的仓库地址>
cd xhs

copy .env.example .env      # 填入 LLM_API_KEY（DeepSeek 或任意 OpenAI 兼容接口）
npm run download:mcp        # 首次：下载小红书搜索程序
npm start                   # 打开 http://127.0.0.1:3211
```

首次运行会做两件慢事（各一次）：

1. 搜索服务下载内置浏览器（约 190MB）
2. 弹二维码，用小红书 App 扫码登录

之后填主题、点「生成一条龙」即可。

## 在 macOS / Linux 上用

搜索、网页、写文案这些部分本身是跨平台的（搜索程序官方就提供 macOS / Linux 版本），只有「出封面」这一块用了 Windows 的 PowerShell + `System.Drawing`。

所以 Mac 用户有两种方式：

1. **等社区移植**：替换 `scripts/render.ps1`（欢迎 PR）
2. **让 AI 帮你改**：用支持对话改代码的 AI 工具（比如 Tokcos AI）打开这个项目，说一句：

   > 这个项目的封面渲染是 Windows 的 PowerShell 实现，帮我改成 macOS 能跑的版本（用本机 Chrome 截图即可）

   它会读代码、定位渲染层、把 PowerShell 换成用本机 Chrome 截图的实现，顺手把搜索程序的平台判断也一起改掉——你不用自己写代码。（实际效果取决于模型能力，改完记得自己跑一遍验证）

## 用 AI 技能跑（可选）

如果不想配模型 Key，项目里的 `skills/xhs-note-optimizer` 可以让对话里的 AI 来写文案，脚本只负责搜索和渲染。

把技能目录导入支持技能扩展的 AI 客户端，然后说：

```
去小红书搜索 手机支架，找前 5 篇优化一篇新文章
```

技能自带运行时（搜索服务、渲染器），不需要额外装环境，也不需要 `LLM_API_KEY`。

> 仓库不含二进制：把 `npm run download:mcp` 下载的 `xiaohongshu-mcp-windows-amd64.exe`
> 复制到 `skills/xhs-note-optimizer/app/vendor/` 即可。

## 配置

```ini
PORT=3211

LLM_BASE_URL=https://api.deepseek.com
LLM_API_KEY=
LLM_MODEL=deepseek-chat
LLM_MODE=live            # live | mock

SEARCH_PROVIDER=mcp      # mcp | mock | http
SEARCH_TOP_N=10
SEARCH_CONTENT_TOP_N=3   # 前几篇补正文
SEARCH_SORT=最多点赞
MCP_URL=http://127.0.0.1:18060/mcp

COVER_TEMPLATES=warm,paper,dark
COVER_MAX_PAGES=6
```

## 目录

```
src/
  server.js        HTTP + SSE，静态文件，登录等待
  pipeline.js      四个 LLM 节点（提示词都在这里）
  llm.js           OpenAI 兼容调用（超时 + 重试 + JSON 解析）
  search/          统一字段、provider 分发、MCP 客户端
  cover.js         主题、分页、渲染调度
  config.js        .env 读取
public/            前端（原生 JS，无构建）
scripts/           MCP 启动、封面渲染、演示录制
skills/
  xhs-note-optimizer/   AI 技能版（自带运行时，不含二进制）
docs/              演示 GIF、解说词
```

## 常见问题

**Q：一定要 Windows 吗？**

开箱即用是 Windows（封面渲染用了 `System.Drawing`）。macOS / Linux 上搜索、网页、文案都能跑，只有「出封面」需要换渲染器——可以用 AI 工具一句话让它改，见上文「在 macOS / Linux 上用」。

**Q：没有模型 Key 能用吗？**

`LLM_MODE=mock` 可以用示例内容跑通界面；也可以用技能版，由对话里的 AI 写文案。

**Q：搜索很慢？**

单次 30–60 秒（真实浏览器 + 详情页补正文）。把 `SEARCH_CONTENT_TOP_N` 调成 0 会快一些。

**Q：会不会有账号风险？**

见下方合规声明。请控制频率，不要用于批量刷量。

## 路线图

- [ ] 违禁词 / 极限词检查
- [ ] 标题与原笔记去重
- [ ] 封面模板可视化编辑
- [ ] 发布到草稿箱
- [ ] 发布后数据回流

## 合规声明

- 仅供学习与个人内容创作使用
- 数据通过本地登录态获取，请遵守平台服务条款、控制请求频率
- 不提供刷量、养号、批量发布能力
- 因使用导致的账号风险由使用者自行承担，与平台官方无关

## 关于这个项目

需求由人提出，代码、调试、文档由 AI 助手在对话中完成，人负责验收和决策（开发环境：Tokcos AI，https://www.tokcos.cn ）。

## 致谢

- xpzouying/xiaohongshu-mcp —— 小红书搜索/登录（Apache-2.0）：https://github.com/xpzouying/xiaohongshu-mcp
- go-rod/rod —— 浏览器自动化：https://github.com/go-rod/rod
- mattdesl/gifenc —— 演示 GIF 编码：https://github.com/mattdesl/gifenc

## License

MIT
