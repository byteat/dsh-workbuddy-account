# 单区设置卡片、选中态只留边框与上游修复并入 / Single-region settings card, border-only selected states and upstream fixes

## 中文

- **新增「单区设置」卡片**：位于「分区设置」下方，集中放置仅国内版才有的选项，每行两项，每项含名称（悬停说明与 ⓘ 点击弹窗）、「国内版」标记与控件；宽项（CN 网关主机、媒体模型列表）跨两列，窄栏回落单列。纳入「允许模型生视频」「自动猫猫旅行」（Host 支持时）、「限流时暂停换号」「自动等待冷却结束再重试」「生图模型」「视频模型」「CN 网关主机」「媒体模型列表」；两区共有的选项仍在「分区设置」，不重复渲染，独立 WorkBuddy 页行为不变。
- **选中态只留边框着色**：账户区域 tab 选中与非选中态均无底色，悬停也不叠加底色，唯一差异是品牌色边框；「图标样式」两选项选中只给整个按钮加品牌色边框，图标容器与图标外观两态一致，不用底色、勾选标记或透明度弱化，`aria-checked` 与键盘切换保留。
- **并入上游适合当前 fork 的修复**：Windows 版本化安装目录补齐 `WorkBuddyAI-app.exe` 与 SDK 发现探针缝；仅 reasoning 的 `stop` 响应按空响应交给宿主重试（#574）；同名模型显式启用的多个变体全部保留，避免误撤销付费回退（#564）。未并入会话路由、签到窗口、路由准入披露等触碰本 fork 历史踩坑的上游改动。
- **加固签到窗口防漂移**：共享设置对齐失败时跳过本轮 tick 并短间隔重试，避免带着旧 `checkinHour=0` 触发国内版签到；历史踩坑与上游并入禁区写入 `docs/UPSTREAM_MERGE_GUARD.md`。

## English

- **New "Single-region settings" card**: placed below "Regional settings", gathering options that exist for one region only (currently 国内版), two per row. Each item has a title (hover explanation and ⓘ click popup), a 国内版 tag and its control; wide items (CN gateway host, media model roster) span both columns and narrow containers fall back to one. Includes "Allow video generation", "Advance cat travel automatically" (when supported by the Host), "Pause failover on a rate limit", "Wait for cooldown and retry", image/video model pickers, CN gateway host and the media model roster. Two-region options stay in "Regional settings" with no duplication, and the standalone WorkBuddy page keeps its existing layout.
- **Border-only selected states**: both selected and unselected account region tabs have no fill and no nested hover fill — only the brand-colored border differs. The "Icon style" selected state adds only a brand-colored border to the whole button; icon container and icon appearance stay identical, with no fill, check mark or opacity dimming; `aria-checked` and arrow-key switching remain.
- **Selected upstream fixes merged**: Windows versioned install discovery now includes `WorkBuddyAI-app.exe` and injectable filesystem probes; reasoning-only `stop` responses are reported as empty for host retry (#574); explicitly enabled same-name model variants are all kept so a paid fallback is not withdrawn (#564). Upstream changes touching this fork's known regressions (session routing, check-in window, route-admission disclosure) were deliberately left out.
- **Hardened check-in window alignment**: a tick is skipped and re-armed shortly when shared settings alignment fails, so a stale `checkinHour=0` can no longer trigger a domestic check-in. Historical regressions and upstream merge exclusions are recorded in `docs/UPSTREAM_MERGE_GUARD.md`.
