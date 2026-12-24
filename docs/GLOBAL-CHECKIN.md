# WorkBuddy Ai签到（国际版全账号每日自动签到）

由 `workbuddy-global-checkin` 1.3.1 合并入本插件，路由、状态、设置与工具统一在 `dsh-workbuddy-account` 下，不再保留第二套插件与定时器。

## 功能

| 项 | 说明 |
| --- | --- |
| 覆盖范围 | `$DSH_HOME/workbuddy-vault/global/*.json` 中全部国际版账号（`workbuddy.ai` / `codebuddy.ai`），通过上游 `WorkBuddyCredentialStore` 只读枚举；不切换账号，不刷新或轮换 token |
| 自动时机 | 本地时间 `checkinHour:00` 为中心 ±30 分钟内按本地日期 + 设备盐确定性随机取一次；启动补签，失败每 `retryMinutes` 重试；当天已签即止 |
| 已签即止 | 当天已确认签到只刷新可用积分（`fetchCredits`），不再请求签到状态或领取 |
| 设置页 | 设置 →「WorkBuddy」→「国际版」区域：页头「每天自动签到」开关（与国内版同形态）、信息卡片网格（今日已签 x/y、今日签到积分、可用积分合计、下次自动签到）、立即全部签到、刷新状态、签到设置、账号卡片（状态/可用积分/连续天数/本月累计天数/登录态有效日期/失败原因）与行内签到、签到记录；同页保留原 WorkBuddy 全部功能 |
| 签到设置 | `autoCheckin`、`checkinHour`、`retryMinutes`、`minSpacingMs`、`includeAccountIds`、`excludeAccountIds`、`allowDesktopGlobalCheckin` |
| Agent 工具 | `dsh_workbuddy_account`，`action=status|checkin`，可选 `accountId` |
| CLI | `dsh-workbuddy-account checkin [--status] [--account <id>] [--json]`；`status` / `doctor` 同时输出凭据与设备诊断 |
| 路由 | `/plugins/dsh-workbuddy-account/global-checkin/{health,state,checkin,refresh,settings}`，复用插件既有 loopback/trustedHosts 门禁 |
| 状态 | `$DSH_HOME/dsh-workbuddy-account/global-checkin.json`；首次运行自动迁移旧 `workbuddy-global-checkin/state.json`（不删旧文件） |
| 定时器 | 复用插件既有 `syncAutoCheckin` / `scheduleAutoCheckin` / `stopAutoCheckin` 单一定时框架，以 `'global'` 逻辑槽挂载，不另起常驻 `setInterval` |

## 与上游 5.43.1 的写权限差异（重要）

上游 `dingminhua/dsh-connect-workbuddy` v5.43.1（#491 / #492 / PR #493）将所有写操作限制为 `owner=plugin`，`desktop` / `import` 凭据仅保留只读查询，以防桌面端被登出。

本 fork 保留了除一处以外的全部只读保护：

- **仍严格只允许 `owner=plugin`**：单模型 chat probe、TPS、账号池 test、CN 签到、权益领取、成长兑换/点亮、agentic search。
- **唯一例外**：国际版每日签到 `POST /v2/billing/meter/daily-checkin` 在 `allowDesktopGlobalCheckin=true`（默认）时允许 `desktop` / `import` 凭据使用其**现有 accessToken** 领取；绝不刷新/轮换 token、绝不改写登录态、绝不切换当前账号；状态与积分查询复用 `WorkBuddyUpstreamClient` 既有 billing 请求头口径。

**依据与范围限定**

- 本机 macOS + 当前 WorkBuddy 实测：`workbuddy-global-checkin` 1.3.1 用 3 个 `owner=desktop` 国际版账号成功领取 +125 积分（旧 `state.json` 记录 `claimed: 3`，桌面端未新增登出事件）；合并后经 `WorkBuddyUpstreamClient` 实测 `fetchCheckinStatus` 正常返回签到状态与可用积分，`claimDailyCheckin` 在当日已签时返回幂等拒绝「今天已签到，请明天再来」，accessToken 未变化。
- 上游 #492 在 **Windows 11 + WorkBuddy 5.13.2** 观察到 desktop 凭据 claim 签到后桌面端登出。该差异仅在本机 macOS 条件下验证，**不把此例外扩展到 CN 签到或任何其它写路径**。
- Windows 用户或担心该风险时，把设置页「桌面/导入凭据签到」关掉（或设 `allowDesktopGlobalCheckin=false`），并在 WorkBuddy 桌面端手动签到；此时这些账号仍可只读查询状态与积分。

## 核对命令

```bash
pnpm run check
dsh-workbuddy-account doctor
dsh-workbuddy-account checkin --status --json
dsh-workbuddy-account checkin --json
```
