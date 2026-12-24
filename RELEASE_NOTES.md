# 5.48.1 — 两区统一插件态签到与设置合并 / Unified plugin-only check-in and merged settings

## 中文

- **国内版与国际版都只使用插件 OAuth 登录态**：两区的账号列表、账号池、签到、兑换、点亮、测试只处理 `owner=plugin` 的 OAuth 账号；桌面端/导入凭据保持只读，聊天 shim 与 CN 统计的既有读取不变。两区都始终显示 1→2→3 OAuth 登录引导与内嵌登录入口，网页授权页切换账号会新增条目并按 uid/domain 去重、保留旧登录，同时自动加入对应区域账号池。
- **两端签到逻辑统一为同一套引擎**：`global-checkin` 引擎泛化为 `region: cn | global`，两区各自枚举插件账号、各自状态文件（`cn-checkin.json` / `global-checkin.json`）、各自的随机时刻、补签、重试与「已签即止」，各自独立调度 tick；Agent 工具与 CLI `checkin` 新增 `region` 参数（默认 `global`）。旧 CN 账号池的 `autoCheckin` 定时器与 `checkinAllAccounts` 批量链路已移除，账号池「签到勾选的账号」与设置页按钮都驱动同一引擎、只签到所选成员；「已签到后按钮置灰」改读引擎状态，两区一致。
- **设置与信息合并**：页头只保留「每天自动签到」开关行（开关 + 标签 + 状态 + 说明，独占一行）；四张信息卡片合并两区数据并附分区明细（今日已签、今日签到积分、可用积分合计、自动签到状态/下次运行）；「刷新状态」一次刷新两区；完全相同的签到时间、重试间隔、账号范围等设置合并为页面靠下的独立「通用设置」区块，一次修改两区同时生效（启动时把国际版既有设置作为统一初始值）；整体间距更紧凑。
- **区域与子页签选中态修复**：当前区域卡片使用蓝色描边 + 淡蓝底 + 加粗蓝字，未选中区域弱化；六个子页签选中态去掉继承的负边距与底部黑边，改为干净的蓝色圆角胶囊。
- **附带修复**：启动时的模型目录读取若在手动「刷新」之后才落地，不再用旧价格覆盖新价格（issue #214 竞态）。
- 只读保护与写权限口径与上游 5.43.1（#491 / #492 / PR #493）一致。详见 [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md)。

## English

- **Both regions now use plugin OAuth sessions only**: account lists, pools, check-in, redeem, activate and test in both regions handle only `owner=plugin` OAuth accounts; desktop/import credentials stay read-only, and the existing chat shim and CN statistics reads are unchanged. Both regions always show the 1→2→3 OAuth guide and embedded sign-in entry; switching accounts on the browser authorization page adds a new entry, deduplicates by uid/domain, keeps older logins, and adds the account to that region's pool automatically.
- **One check-in engine for both regions**: the `global-checkin` engine is generalized to `region: cn | global`, with per-region plugin account enumeration, state files (`cn-checkin.json` / `global-checkin.json`), deterministic daily target, catch-up, retries and "already checked in → stop", each on its own scheduler tick. The Agent tool and CLI `checkin` accept `region` (default `global`). The legacy CN pool `autoCheckin` timer and `checkinAllAccounts` batch path are removed; the pool's "check in selected" button and the Settings buttons drive the same engine, scoped to the selected members. The "disable once everyone is checked in" state now reads the engine and works in both regions.
- **Merged settings and summary**: the header keeps only the "Daily auto check-in" switch row (switch + label + state + hint on its own line); four summary cards combine both regions with per-region breakdown (checked in today, credits earned today, total available credits, auto check-in status/next run); "Refresh status" refreshes both regions in one click; identical settings (target hour, retry interval, account scope) are merged into one lower "General settings" block where one change applies to both (the existing international settings are the canonical starting point on boot); spacing is more compact.
- **Region and sub-tab active states fixed**: the active region card gets a blue border, tinted background and bold blue text while the inactive one dims; the six sub-tabs drop the inherited negative margin and black bottom edge for a clean blue rounded pill.
- **Also fixed**: a startup model-catalog read that lands after a manual price refresh no longer overwrites the newer prices with its stale snapshot (issue #214 race).
- Read-only protections and write gates match upstream 5.43.1 (#491 / #492 / PR #493). See [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md).
