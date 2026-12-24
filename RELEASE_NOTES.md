# 5.48.2 — 设置页排版优化与两区通用设置合并 / Settings layout polish and unified general settings

## 中文

- 「立即全部签到」「刷新状态」两个按钮移入「每天自动签到」同一卡片，取消独立按钮行。
- 新增「通用设置」统一入口（`GeneralSettings.tsx`），放在「更多设置」上方：存取标识通用的设置（签到时间、重试间隔、CLI 桥接、Web 搜索、侧边栏、刷新频率、上游开关）一处读写、两区共生效；按区域存储的设置（`regions.cn.pool.*` / `regions.global.pool.*`、供应商启用、图片工具、新模型提示、测试目标模型、探针体积、积分安全线）在同一入口分别标注「国内版 / 国际版」读写各自 key，不串写。子页中重复的开关与设置行同步隐藏。
- 「本池包含的账号」整块移到「账号池」标题卡上方；删除「国际版账号 N 个」独立卡片；签到记录合并显示国内版与国际版，按时间倒序并标注来源。
- 两区仍只插件 OAuth 登录（`owner=plugin`），签到引擎与写权限口径不变；模型子页「逐模型图片输入」依赖各区实时模型清单，按区域独有信息处理。详见 [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md)。

## English

- "Check in all now" and "Refresh status" now sit inside the same card as the daily auto check-in switch; the separate button row is gone.
- New unified "General settings" entry (`GeneralSettings.tsx`) placed above "More settings": settings with a shared storage key (check-in hour, retry interval, CLI bridge, web search, sidebar, refresh cadence, upstream switches) are read and written once for both regions; region-keyed settings (`regions.cn.pool.*` / `regions.global.pool.*`, provider enablement, image tools, new-model hints, test target model, probe size, credit floor) are exposed in the same entry with explicit "国内版 / 国际版" labels and written to their own keys. Duplicate switches and rows in the sub-pages are hidden.
- The "pool members" block now sits above the "Account pool" header card; the standalone "International accounts (N)" card is removed; check-in history merges both regions in reverse chronological order with a region label per entry.
- Both regions remain plugin-OAuth-only (`owner=plugin`) with the unified check-in engine and write-gate contract unchanged. Per-model image input in the Models sub-page depends on each region's live catalog and stays region-specific. See [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md).
