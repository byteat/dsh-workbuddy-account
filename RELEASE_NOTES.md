# 1.0.1 — 真实界面截图与开关悬停说明 / Real UI screenshots and switch hover explanations

## 中文

本项目 fork 自 [`dingminhua/dsh-connect-workbuddy`](https://github.com/dingminhua/dsh-connect-workbuddy)（v5.43.1），在其基础上合并国际版全账号每日签到（`workbuddy-global-checkin` 1.3.1）、统一两区签到引擎与设置页并整体改名；1.0.0 是 `byteat/dsh-workbuddy-account` 的首个正式发布版本，1.0.1 为该正式版的界面与交互修订。

- **四项市场截图全部重截**：由当前 1.0.1 真实 React 组件与 `WORKBUDDY_CARD_CSS` 渲染生成（`tools/release-shots.tsx` + `tools/release-shots.sh` 可复现），替换 fork 时的旧界面图；示例账号统一使用「账号A / 账号B / 账号C」占位符，无真实账号信息、无旧标题与旧按钮文案。
- **所有开关补齐悬停说明卡片**：「通用设置」中 7 个共享开关与 6 组国内版 / 国际版区域开关、顶部「每天自动签到」开关，悬浮标题或开关立即弹出各自的中英功能说明，移开或失焦消失；`HoverCard` 按面板边界水平夹紧，顶部空间不足时自动改为向下弹出，不越界、不抖动。
- **保持 1.0.1 既有布局与口径**：顶部「立即签到 / 刷新状态 / 兑换账号 / 点亮账号 / 测试账号 / 重新检测账号」六个等宽按钮与完成态「已全部签到」防溢出；「立即签到」覆盖当前区域全部插件 OAuth 账号，兑换 / 点亮 / 测试作用于账号池中已勾选的插件账号；「通用设置」合并共用设置、区域设置按各自标记读写；全量账户与设置导入导出、两区统一签到引擎与插件 OAuth 写权限口径均不变。

详见 [README.md](README.md) 与 [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md)。

## English

This project is a fork of [`dingminhua/dsh-connect-workbuddy`](https://github.com/dingminhua/dsh-connect-workbuddy) (v5.43.1), extended with the international all-accounts daily check-in (`workbuddy-global-checkin` 1.3.1), a unified check-in engine and settings surface for both regions, and renamed to `dsh-workbuddy-account`. Version 1.0.0 was its first stable release; 1.0.1 refines its screenshots and switch interactions.

- **All four marketplace screenshots regenerated**: rendered from the real 1.0.1 React components and `WORKBUDDY_CARD_CSS` (reproducible via `tools/release-shots.tsx` and `tools/release-shots.sh`), replacing the upstream-era images. Example accounts use placeholders only (账号A / 账号B / 账号C); no real account data, old title or old button wording remains.
- **Hover explanations on every switch**: the 7 shared switches and 6 CN / international region switch groups in General settings, plus the top daily auto check-in switch, now show their own bilingual functional description on hover or focus and hide immediately on leave or blur. `HoverCard` clamps horizontally to the panel and flips below the trigger when there is no room above, so it never clips or jitters.
- **Existing 1.0.1 layout and semantics unchanged**: six equal-width top buttons ("Check in now", "Refresh status", "Redeem accounts", "Activate accounts", "Test accounts", "Detect accounts") with a non-overflowing "已全部签到" done state; check-in covers all plugin OAuth accounts in the current region while redeem/activate/test act on checked pool members; General settings merges shared keys and writes region keys to their own slots; full account and settings import/export, the unified check-in engine and the owner=plugin write gate are unchanged.

See [README.en.md](README.en.md) and [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md).
