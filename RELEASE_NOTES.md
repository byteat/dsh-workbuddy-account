# 1.0.5 — 清理上游遗留文件与过时描述 / Legacy file & stale description cleanup

## 中文

本项目 fork 自 [`dingminhua/dsh-connect-workbuddy`](https://github.com/dingminhua/dsh-connect-workbuddy)（v5.43.1），合并 `workbuddy-global-checkin`（v1.3.1）并统一两区签到引擎与设置页，定名为 `dsh-workbuddy-account`。1.0.5 是仓库与分发包清理版本，功能与 1.0.4 等价。

- **清理上游遗留的无用文件并精简打包白名单**：删除 79 个文件及 3 个目录（上游历史 `CHANGELOG`、一次性 issue 回复草稿、旧置顶公告与 8 篇老宿主 RC 跟进文档、PR #188 验收报告与 6 张旧截图、弃用规划与 HTML 演示稿、`docs/audit/` 目录、缓存实验 `evidence/` 目录及配套报告、误打进分发包的 3 个 mock 文件、14 个读桌面凭据的一次性探测脚本、0 引用的 64px 图标）。`package.json` `files` 移除变更日志并把截图改为显式 4 张正式截图，预构建 `.tgz` 体积由约 **2.48 MB** 降至约 **1.63 MB**。
- **同步改写文档、提示与死代码**：统一按插件 OAuth（`owner=plugin`）与导入（`owner=import`）账号口径改写 README（保留英文完整正文）、`docs/README` 各章与保留设计/隐私文档，不再描述复用桌面登录态或用 `npm` 升级本包；`RELEASING.md` 整篇重写为本仓库实际的 GitHub Release `.tgz` 发版流程；修正 `cordis.patch.yml` 注释与源码 `authFile` 诊断说明、相关未登录/重登提示文案；清理 `GlobalCheckinPanel.tsx` 中未挂载的旧签到面板组件及未引用的符号和死 locale key（两字典各剩 20 个存活 key 且一致）。
- **法律归属完整保留**：`LICENSE` 三行 MIT 版权与来源说明、`THIRD_PARTY_NOTICES.md` 第三方声明与移植出处、`README`/`README.en.md` 致谢与 fork 声明、`docs/README/18-致谢.md` 及源码归属头注均未改动。

功能说明：1.0.5 与 **1.0.4** 的运行时功能一致（插件 OAuth/import 账号口径、导出计数一致、活动记录合并一张卡、签到记录常驻合并卡与持久化清除及限高滚动、模型保存按钮移位、底部鼓励与作者卡均无变动），本版只清理仓库冗余文件、过时描述与死代码并缩小分发包。

详见 [README.md](README.md)、[docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md) 与 [LICENSE](LICENSE)。

## English

This project is a fork of [`dingminhua/dsh-connect-workbuddy`](https://github.com/dingminhua/dsh-connect-workbuddy) (v5.43.1) with `workbuddy-global-checkin` (v1.3.1) merged, a unified check-in engine and settings surface for both regions, and renamed to `dsh-workbuddy-account`. 1.0.5 is a repository and package cleanup release with the same runtime functionality as 1.0.4.

- **Legacy files removed and packaging whitelist tightened**: removed 79 files and 3 directories (upstream historical changelog, one-off issue reply drafts, old pinned notices and eight legacy host RC follow-up documents, PR #188 reports and six old screenshots, abandoned plans and HTML mockups, the `docs/audit/` directory, the `evidence/` cache experiments and reports, three mock files that were mistakenly shipped, fourteen one-off desktop-probe scripts, and an unreferenced 64px icon). `package.json` `files` drops the changelog and lists the four official screenshots explicitly, shrinking the prebuilt `.tgz` from about **2.48 MB** to about **1.63 MB**.
- **Docs, messages and dead code aligned**: README (keeping the full English body), `docs/README` chapters and retained design/privacy docs now consistently describe plugin OAuth (`owner=plugin`) and import (`owner=import`) accounts rather than following desktop sign-ins or upgrading via npm; `RELEASING.md` is rewritten for this fork's actual GitHub Release `.tgz` process. Updated `cordis.patch.yml` comments, the `authFile` schema note and related sign-in hints. Removed the unused, unmounted legacy check-in panel and dead symbols/locale keys from `GlobalCheckinPanel.tsx` (20 live keys left, identical in both dictionaries).
- **Legal attribution kept intact**: all three MIT copyright lines and provenance in `LICENSE`, third-party and code-port notices in `THIRD_PARTY_NOTICES.md`, README acknowledgements and fork notices, `docs/README/18-致谢.md` and source attribution headers are unchanged.

Functionality note: 1.0.5 has the **same runtime features as 1.0.4** (plugin OAuth/import account ownership, matching export counts, merged activity card, always-rendered merged check-in card with persistent Clear and scroll caps, model save buttons in the refresh row, and bottom cheer/author card); only repository bloat, stale descriptions and dead code were removed and the tarball is smaller.

See [README.md](README.md), [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md) and [LICENSE](LICENSE).
