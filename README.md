<p align="center">
  <img src="docs/assets/dsh-workbuddy-account-usage-card.png" width="640" alt="dsh-workbuddy-account 设置页：每天自动签到开关、四张信息卡片、六个等宽操作按钮、通用设置与 OAuth 登录引导（示例账号，无真实账号信息）" />
</p>

<h1 align="center">dsh-workbuddy-account</h1>

<p align="center"><b>把本机登录的 WorkBuddy 模型（国内版与国际版）接入 DeepSeek Harness：每次刷新自动读取积分倍率，逐模型开关图片输入，多账号可切换，并带每日签到与只读积分概览。</b></p>

<p align="center">
  <a href="README.en.md">English</a> ·
  <a href="#文档索引">文档索引</a> ·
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
国内版与国际版是两个并行供应商（`workbuddy` / `workbuddy-global`），可同时使用、互不干扰。账号列表、聊天路由与导出使用插件 OAuth（`owner=plugin`）或导入（`owner=import`）登录态，不使用桌面 App 登录态；签到与批量写操作只使用插件 OAuth 登录态，在设置页通过网页登录添加即可。

插件本身不提供账号、不共享凭据、不绕过计费：每次调用都消耗**你自己账号**的额度，按上游给出的倍率真实扣费，插件从不修改账号状态。

本项目 fork 自 [`dingminhua/dsh-connect-workbuddy`](https://github.com/dingminhua/dsh-connect-workbuddy)，在其基础上合并每日签到模块并统一国内版与国际版的签到引擎与设置界面，整体改名 `dsh-workbuddy-account`：

- **单一设置入口**：国内版 / 国际版两个供应商在同一页签切换，统一签到风格界面；四张信息卡片汇总两区今日已签、今日签到积分、可用积分合计与自动签到状态。
- **统一签到引擎与批量操作**：插件 OAuth 账号按本地时间前后 30 分钟确定性随机时刻执行、启动补签、失败重试、已签即止；「立即签到」与自动签到同时覆盖两区全部插件账号，「兑换 / 点亮 / 测试」按钮作用于两区插件账号（只读凭据不写入）。
- **插件态 OAuth 登录**：导入凭据只读，桌面 App 登录态不写入金库也不进账号列表（桌面 App 自身登录文件保持只读不动，首次扫描自动清理金库残留的旧 desktop 条目）；在账号池「账号工具」网页登录并完成浏览器授权后，登录态自动保存到插件金库。
- **全量导入导出**：一次导出两区全部插件/导入账户与设置项，每条记录带 `region`，导出计数与文件条数一致；回环导入保留 `plugin` 身份（缺 `refresh_token` 时存为 `import`），拒绝 `owner=desktop` 记录，跨区导入后两区快照同步刷新。
- **记录卡合并与布局**：活动记录两区共用一张卡（切 tab 不换内容、带区域标签）；签到记录合并两区且恒为一张卡（含空态），「清除」按钮经 Host 持久化清空两区历史，两张卡限高滚动；模型「放弃修改 / 保存」移到「从 WorkBuddy 刷新」同行，「鼓励一下」收在设置页底部卡片左侧、右侧标注作者 `byteat`。

## 风险提示

> **WorkBuddy 已开始限制非官方客户端请求。上游一旦收紧限制，插件可能失效。请先阅读[免责声明](#免责声明)，自行评估账号风险；使用官方 WorkBuddy 客户端始终是最安全的选择。**

本插件依赖 WorkBuddy 客户端自身的接口（非官方开放 API），上游调整时可能需要跟着调整。详见[风险提示](docs/README/01-风险提示.md)与[已知限制](docs/README/16-已知限制.md)。

## 快速开始

前置：在设置页通过插件网页登录或导入账号（插件不使用 WorkBuddy 桌面 App 的登录态）；DSH 版本需 `0.1.7-rc.1` 及以上（详见[安装与版本要求](docs/README/07-安装.md)）。

```sh
# 安装（本仓库暂未发布到 npm，使用 GitHub Release 预构建包）
dsh plugin --profile desktop add github:byteat/dsh-workbuddy-account

# 或安装对应版本的 Release 预构建包（安装后需重启 DSH）
dsh plugin --profile desktop add https://github.com/byteat/dsh-workbuddy-account/releases/download/v1.5.11/dsh-workbuddy-account-1.5.11.tgz

dsh plugin --profile desktop exec dsh-workbuddy-account doctor   # 第一行确认版本
```

安装、更新或卸载后需重启对应的 DSH 进程。配置入口在**设置面板左侧导航的「WorkBuddy」**。刚发布的版本请写精确版本号，原因与两种绕过路径见[更新](docs/README/08-更新.md)。

### 受支持的宿主范围

本插件要求 DSH `0.1.7-rc.1` 及以上，上界为 `<0.5.0-0`（`0.5.0` 线明确拒绝；`0.3.0-rc.1` 已真机复核；`0.4.0-alpha.1` 已由上游在官方 npm 宿主复核，本 fork 继承范围与事件兼容并跑通离线套件）。
随包门禁逐条核对 `dsh-*` peer 范围，任一条不满足就会跳过整个组合包。
完整版本判定表与预发布说明见[安装 · 受支持的宿主范围](docs/README/07-安装.md)。

## 功能一览

| 功能 | 说明 | 详细文档 |
| --- | --- | --- |
| 双供应商并行 | 国内版 `workbuddy` / 国际版 `workbuddy-global`，可同时在线，按 tab 分栏管理 | [功能特性](docs/README/02-功能特性.md) |
| 模型管理 | 刷新目录、逐项勾选（草稿需保存）、默认推理档、图片输入、可关闭思考、活动徽标与繁忙度 | [功能特性](docs/README/02-功能特性.md) |
| 自动刷新倍率 | 默认开启、每 6 小时只读重读已保存行的价格与活动徽标，不增删模型；带抖动、失败退避与 429 处理 | [功能特性](docs/README/02-功能特性.md) |
| 账号池 | 多选账号、批量签到/测试、开启后自动换号；成长中心（连签兑换、今日活跃、国内版猫猫旅行，均默认关闭）；成员默认空、显式勾选；每区独立的「自动刷新即将过期的登录」开关 | [账号池](docs/README/06-账号池.md) |
| 只读积分读数 | 卡片与输入框胶囊显示余额，按会话模型自动切区，每 5 分钟刷新 | [功能特性](docs/README/02-功能特性.md) |
| 国际版全账号每日签到 | 设置 →「WorkBuddy」→「国际版」区域，页头「每天自动签到」开关与信息卡片；±30 分钟随机时刻、启动补签、失败重试、已签即止；工具 `dsh_workbuddy_account` 与 CLI `checkin` | [GLOBAL-CHECKIN](docs/GLOBAL-CHECKIN.md) |
| 生图 / 生视频 | `workbuddy_draw_image` / `workbuddy_draw_video`，默认关闭、逐区授权，**会真实扣费** | [功能特性](docs/README/02-功能特性.md) |
| 联网搜索 | 让 DSH 的 `web_search` 走 WorkBuddy 登录态，默认关闭 | [联网搜索](docs/README/03-联网搜索.md) |
| CLI 路线 | `codebuddy_ask` 工具 + `/codebuddy` 指令，让本机 CodeBuddy CLI 直接干活，默认关闭 | [CLI 路线](docs/README/10-CLI路线.md) |
| 命令行诊断 | `status` / `doctor` / `checkin` / `logout`，无需浏览器确认状态 | [命令行](docs/README/11-命令行.md) |

更多能力（模型可用性测试、排队位次、福利领取、网页登录、凭据导入导出、渠道校验兜底等）见[功能特性全文](docs/README/02-功能特性.md)。

**会话账号**：在模型菜单里选择「跟随全局」（默认）、本区首选账号，或在开池时选「自动推荐并保持」。推荐沿用账号池排序，后续不会仅因排名变化迁移；再次点「重新推荐」会让下次请求重新选号。手动首选在恢复可用后优先使用；自动模式记住成功转移后的账号。池成员、积分安全线及共享冷却优先。关池时不启用自动轮换。账号页的「会话账号」可分别设置新会话和子任务默认值；子任务还可继承父会话最近实际使用的本区账号。仅影响模型请求，不修改全局选择或媒体工具。

**账号别名**：账号页可为本机每个账号设置仅保存在本机的显示别名（按区域与稳定账号 id 保存，默认权限 0600）。保存前会去掉首尾空白，只接受 1–32 个可见字符，拒绝控制字符、不可见格式字符和双向文本覆盖字符；重名时自动追加编号。账号列表、账号池、主会话与子任务选项显示完整的上游账号名（不再打码）；设置别名后显示「别名 · 完整账号名」，清除别名即恢复；只有上游名称为空时才用「账号 1 / 账号 2」按账号管理列表顺序兜底（不跟随池排序）。删除账号会清理其别名，登录续期保留别名。别名不会写入上游账号或凭据，不改变选中账号与账号池排序，也不会发送给 WorkBuddy 或模型。

**国内账号池的限流保护**：在账号池里调整后点「保存」。两个开关只在国内版显示，不影响国际版或手动选号。

- **限流时暂停换号**（`regions.cn.pool.cascadeGuard`，默认开启）：对话首次明确返回 `6004` 时，全池暂停使用该模型 5 分钟，不立即换到下一个账号。30 分钟内每多一个不同账号触发，暂停时间依次升至 10、20、40、60 分钟。受限账号的重试时间以服务端给出的重置时间为下限，池子恢复不代表该账号已解限。
- **自动等待冷却结束再重试**（`regions.cn.pool.autoWaitForReset`，默认关闭）：需同时开启账号池和上述保护。每步最多等待一次，最长 5 小时，可随时取消。

**图标样式**：在设置页「通用设置」中选择，默认是 Claude 风格图标，另一个选项是本插件原图标；选择立即应用到侧边栏、页头和面板，保存在当前浏览器（其他浏览器需单独设置）。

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

本项目采用 [MIT](LICENSE) 许可证：

- 上游 `dsh-connect-workbuddy`：MIT · Copyright (c) 2026 LaoDing
- 合并的 `workbuddy-global-checkin` 模块：MIT · Copyright (c) 2026 workbuddy-global-checkin contributors
- 本 fork 的修改与 `dsh-workbuddy-account`：MIT · Copyright (c) 2026 byteat
