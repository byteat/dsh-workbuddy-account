# 1.0.2 — 跨区签到与批量、紧凑图标按钮行、浅色截图 / Cross-region check-in & batch actions, compact icon buttons, light-mode screenshots

## 中文

本项目 fork 自 [`dingminhua/dsh-connect-workbuddy`](https://github.com/dingminhua/dsh-connect-workbuddy)（v5.43.1），合并 `workbuddy-global-checkin` 1.3.1 并统一两区签到引擎与设置页而成。1.0.2 是在 1.0.0 / 1.0.1 基础上的功能与体验修正。

- **手动与自动签到同时覆盖两区全部插件账号**：无论手动点击「立即签到」还是自动签到触发，都同时处理国内版与国际版全部 `owner=plugin` 的 OAuth 账号；签到时已签到的账号自动跳过、不重复领取。
- **兑换/点亮/测试覆盖所有区域**：「兑换账号」「点亮账号」「测试账号」改为作用于国内版与国际版全部插件 OAuth 账号（`scope=all` 汇总两区），不再限于当前区域；桌面/导入只读凭据仍不参与写操作。
- **六按钮紧凑单行与同风格图标**：六个按钮缩小到与文本高度匹配的尺寸，配统一的 14px 线性图标，单行 6 列均匀排列，完成态「已全部签到」不溢出；修复模型等子页签栏裁切、通用设置中区域开关重复显示的问题。
- **模型下拉立即列出已开启模型**：「当前使用的模型（全池统一）」下拉框直接读取对应地区已开启的模型列表，无需等待上游目录刷新。
- **导出计数去重**：修复「导出所有账号与设置（N）」合并两区列表时同一账号被重复计数的问题，按账号 id 去重后显示真实数量；全量导入导出逻辑不变。
- **文案与市场截图**：「每日目标时间」改为「自动签到时间」，下方账号描述同步最新逻辑；README 与插件市场的四张界面截图全部重新渲染为**浅色模式**的真实界面。

详见 [README.md](README.md) 与 [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md)。

## English

This project is a fork of [`dingminhua/dsh-connect-workbuddy`](https://github.com/dingminhua/dsh-connect-workbuddy) (v5.43.1), extended with `workbuddy-global-checkin` 1.3.1 and a unified check-in engine and settings surface for both regions. 1.0.2 is a feature and polish update on top of 1.0.0 / 1.0.1.

- **Manual and automatic check-in cover both regions**: both clicking "Check in now" and automatic runs handle all plugin OAuth (`owner=plugin`) accounts in CN and international regions at once, skipping accounts already checked in.
- **Redeem/activate/test cover all regions**: "Redeem accounts", "Activate accounts" and "Test accounts" now act on all plugin OAuth accounts across CN and international regions (`scope=all` aggregates both), not just the selected region; desktop/import read-only credentials still never write.
- **Compact six-button row with matching icons**: all six buttons shrink to match text height with a consistent 14px linear icon set in one 6-column row; completion text "已全部签到" / "All checked in" never overflows. Fixed sub-tab bar clipping and duplicate region switches in General settings.
- **Model dropdown lists enabled models immediately**: the unified target-model dropdown reads each region's enabled models straight from settings without waiting for an upstream catalog refresh.
- **Export count deduplicated**: fixed the "(N)" count in "Export all accounts & settings" double-counting the same account across regions — it now deduplicates by account id. Full import/export behaviour is unchanged.
- **Copy and light-mode screenshots**: "Daily target time" is renamed to "Automatic check-in time", and descriptions match the new logic. All four marketplace screenshots are re-rendered in **light mode** from the real 1.0.2 UI.

See [README.md](README.md) and [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md).
