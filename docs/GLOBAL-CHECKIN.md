# WorkBuddy Ai签到（国际版全账号每日自动签到）

由 `workbuddy-global-checkin` 1.3.1 合并入本插件，路由、状态、设置与工具统一在 `dsh-workbuddy-account` 下，不再保留第二套插件与定时器。

## 功能

| 项 | 说明 |
| --- | --- |
| 覆盖范围 | `$DSH_HOME/workbuddy-vault/global/*.json` 中 **仅 `owner=plugin`** 的国际版 OAuth 账号（`workbuddy.ai` / `codebuddy.ai`），通过上游 `WorkBuddyCredentialStore` 只读枚举；不切换账号，不刷新或轮换 token |
| 自动时机 | 本地时间 `checkinHour:00` 为中心 ±30 分钟内按本地日期 + 设备盐确定性随机取一次；启动补签，失败每 `retryMinutes` 重试；当天已签即止 |
| 已签即止 | 当天已确认签到只刷新可用积分（`fetchCredits`），不再请求签到状态或领取 |
| 设置页 | 设置 →「WorkBuddy」→「国际版」区域：页头「每天自动签到」开关（与国内版同形态）、信息卡片网格（今日已签 x/y、今日签到积分、可用积分合计、下次自动签到）、立即全部签到、刷新状态、签到设置、账号卡片（状态/可用积分/连续天数/本月累计天数/登录态有效日期/失败原因）与行内签到、签到记录；同页保留原 WorkBuddy 全部功能 |
| 签到设置 | `autoCheckin`、`checkinHour`、`retryMinutes`、`minSpacingMs`、`includeAccountIds`、`excludeAccountIds` |
| Agent 工具 | `dsh_workbuddy_account`，`action=status|checkin`，可选 `accountId` |
| CLI | `dsh-workbuddy-account checkin [--status] [--account <id>] [--json]`；`status` / `doctor` 同时输出凭据与设备诊断 |
| 路由 | `/plugins/dsh-workbuddy-account/global-checkin/{health,state,checkin,refresh,settings}`，复用插件既有 loopback/trustedHosts 门禁 |
| 状态 | `$DSH_HOME/dsh-workbuddy-account/global-checkin.json`；首次运行自动迁移旧 `workbuddy-global-checkin/state.json`（不删旧文件） |
| 定时器 | 复用插件既有 `syncAutoCheckin` / `scheduleAutoCheckin` / `stopAutoCheckin` 单一定时框架，以 `'global'` 逻辑槽挂载，不另起常驻 `setInterval` |

## 与上游 5.43.1 的写权限口径（一致）

上游 `dingminhua/dsh-connect-workbuddy` v5.43.1（#491 / #492 / PR #493）将所有写操作限制为 `owner=plugin`，`desktop` / `import` 凭据仅保留只读查询，以防桌面端被登出。

本 fork 完全对齐这一门禁，不再保留桌面/导入凭据的签到例外：

- **国际版签到与账号池候选只取 `owner=plugin`**：`accountsNow()` 与国际版账号池（签到、测试、兑换、点亮）均只列出插件 OAuth 登录保存的凭据；`desktop` / `import` 凭据不进入候选、不执行任何写操作。
- **CN 侧与聊天 shim 的桌面凭据读取保持不变**：统计、模型目录与请求路由仍按既有口径工作。

**如何获得插件态国际版账号（设置页三步引导）**

1. 切到「国际版」区域，点击「登录国际版账号」打开授权页（复用 `/plugins/dsh-workbuddy-account/oauth?action=start|poll`）。
2. 在浏览器授权页完成登录；需要切换账号时直接在网页上换账号完成授权。
3. 登录态通过 `store.addOAuthAccount` 按 uid/domain 单文件自动保存并去重，新账号自动加入该区域账号池 `memberAccountIds`（保留旧登录、不覆盖），页面立即刷新账号列表与签到卡片；随后自动签到与「立即全部签到 / 兑换 / 点亮 / 测试勾选的账号」均可真正执行。

## 核对命令

```bash
pnpm run check
dsh-workbuddy-account doctor
dsh-workbuddy-account checkin --status --json
dsh-workbuddy-account checkin --json
```
