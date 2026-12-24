# 5.48.0 — 设置页实测反馈修复 / Settings feedback fixes

## 中文

- 「每天自动签到」开关与描述独占一行：移出页头标题行，独立圆角卡片承载开关、标签、状态与说明，国内版与国际版保持与账号池一致的 `dsm-workbuddy-pool-switchrow` + `label.sw` 38×22 开关形态，不再错位或重叠。
- 修复国内版自动签到开关无法保存：页头开关改值现在写入 `AccountPool` 自己的草稿（通过 `onAutoCheckinDraftControl` 注册写入函数），`dirty` 与底部「保存」按钮按既有验证写入链路提交 `autoCheckin`；不再只改本地显示状态。
- 底部「鼓励一下 ★ / 放弃修改 / 保存」操作栏不再被裁切：增大容器与卡片底部内边距及操作栏自身留白，整行在设置面板中完整可见。
- 已签到后禁用「签到勾选的账号」：当前有效成员中参与签到的账号今日全部已签到时按钮置灰，附 `row.poolCheckinAllDoneTitle` 说明；企业账号按既有口径排除，仍有待签账号时保持可用。
- 删除设置页重复的「接入使用 WorkBuddy 积分与模型（dsh-workbuddy-account）」标题与描述行，核心说明融入统一页头副标题。
- 功能与写权限口径不变：沿用 5.47.0 全界面签到风格与 v5.46.0 对上游 #501 的静默按钮修复。详见 [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md)。

## English

- The "Daily auto check-in" switch and its description now sit on their own row: moved out of the page title line into a dedicated rounded card carrying switch, label, status and hint. Both regions keep the domestic `dsm-workbuddy-pool-switchrow` + `label.sw` 38×22 switch shape with no overlap or misalignment.
- Fixed the domestic auto check-in switch not saving: toggling the header switch now writes into `AccountPool`'s own draft (via the `onAutoCheckinDraftControl` setter), so `dirty` and the bottom Save button commit `autoCheckin` through the existing verified write path instead of only changing local display state.
- The bottom "鼓励一下 ★ / Discard / Save" bar is no longer clipped: added bottom padding to the container, card and action bar so the full row stays visible in the Settings panel.
- "Check in selected" is disabled once every eligible selected account is already checked in today, with a clear `row.poolCheckinAllDoneTitle` tooltip; enterprise accounts follow the existing rule and the button stays enabled while any eligible account is still pending.
- Removed the duplicate "接入使用 WorkBuddy 积分与模型（dsh-workbuddy-account）" title/description row from the Settings surface and folded its core description into the unified page header subtitle.
- Functionality and the write-gate contract are unchanged from 5.47.0 (full check-in-style UI) and v5.46.0 (upstream #501 silent batch buttons fix). See [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md).
