# 1.0.8 — 设置页卡片层级重排与积分合计自动刷新 / Clearer settings hierarchy & auto-refreshing credit total

## 中文

1.0.8 是 1.0.7 之后的设置页布局与刷新体验版本；法律归属（`LICENSE` 三行 MIT 版权、`THIRD_PARTY_NOTICES.md` 归属表）与 1.0.7 一致，安装链接与预构建条目同步指向本版 `.tgz`。

- **共享区顺序调整**：五个分栏标签（账号/模型/诊断/统计/SDK）及其内容在上，「扫码登录 / 导出导入」行与「通用设置」「分区设置」卡片在下，且都不属于任何分栏，切换分栏时始终可见。
- **卡片层级重排**：「扫码登录 / 导出导入」行留在大卡片 A；「通用设置」「分区设置」抽出放进独立的大卡片 B；「活动记录」从账号分栏里提出，作为独立卡片放在「签到记录」之上，「清空活动记录」与「清空签到记录」仍互不干涉。大卡片 B、活动记录与签到记录都不在大卡片 A 内。
- **「可用积分合计」自动刷新**：不再需要手动点「刷新状态」。`/usage` 已读到的同源余额直接回灌签到引擎缓存（零额外上游请求），两区都覆盖；另有按 `pollIntervalMs` 节流的兜底刷新，跳过正在运行的签到/刷新任务与已测过的账号。未读到余额时仍显示 `—`，不把 0 当已知余额；手动刷新、签到、导入导出与缓存持久化不变。
- **「本区可用的图像模型」字号缩小**：折叠标题由继承的行标题字号降为 11.5px，与展开后的模型列表一致。
- **已选计数预留宽度**：「本池包含的账号」的「已选 N / M」按 `00 / 00` 预留固定宽度，真实值照常显示、不补零，切换国内版/国际版时后方「全选」等按钮不再横向移动；英文文案按自身宽度预留、不截断。

详见 [README.md](README.md)、[docs/README/02-功能特性.md](docs/README/02-功能特性.md) 与 [LICENSE](LICENSE)。

## English

1.0.8 is the settings-layout and refresh-experience release following 1.0.7. Legal attributions (three MIT copyright lines in `LICENSE`, attribution table in `THIRD_PARTY_NOTICES.md`) are unchanged; install links and the registry entry now point to this version's `.tgz`.

- **Shared area order**: the five section tabs (accounts / models / diagnostics / stats / SDK) and their panels come first; the "sign in / export-import" row and the "General settings" and "Regional settings" cards sit below, outside every tabpanel, and stay visible from every section.
- **Clearer card hierarchy**: the sign-in/export row stays inside big card A; "General settings" and "Regional settings" move into their own big card B; "Activity log" is lifted out of the accounts panel into a standalone card directly above "Check-in history", with the two clear buttons still independent. Card B, the activity log and the history card are all outside card A.
- **Auto-refreshing "available credits total"**: no more manual "Refresh status" click. Balances already read by `/usage` from the same upstream source are fed straight into the check-in engine's cache with zero extra upstream requests, for both regions; a `pollIntervalMs`-throttled backstop covers the rest, skipping running check-in/refresh jobs and accounts measured recently. An unread balance still shows `—`, never a fabricated 0; manual refresh, check-in, import/export and cache persistence are unchanged.
- **Smaller font for "本区可用的图像模型"**: the disclosure summary drops from the inherited row-title size to 11.5px, matching the model list it reveals.
- **Stable selected-count width**: the "已选 N / M" counter in "本池包含的账号" reserves the width of `00 / 00` while still showing the real value (no zero padding), so the "Select all" and sort buttons no longer shift sideways when switching between the domestic and international regions; the English label reserves its own width and never truncates.

See [README.md](README.md), [docs/README/02-功能特性.md](docs/README/02-功能特性.md) and [LICENSE](LICENSE).
