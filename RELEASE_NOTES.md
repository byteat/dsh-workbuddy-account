# 1.0.0 — dsh-workbuddy-account 首个正式版 / First stable release

## 中文

本项目 fork 自 [`dingminhua/dsh-connect-workbuddy`](https://github.com/dingminhua/dsh-connect-workbuddy)（v5.43.1），在其基础上合并国际版全账号每日签到（`workbuddy-global-checkin` 1.3.1）、统一两区签到引擎与设置页并整体改名而成；1.0.0 是 `byteat/dsh-workbuddy-account` 的首个正式发布版本。

`dsh-workbuddy-account` 是把本机登录的 WorkBuddy 模型（国内版与国际版）接入 DeepSeek Harness 的正式版插件，首个公开版本即包含完整的账号管理、统一签到引擎、统一设置界面与全量导入导出。

- **单一设置入口与统一界面**：国内版 / 国际版两个供应商在同一页签切换，四张信息卡片汇总两区今日已签、今日签到积分、可用积分合计与自动签到状态；「每天自动签到」开关独占一行，「立即签到」「刷新状态」「兑换账号」「点亮账号」「测试账号」「重新检测账号」六个等宽按钮均匀排列、悬停弹出说明卡片；「立即签到」覆盖当前区域全部插件账号，兑换/点亮/测试作用于账号池中已勾选的插件账号；「通用设置」合并两区相同设置，区域独有设置按「国内版 / 国际版」分别读写，「本池包含的账号」位于账号池卡片上方，签到记录同时显示两区并标注来源。
- **两区统一签到引擎**：以插件 OAuth 账号为唯一写入来源，按本地时间 `09:00` 前后 30 分钟确定性随机时刻执行、启动补签、失败重试、已签即止；两区各自状态文件，Agent 工具 `dsh_workbuddy_account` 与 CLI `checkin` / `status` / `doctor` 支持 `region` 参数。
- **插件态账号与 OAuth 引导**：国内版与国际版都只获取 `owner=plugin` 的 OAuth 登录；桌面端/导入凭据只读，避免桌面端被登出。两区始终显示三步引导「扫码登录 → 在浏览器授权页登录或切换账号 → 登录态自动保存、按 uid/domain 去重加入对应区域账号池，旧登录不丢失」。
- **全量导入导出**：一次导出两区全部账户与所有设置项（20 项 Host 顶层共享键、两区 `regions.*` 与 `accounts.*`、两区签到状态与历史、设备盐），导入按区域写回、按 id 去重、保留旧登录，兼容旧格式；导出文件仅在浏览器本地生成，预览只回脱敏信息。
- **模型与积分能力**：每次刷新按上游目录读取模型积分倍率，逐模型图片输入开关，账号池自动换号、积分安全线、诊断与统计、凭证有效期与设备头模式。

详见 [README.md](README.md) 与 [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md)。

## English

This project is a fork of [`dingminhua/dsh-connect-workbuddy`](https://github.com/dingminhua/dsh-connect-workbuddy) (v5.43.1), extended with the international all-accounts daily check-in (`workbuddy-global-checkin` 1.3.1), a unified check-in engine and settings surface for both regions, and renamed to `dsh-workbuddy-account`. Version 1.0.0 is its first stable release.

`dsh-workbuddy-account` is the first stable release connecting locally signed-in WorkBuddy models (CN and international) to DeepSeek Harness. The initial public version ships the complete account management, unified check-in engine, unified settings surface and full import/export.

- **Single Settings entry and unified UI**: CN / international region tabs in one surface; four summary cards combine both regions' checked-in count, today's credits, available credits and auto-check-in status; the daily auto check-in switch sits on its own row, followed by six equal-width buttons ("Check in now", "Refresh status", "Redeem accounts", "Activate accounts", "Test accounts", "Detect accounts") evenly arranged with hover explanation cards; "Check in now" covers all plugin accounts in the current region while redeem/activate/test act on checked pool members; "General settings" merges shared settings while region-specific keys are labelled CN / international and written to their own slots; pool members sit above the account-pool header and check-in history shows both regions with source labels.
- **One check-in engine for both regions**: plugin OAuth accounts only, deterministic random time within ±30 min of 09:00 local, startup catch-up, failure retries and "already checked in → stop"; separate per-region state files, and `region` support in the `dsh_workbuddy_account` agent tool and `checkin` / `status` / `doctor` CLI.
- **Plugin-OAuth-only writes and guided sign-in**: both regions enumerate only `owner=plugin` OAuth accounts; desktop/import credentials stay read-only so the desktop app is never signed out. Both regions always show a 3-step guide: scan to sign in → authorize or switch accounts in the browser → the session is saved and deduplicated by uid/domain into the matching region's pool while older logins stay.
- **Full import / export**: export all accounts and all settings (20 top-level shared keys, both regions' `regions.*` and `accounts.*`, check-in state/history and the device salt) in one file; import writes back by region, deduplicates by id, preserves older logins and stays compatible with legacy files. Export files are generated locally in the browser and preview returns only sanitized fields.
- **Models and credits**: reads each model's credit multiplier from the upstream catalog on every refresh, per-model image input toggles, automatic account failover, credit floor, diagnostics, statistics, credential validity and device-identity mode.

See [README.md](README.md) and [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md).
