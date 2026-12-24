<p align="center">
  <img src="docs/assets/dsh-workbuddy-account-usage-card.png" width="640" alt="dsh-workbuddy-account 设置页：每天自动签到开关、四张信息卡片、六个等宽操作按钮、通用设置与 OAuth 登录引导（示例账号，无真实账号信息）" />
</p>

<h1 align="center">dsh-workbuddy-account</h1>

<p align="center"><b>把本机登录的 WorkBuddy 模型（国内版与国际版）接入 DeepSeek Harness：每次刷新自动读取积分倍率，逐模型开关图片输入，多账号可切换，并带每日签到与只读积分概览。</b></p>

<p align="center">
  <a href="README.en.md">English</a> ·
  <a href="#文档索引">文档索引</a> ·
  <a href="CHANGELOG.md">更新日志</a> ·
  <a href="https://github.com/byteat/dsh-workbuddy-account/issues">问题反馈</a>
</p>

<p align="center">
  <a href="https://github.com/byteat/dsh-workbuddy-account/releases"><img src="https://img.shields.io/github/v/release/byteat/dsh-workbuddy-account?style=flat-square&label=release" alt="GitHub release"></a>
  <a href="https://github.com/byteat/dsh-workbuddy-account/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/byteat/dsh-workbuddy-account/ci.yml?branch=main&style=flat-square&label=tests" alt="test status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/byteat/dsh-workbuddy-account?style=flat-square" alt="MIT license"></a>
  <a href="https://github.com/byteat/dsh-workbuddy-account/stargazers"><img src="https://img.shields.io/github/stars/byteat/dsh-workbuddy-account?style=flat-square" alt="GitHub stars"></a>
  <a href="https://dshfind.com/plugins/byteat/dsh-workbuddy-account"><img src="https://dshfind.com/api/badge/byteat/dsh-workbuddy-account" alt="dshfind plugin"></a>
</p>

## 简介

一个独立的 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) bundle 插件，把本机已登录的 WorkBuddy 账号接到 DSH 的模型选择器。
国内版与国际版是两个并行供应商（`workbuddy` / `workbuddy-global`），可同时使用、互不干扰。聊天路由沿用本机 WorkBuddy 登录态；账号池、签到与所有批量写操作只使用插件 OAuth 登录态（`owner=plugin`），在设置页用浏览器登录一次即可。

插件本身不提供账号、不共享凭据、不绕过计费：每次调用都消耗**你自己账号**的额度，按上游给出的倍率真实扣费，插件从不修改账号状态。

## 1.0.2 更新说明

- **布局与图标**：顶部「立即签到 / 刷新状态 / 兑换账号 / 点亮账号 / 测试账号 / 重新检测账号」六个等宽按钮配同风格线性图标、紧凑单行排列（完成态显示「已全部签到」且不溢出）；修复子页签栏裁切与通用设置区域开关重复显示；市场截图改为浅色模式。
- **签到跨两区**：手动「立即签到」与自动签到都同时覆盖国内版与国际版全部插件 OAuth 账号，签到时已签到的自动跳过。
- **批量动作跨两区**：「兑换账号」「点亮账号」「测试账号」作用于国内版与国际版全部插件 OAuth 账号（不再局限于当前区域或池勾选成员）。
- **模型下拉与导出计数**：「当前使用的模型（全池统一）」下拉直接列出对应地区已开启的模型，无需等待目录刷新；修复「导出所有账号与设置（N）」因合并两区重复计数的问题，按账号 id 去重。
- **文案对齐**：「每日目标时间」改为「自动签到时间」，并同步更新下方说明文案与最新逻辑一致。

## 1.0.0 首个正式版

本项目 fork 自 [`dingminhua/dsh-connect-workbuddy`](https://github.com/dingminhua/dsh-connect-workbuddy)（v5.43.1），在其基础上合并国际版全账号每日签到（`workbuddy-global-checkin` 1.3.1）、统一两区签到引擎与设置页并整体改名而成；1.0.0 是 `byteat/dsh-workbuddy-account` 的首个正式发布版本。

`dsh-workbuddy-account` 把本机登录的 WorkBuddy 模型（国内版与国际版）接入 DeepSeek Harness：单一设置入口、统一签到引擎、插件 OAuth 账号池、实时积分倍率与每日自动签到。凭据库、设备盐、billing 请求头与调度框架统一复用，不保留第二套插件、定时器或状态文件。详见[国际版全账号每日自动签到](docs/GLOBAL-CHECKIN.md)与 [RELEASE_NOTES.md](RELEASE_NOTES.md)。

- **单一设置入口**：国内版 / 国际版两个供应商在同一页签切换，统一签到风格界面；四张信息卡片汇总两区今日已签、今日签到积分、可用积分合计与自动签到状态；「每天自动签到」开关独占一行，「立即签到」「刷新状态」「兑换账号」「点亮账号」「测试账号」「重新检测账号」六个等宽按钮均匀排列并带悬停说明卡片；「立即签到」覆盖当前区域全部插件账号，兑换/点亮/测试作用于账号池中已勾选的插件账号；相同设置合并为「通用设置」一处生效，区域独有设置按「国内版 / 国际版」分别读写。
- **两区统一签到引擎**：插件 OAuth 账号按本地时间 ±30 分钟随机时刻执行、启动补签、失败重试、已签即止；签到记录合并显示两区并标注来源。
- **插件态账号与账号池登录入口**：两区只使用 `owner=plugin` 的 OAuth 凭据执行写操作，桌面端/导入凭据只读，避免桌面端被登出；登录入口收在账号池「账号工具」中，扫码/浏览器授权后登录态自动保存、按 uid/domain 去重加入对应区域账号池，旧登录不丢失。CN 侧统计与聊天路由的桌面凭据读取不变。
- **全量导入导出**：一次导出国内版与国际版全部账户与所有设置项（共享设置、区域配置、签到状态与设备盐），导入按区域写回、去重、保留旧登录，兼容旧格式。

## 风险提示

> **WorkBuddy 已开始限制非官方客户端请求。上游一旦收紧限制，插件可能失效。请先阅读[免责声明](#免责声明)，自行评估账号风险；使用官方 WorkBuddy 客户端始终是最安全的选择。**

本插件依赖 WorkBuddy 客户端自身的接口（非官方开放 API），上游调整时可能需要跟着调整。详见[风险提示](docs/README/01-风险提示.md)与[已知限制](docs/README/16-已知限制.md)。

## 快速开始

前置：已安装并登录 WorkBuddy 桌面 App；DSH 版本需 `0.1.7-rc.1` 及以上（详见[安装与版本要求](docs/README/07-安装.md)）。

```sh
# 安装（本仓库暂未发布到 npm，使用 GitHub Release 预构建包）
dsh plugin --profile desktop add github:byteat/dsh-workbuddy-account

# 或安装对应版本的 Release 预构建包（安装后需重启 DSH）
dsh plugin --profile desktop add https://github.com/byteat/dsh-workbuddy-account/releases/download/v1.0.2/dsh-workbuddy-account-1.0.2.tgz

dsh plugin --profile desktop exec dsh-workbuddy-account doctor   # 第一行确认版本
```

安装、更新或卸载后需重启对应的 DSH 进程。配置入口在**设置面板左侧导航的「WorkBuddy」**。刚发布的版本请写精确版本号，原因与两种绕过路径见[更新](docs/README/08-更新.md)。

### 受支持的宿主范围

本插件要求 DSH `0.1.7-rc.1` 及以上，上界为 `<0.4.0-0`（`0.4.0` 线明确拒绝；`0.3.0-rc.1` 已真机复核）。
随包门禁逐条核对 `dsh-*` peer 范围，任一条不满足就会跳过整个组合包。
完整版本判定表与预发布说明见[安装 · 受支持的宿主范围](docs/README/07-安装.md)。

## 功能一览

| 功能 | 说明 | 详细文档 |
| --- | --- | --- |
| 双供应商并行 | 国内版 `workbuddy` / 国际版 `workbuddy-global`，可同时在线，按 tab 分栏管理 | [功能特性](docs/README/02-功能特性.md) |
| 模型管理 | 刷新目录、逐项勾选（草稿需保存）、默认推理档、图片输入、可关闭思考、活动徽标与繁忙度 | [功能特性](docs/README/02-功能特性.md) |
| 自动刷新倍率 | 默认开启、每 6 小时只读重读已保存行的价格与活动徽标，不增删模型；带抖动、失败退避与 429 处理 | [功能特性](docs/README/02-功能特性.md) |
| 账号池 | 多选账号、批量签到/测试、开启后自动换号；成员默认空、显式勾选；每区独立的「自动刷新即将过期的登录」开关 | [账号池](docs/README/06-账号池.md) |
| 只读积分读数 | 卡片与输入框胶囊显示余额，按会话模型自动切区，每 5 分钟刷新 | [功能特性](docs/README/02-功能特性.md) |
| 国际版全账号每日签到 | 设置 →「WorkBuddy」→「国际版」区域，页头「每天自动签到」开关与信息卡片；±30 分钟随机时刻、启动补签、失败重试、已签即止；工具 `dsh_workbuddy_account` 与 CLI `checkin` | [GLOBAL-CHECKIN](docs/GLOBAL-CHECKIN.md) |
| 生图 / 生视频 | `workbuddy_draw_image` / `workbuddy_draw_video`，默认关闭、逐区授权，**会真实扣费** | [功能特性](docs/README/02-功能特性.md) |
| 联网搜索 | 让 DSH 的 `web_search` 走 WorkBuddy 登录态，默认关闭 | [联网搜索](docs/README/03-联网搜索.md) |
| CLI 路线 | `codebuddy_ask` 工具 + `/codebuddy` 指令，让本机 CodeBuddy CLI 直接干活，默认关闭 | [CLI 路线](docs/README/10-CLI路线.md) |
| 命令行诊断 | `status` / `doctor` / `checkin` / `logout`，无需浏览器确认状态 | [命令行](docs/README/11-命令行.md) |

更多能力（模型可用性测试、排队位次、福利领取、扫码登录、凭据导入导出、渠道校验兜底等）见[功能特性全文](docs/README/02-功能特性.md)。

**图标样式**：在设置页「能力」tab 最下方选择，默认是 Claude 风格图标，另一个选项是本插件原图标；选择立即应用到侧边栏、页头和面板，保存在当前浏览器（其他浏览器需单独设置）。

## 文档索引

各项能力的完整说明按章节放在 `docs/README/`，点击标题即可跳转：

**入门与安全**

- [风险提示](docs/README/01-风险提示.md) — 非官方接口风险与账号评估
- [安装](docs/README/07-安装.md) — 版本要求、宿主范围、安装排错（`ERR_PNPM_IGNORED_BUILDS`）
- [更新](docs/README/08-更新.md) — 市场索引滞后、pnpm 等待期与绕过路径
- [平台支持](docs/README/09-平台支持.md) — Windows / macOS / Linux 差异、服务器搬运凭据
- [免责声明](docs/README/17-免责声明.md) — 账号风险与使用边界

**核心功能**

- [功能特性](docs/README/02-功能特性.md) — 全部能力的完整说明
- [工作原理](docs/README/04-工作原理.md) — 双栈隔离、凭据读取、加密字段处理
- [账号池](docs/README/06-账号池.md) — 自动换号、排序规则、批量动作、出池/回池
- [联网搜索](docs/README/03-联网搜索.md) — WorkBuddy 搜索提供方配置与边界
- [WorkBuddy Ai签到](docs/GLOBAL-CHECKIN.md) — 国际版全账号自动签到、与上游写权限差异及依据

**网络与排障**

- [CN 网关回退](docs/README/05-CN网关回退.md) — 公司网络 SNI 拦截与备选主机
- [反向代理 / 局域网访问](docs/README/15-反向代理.md) — `trustedHosts` 与 403 排查
- [命令行](docs/README/11-命令行.md) — 诊断命令与设备身份环境变量
- [已知限制](docs/README/16-已知限制.md) — 凭据、策略拒绝、跨区域上下文等已知问题

**进阶与项目**

- [CLI 路线](docs/README/10-CLI路线.md) — CodeBuddy CLI 桥接的配置、权限与边界
- [开发](docs/README/12-开发.md) — 构建、`link:` 安装、宿主心跳、`chatStream()` 用法
- [市场收录与展示](docs/README/13-市场收录.md) — 注册表条目、截图与包元数据
- [隐私与脱敏](docs/README/14-隐私与脱敏.md) — 无遥测承诺与仓库脱敏规则
- [致谢](docs/README/18-致谢.md) — 参照项目与许可证

第三方依赖合规说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。本项目采用 MIT 许可证（见 [LICENSE](LICENSE)），并保留上游 `dingminhua/dsh-connect-workbuddy`（LaoDing）与合并的 `workbuddy-global-checkin` 模块贡献者的原始版权声明；fork 修改版权归 byteat 所有。

## 平台支持

Windows、macOS、Linux 都是受支持目标，**macOS 是一等目标平台**：插件在本机 macOS 上真机运行与实测验证；Windows 与 Linux 由 CI 跑完整套件，凭据路径、进程心跳、App 定位、设置写入保留 Windows 专属分支与测试。
各平台差异与已知限制见[平台支持](docs/README/09-平台支持.md)，平台约束登记处见
[`docs/WINDOWS.md`](docs/WINDOWS.md)。

## 免责声明

本项目**仅供个人学习和研究使用**，第三方接入存在账号或功能受限、**账号封禁**等风险；能够正常调用、正常扣费不代表获得官方授权。因使用本项目产生的后果由使用者自行承担，作者不对任何直接或间接损失负责。
本项目与腾讯、WorkBuddy、DeepSeek 均无关联，未获其授权或认可。完整条款见[免责声明](docs/README/17-免责声明.md)。

## 许可证

[MIT](LICENSE) · Copyright (c) 2026 LaoDing
