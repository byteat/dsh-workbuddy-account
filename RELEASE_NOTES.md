# 5.45.0 — 统一设置入口与签到风格界面 / Unified settings entry and check-in style UI

## 中文

- 设置页两个入口（「WorkBuddy」与「WorkBuddy Ai签到」）合并为一个，只保留 `WORKBUDDY_SETTINGS_SECTION_ID` 一处导航与图标注册；`settings-jump.ts` 指向该单一入口。
- 新增 `src/client/UnifiedSettingsPanel.tsx`：仿照国际版签到风格，顶部两个分段按钮（「WorkBuddy Ai签到」/「模型与账号」），两块内容同页挂载、切换不卸载；`styles.ts` 追加圆角卡片、分段按钮与作用域限定的签到风格 token。
- 功能全部保留：国际版全账号每日自动签到（±30 分钟随机时刻、启动补签、失败重试、已签即止、设置面板、签到记录、`allowDesktopGlobalCheckin` 开关）与原 WorkBuddy 卡片（国内/国际版 tab、模型目录与倍率、图片与思考开关、账号池、积分明细、诊断与设备模式、OAuth 登录）。
- 同步中英文案（`unified.*`）、空态提示、README 与 `docs/GLOBAL-CHECKIN.md`；新增 `tests/unified-settings.spec.tsx` 6 项测试，确认只注册 1 个 section 且两套功能同时在 DOM。
- 基线为 v5.44.0（合并 `workbuddy-global-checkin` 1.3.1 到 `dsh-connect-workbuddy` 5.43.1 fork 并改名）；写权限口径不变：仅国际版 `daily-checkin` claim 在 `allowDesktopGlobalCheckin=true`（默认）时允许 `desktop/import` 使用现有 accessToken，不刷新 token、不写 vault、不切换账号，其余写操作仍严格只允许 `owner=plugin`。详见 [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md)。

## English

- The two Settings entries ("WorkBuddy" and "WorkBuddy Ai签到") are merged into one: only `WORKBUDDY_SETTINGS_SECTION_ID` registers a nav row and icon; `settings-jump.ts` already targets that single section.
- New `src/client/UnifiedSettingsPanel.tsx` follows the international check-in style: a two-segment header ("WorkBuddy Ai签到" / "模型与账号"), both feature blocks mounted together and toggled with `hidden`; `styles.ts` adds rounded cards, segmented buttons and scoped check-in style tokens.
- All functionality is preserved: international daily check-in for every account (deterministic ±30 min random time, startup catch-up, retry on failure, stop once checked in, settings panel, history, `allowDesktopGlobalCheckin` switch) and the original WorkBuddy card (CN/international tabs, model catalog and multipliers, image and off-thinking switches, account pool, credit details, diagnostics and device mode, OAuth sign-in).
- Updated zh/en copy (`unified.*`), empty-state hints, README and `docs/GLOBAL-CHECKIN.md`; added `tests/unified-settings.spec.tsx` (6 tests) verifying one section registration and both feature sets in the DOM.
- Built on v5.44.0 (the fork of `dsh-connect-workbuddy` 5.43.1 with `workbuddy-global-checkin` 1.3.1 merged and renamed). The write-gate contract is unchanged: only international `daily-checkin` claim may use an existing desktop/import accessToken when `allowDesktopGlobalCheckin=true` (default), without refreshing tokens, writing the vault or switching accounts; all other writes stay strictly `owner=plugin`. See [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md).
