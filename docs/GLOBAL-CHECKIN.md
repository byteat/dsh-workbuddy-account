# WorkBuddy Ai签到（国内版 / 国际版统一签到引擎）

由 `workbuddy-global-checkin` 1.3.1 合并入 fork 自 `dingminhua/dsh-connect-workbuddy` 的本项目；国内版与国际版使用同一套签到引擎（`region: cn | global`）、同一套设置页与同一个写入者，不保留第二套插件、定时器或旧 CN 账号池签到链路。

## 功能

| 项 | 说明 |
| --- | --- |
| 覆盖范围 | `$DSH_HOME/workbuddy-vault/{cn,global}/*.json` 中 **仅 `owner=plugin`** 的对应区域 OAuth 账号（CN：`codebuddy.cn` 域；国际版：`workbuddy.ai` / `codebuddy.ai` 域），通过上游 `WorkBuddyCredentialStore` 只读枚举；不切换账号，不刷新或轮换 token |
| 自动时机 | 本地时间 `checkinHour:00` 为中心 ±30 分钟内按本地日期 + 区域盐确定性随机取一次；启动补签，失败每 `retryMinutes` 重试；当天已签即止 |
| 已签即止 | 当天已确认签到只刷新可用积分（`fetchCredits`），不再请求签到状态或领取 |
| 设置页 | 设置 →「WorkBuddy」：页头只保留独占一行的「每天自动签到」开关（开关 + 标签 + 状态 + 说明）；四张信息卡片合并两区数据并附分区明细（今日已签、今日签到积分、可用积分合计、自动签到状态/下次运行）；「立即签到」同时作用于国内版与国际版全部插件 OAuth 账号、已签到跳过（完成态显示「已全部签到」），「刷新状态」一次刷新两区；「通用设置」插在账号切换卡片内、紧贴在「更多设置」之前（签到时间、重试间隔、账号范围、区域开关、CN 网关主机、图标样式等一处修改两区同时生效，宽屏双列显示）；登录入口收在账号池「账号工具」中；下方保留五个子页签（账号 / 模型 / 诊断 / 统计 / SDK）的全部既有功能 |
| 签到设置 | `autoCheckin`、`checkinHour`、`retryMinutes`、`minSpacingMs`、`includeAccountIds`、`excludeAccountIds`；两区共用同一份设置对象 |
| Agent 工具 | `dsh_workbuddy_account`，`action=status|checkin`，可选 `region=cn|global`（默认 `global`）与 `accountId` |
| CLI | `dsh-workbuddy-account checkin [--status] [--account <id>] [--region cn|global] [--json]`；`status` / `doctor` 同时输出凭据与设备诊断 |
| 路由 | `/plugins/dsh-workbuddy-account/global-checkin/{health,state,checkin,refresh,settings}?region=cn|global`，复用插件既有 loopback/trustedHosts 门禁；`settings` 路由把一次补丁规范化后同时写入两区；POST `clear-history?region=cn|global|all` 清空对应区（或两区）落盘的 `history` 数组 |
| 状态 | `$DSH_HOME/dsh-workbuddy-account/cn-checkin.json` 与 `global-checkin.json`；国际版首次运行自动迁移旧 `workbuddy-global-checkin/state.json`（不删旧文件） |
| 定时器 | 复用插件既有 `scheduleAutoCheckin` / `stopAutoCheckin` 单一定时框架，每区一个逻辑槽、各自独立 tick，不另起常驻 `setInterval`；旧 CN 账号池 `autoCheckin` 定时器与 `checkinAllAccounts` 批量链路已移除 |

## 写权限口径

仅 `owner=plugin` 的插件 OAuth 凭据可以执行写操作；`desktop` / `import` 凭据仅保留只读查询，以防桌面端被登出。

插件严格执行这一门禁，不保留桌面/导入凭据的签到例外：

- **国内版与国际版的账号池候选只取 `owner=plugin`**：两区的账号列表、签到、测试、兑换、点亮均只列出插件 OAuth 登录保存的凭据；`desktop` / `import` 凭据不进入候选、不执行任何写操作。
- **设置页「立即签到」与「兑换/点亮/测试账号」共用同一引擎**：「立即签到」作用于当前区域全部 `owner=plugin` 账号；「兑换/点亮/测试账号」默认作用于账号池中已勾选的插件账号（路由支持显式 `scope=all` 覆盖全部）；共享同一状态文件与同一把运行锁，不会重复领取。
- **桌面端 `owner=desktop` 凭据不写入金库、不进列表与导出**：金库中残留的 desktop 条目在扫描合并时清除；`scanAll`/`current()`/`resolve()` 不再把 desktop 凭据当作本插件账号使用，桌面 App 原始 auth 文件保持只读不动。导入导出回环保留 `plugin`/`import` owner，拒绝 `owner=desktop` 记录。

**如何获得插件态账号（两区相同的三步引导）**

1. 在设置页选中「国内版」或「国际版」，点击「网页登录」打开该区域的授权页（复用 `/plugins/dsh-workbuddy-account/oauth?action=start|poll`）。
2. 在浏览器授权页完成登录；需要切换账号时直接在网页上换账号完成授权。
3. 登录态通过 `store.addOAuthAccount` 按 uid/domain 单文件自动保存并去重，新账号自动加入对应区域账号池 `memberAccountIds`（保留旧登录、不覆盖），页面立即刷新账号列表与签到卡片；随后自动签到与「立即签到 / 兑换账号 / 点亮账号 / 测试账号」均可真正执行。

## 核对命令

```bash
pnpm run check
dsh-workbuddy-account doctor
dsh-workbuddy-account checkin --status --json --region cn
dsh-workbuddy-account checkin --status --json --region global
```
