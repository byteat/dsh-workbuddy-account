# 5.48.3 — 导入导出覆盖两区全部账户与所有设置项 / Full account and settings import-export

## 中文

- 导入导出覆盖国内版与国际版**全部账户**与**所有设置项**：
  - 导出按「国内版 / 国际版」分组展示全部凭据，默认全选；每条记录带 `region` / `owner`，导入按区域写回对应 vault，同 id 单文件去重、保留旧登录、不改当前账号选择；
  - 新增 `settings` 段与 `src/transfer-settings.ts` 白名单：20 项 Host 顶层共享键、`regions.cn/global` 与 `accounts.cn/global`、两区签到引擎状态（脱敏去 `name`/`uid`/`lastError`）、设备盐；导入按共享/区域 key 分别写回、未知键忽略、写失败逐项报告；
  - 兼容旧格式（裸数组与 `{accounts:[...]}`，无 `settings` 段时导入不动设置）；导入预览只回脱敏字段与设置分类，导出文件仅在浏览器本地生成。
- 同步包含 v5.48.2 的排版与设置合并：「立即全部签到」「刷新状态」并入「每天自动签到」卡片，「通用设置」置于「更多设置」上方（同 key 合并、异 key 分区标记），「本池包含的账号」上移，移除「国际版账号 N 个」卡片，签到记录合并显示两区并标注来源。
- 两区仍只插件 OAuth 登录（`owner=plugin`），签到引擎与写权限口径不变。详见 [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md)。

## English

- Import/export now covers **all accounts and all settings** in both regions:
  - Export lists every credential grouped by CN / international, all selected by default; each record carries `region` / `owner`. Import writes back to the matching region's vault by id, deduplicates without dropping existing logins, and never changes the current account selection;
  - A new `settings` section with a whitelist in `src/transfer-settings.ts`: 20 top-level shared Host keys, `regions.cn/global` and `accounts.cn/global`, both check-in engine states (sanitized: no `name`/`uid`/`lastError`), and the device salt. Import writes shared keys once and region keys to their own slots, ignores unknown keys and reports write failures individually;
  - Legacy transfer files (bare array or `{accounts:[...]}` with no `settings`) stay compatible; import preview returns only sanitized fields and setting categories, and the export file is generated locally in the browser.
- Also includes v5.48.2's layout polish and merged settings: "Check in all now" and "Refresh status" live in the daily auto check-in card, unified "General settings" sits above "More settings" (shared keys merged, region keys labelled per region), the pool-members block moved above the account-pool header, the standalone international-accounts card was removed, and check-in history merges both regions with source labels.
- Both regions remain plugin-OAuth-only (`owner=plugin`) with the unified check-in engine and write-gate contract unchanged. See [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md).
