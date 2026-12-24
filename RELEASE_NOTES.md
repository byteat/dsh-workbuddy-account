# 5.44.0 — merge `workbuddy-global-checkin` into `dsh-workbuddy-account`

## 中文

- 基于 `dingminhua/dsh-connect-workbuddy` v5.43.1 fork，合并 `workbuddy-global-checkin` v1.3.1，整体改名为 `dsh-workbuddy-account`（package/bin/cordis.patch.yml/locale/图标/路由/工具/CSS 类名与常量）。
- 保留国际版全账号每日自动签到：±30 分钟随机时刻、启动补签、失败重试、已签即止；设置 →「WorkBuddy」→「WorkBuddy Ai签到」分区、Agent 工具 `dsh_workbuddy_account`、CLI `checkin` / `status` / `doctor`。
- 去重：凭据只读复用 `WorkBuddyCredentialStore`，设备盐复用 `$DSH_HOME/.workbuddy-device.json`，HTTP 请求头与签到/积分读取复用 `WorkBuddyUpstreamClient`，调度复用插件既有 `syncAutoCheckin` 定时框架，状态统一到 `$DSH_HOME/dsh-workbuddy-account/global-checkin.json` 并迁移旧 `workbuddy-global-checkin/state.json`，路由统一 `/plugins/dsh-workbuddy-account/*`。
- 与上游 5.43.1 的唯一写权限差异：仅国际版 `daily-checkin` claim 在 `allowDesktopGlobalCheckin=true`（默认）时允许 `owner=desktop|import` 使用现有 accessToken；不刷新 token、不写 vault、不切换账号。其余写操作（chat probe、TPS、pool test、CN 签到、权益领取、成长兑换/点亮、agentic search）继续严格只允许 `owner=plugin`。
- 依据与边界：本机 macOS 实测 3 个 desktop 国际版账号成功领取 +125 积分且未触发新的桌面端登出；上游 #492 在 Windows 11 + WorkBuddy 5.13.2 观察到 desktop claim 后桌面端登出，故不扩展到 CN 或其它写路径，设置页可关闭该开关。
- 详见 [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md)。

## English

- Fork of `dingminhua/dsh-connect-workbuddy` v5.43.1 with `workbuddy-global-checkin` v1.3.1 merged in, renamed to `dsh-workbuddy-account`.
- International daily check-in for every account: deterministic ±30 min random time, startup catch-up, retry on failure, stop once checked in; Settings → WorkBuddy →「WorkBuddy Ai签到」, agent tool `dsh_workbuddy_account`, CLI `checkin`.
- Deduplicated: read-only `WorkBuddyCredentialStore`, shared `.workbuddy-device.json`, shared `WorkBuddyUpstreamClient` billing headers, shared scheduler, unified state under `$DSH_HOME/dsh-workbuddy-account/` with legacy migration, and routes only under `/plugins/dsh-workbuddy-account/*`.
- Only deliberate deviation from upstream 5.43.1's `owner=plugin` write gate: international `daily-checkin` claim may use an existing desktop/import accessToken when `allowDesktopGlobalCheckin=true` (default), without refreshing tokens, writing the vault or switching accounts. All other writes stay strictly `owner=plugin`.
- Evidence and scope: on macOS this machine, three desktop international accounts claimed +125 credits with no new desktop sign-out; upstream #492 observed a desktop sign-out after claim on Windows 11 + WorkBuddy 5.13.2, so the exception is not extended to CN or any other write path and can be switched off in Settings.
