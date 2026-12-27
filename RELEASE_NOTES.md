# 自动签到窗口防漂移、签到后即时同步、刷新积分与界面精简 / Auto-checkin window alignment, immediate sync, refresh credits and UI cleanup

## 中文

- **国内版自动签到窗口对齐**：启动、布防与每次 tick 前都先把两区签到设置对齐到共享配置，防止旧状态残留 `checkinHour=0` 让国内版在 0 点左右签到。
- **自动签到后即时同步**：检测到新的签到运行后，立即重读两区积分与签到状态，并通知账户卡片刷新，不再等 60 秒轮询。
- **刷新积分与已限流账户**：顶部「刷新状态」改为「刷新积分」；手动刷新强制重读余额并更新积分与刷新时间，包括限流冷却中的账户。
- **界面精简**：状态卡移到每天自动签到大卡片上方；「每个 tab 是一个独立供应商」与账号池说明精简为单行；区块长描述移入标题悬停提示与 ⓘ 点击弹窗（标题卡片、信息卡片、签到卡片保持原内容）；「本区已计价」文字放大加粗，作者与版本号间距加大。

## English

- **Aligned auto-checkin window**: both regions' settings are aligned to the shared configuration on boot, before arming and before every tick, so a stale `checkinHour=0` in a restored state file can no longer trigger domestic check-in around midnight.
- **Immediate sync after auto check-in**: a new check-in run triggers an immediate re-read of both regions' usage and check-in state and notifies the account card, instead of waiting for the 60-second poll.
- **Refresh credits and rate-limited accounts**: the top "Refresh status" button is now "Refresh credits"; a manual refresh re-reads balances and updates credits and refresh times for every account, including those still in rate-limit cooldown.
- **UI cleanup**: the status card moves above the daily auto-checkin card; the provider tab hint and account-pool description are shortened to one line; long block descriptions move into title hover tooltips and ⓘ click popups (heading, summary and check-in cards keep their content); the "credits counted here" line is larger and bolder, and the author/version spacing is wider.
