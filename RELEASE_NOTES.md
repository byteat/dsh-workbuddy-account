# 1.0.3 — macOS 一等目标、默认 Claude 图标、许可证更新 / macOS first-class, default Claude icon and license update

## 中文

本项目 fork 自 [`dingminhua/dsh-connect-workbuddy`](https://github.com/dingminhua/dsh-connect-workbuddy)（v5.43.1），合并 `workbuddy-global-checkin`（v1.3.1）并统一两区签到引擎与设置页，定名为 `dsh-workbuddy-account`。1.0.3 更新平台定位、默认图标外观与许可证归属。

- **macOS 一等目标平台**：项目平台定位调整为「macOS 是一等目标平台」，插件在本机 macOS 上真机运行与实测验证；Windows 与 Linux 保留完整支持并由 CI 运行完整测试套件。
- **默认 Claude 风格图标**：新用户的默认图标改为 Claude 风格星芒（跟随主题文字色），原插件位图图标作为可选原图标保留；选择仅保存在当前浏览器。
- **许可证更新**：`LICENSE` 明确并列保留三方 MIT 版权声明（上游 `dsh-connect-workbuddy` 的 LaoDing、合并模块 `workbuddy-global-checkin` 的贡献者、`byteat/dsh-workbuddy-account` 的 fork 修改版权），`package.json` 的 `author` / `copyright` 同步为 `byteat`。
- **当前完整能力**：国内版与国际版插件 OAuth 账号共用统一签到引擎，手动「立即签到」与自动签到覆盖两区全部插件账号并跳过已签账号；「兑换账号 / 点亮账号 / 测试账号」作用于两区全部插件 OAuth 账号；统一签到风格设置页、等宽图标按钮行与悬停说明卡片、通用设置合并、全量账户与设置导入导出（含去重计数）、浅色模式界面截图。

详见 [README.md](README.md)、[docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md) 与 [LICENSE](LICENSE)。

## English

This project is a fork of [`dingminhua/dsh-connect-workbuddy`](https://github.com/dingminhua/dsh-connect-workbuddy) (v5.43.1) with `workbuddy-global-checkin` (v1.3.1) merged, a unified check-in engine and settings surface for both regions, and renamed to `dsh-workbuddy-account`. 1.0.3 updates platform standing, default icon appearance and license attribution.

- **macOS as a first-class target**: platform standing updated to "macOS is a first-class target", built and verified on a real Mac; Windows and Linux remain fully supported with full CI suites.
- **Default Claude-style icon**: new browsers default to the Claude-style starburst (following the theme text colour); the original bitmap icon remains available as "Original icon". The choice is stored locally in this browser only.
- **License update**: `LICENSE` now explicitly lists all three MIT copyright lines — upstream `dsh-connect-workbuddy` (LaoDing), the merged `workbuddy-global-checkin` contributors, and fork modifications (`byteat`); `package.json` `author` / `copyright` updated to `byteat`.
- **Full current capability**: one check-in engine for plugin OAuth accounts in both regions (manual and automatic runs cover all plugin OAuth accounts and skip accounts already checked in); Redeem / Activate / Test act across all plugin OAuth accounts in both regions; unified check-in-style settings UI with equal-width icon buttons and hover cards, merged General settings, full account-and-settings import/export (deduplicated counts), and light-mode UI screenshots.

See [README.md](README.md), [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md) and [LICENSE](LICENSE).
