# 5.47.0 — 全界面按国际版签到风格改造 / Full UI restyled to the international check-in style

## 中文

- 单一设置入口，取消「两个页面分段拼接」：国内版 / 国际版区域 tab 与「账号 / 模型 / 能力 / 诊断 / 统计 / SDK」六个子分区全部保留，整套界面按国际版签到风格重做。
- 「每天自动签到」入口置入与国内版完全一致的开关形态（`dsm-workbuddy-pool-switchrow` + `label.sw`）：国内版沿用账号池草稿开关（仍由账号池「保存」提交），国际版直接控制 `/global-checkin/settings` 的 `autoCheckin`；两区视觉与位置一致。
- 国际版签到的信息卡片形式同样应用到国内版：彩色小圆点 + 大号数字 + 副说明的汇总卡片网格，国内版展示 `pool.autoCheckinToday`、可用积分合计与自动签到状态，国际版展示今日已签、今日签到积分、可用积分合计与下次自动签到；无上游字段时显示「—」，不编造数据。
- 六个子页及所有选项统一视觉：统计行、账号池头与「使用哪个账号」下拉、开关行、账号表格、模型目录与倍率标签、能力偏好行、诊断行与对话框、统计账本格、SDK 取值框、底部「鼓励一下 ★ / 放弃修改 / 保存」操作栏，统一 14px/13px 圆角卡片、细描边、柔和分层底色与 `--dswba-*` token；统一风格规则置于 `seriesLayoutCss` 之后作为最终层，全部限定在 `.dswba-unified-*` 作用域，内部类名与功能逻辑不变。
- 功能与写权限口径不变：保留 5.43.1 只读保护（仅国际版 `daily-checkin` claim 在 `allowDesktopGlobalCheckin=true` 时允许 `desktop/import` 使用现有 accessToken），并含 v5.46.0 对上游 #501 的静默按钮修复。详见 [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md)。

## English

- One Settings entry, no "two pages glued behind a segmented switch": the CN/international region tabs and all six sub-sections ("账号 / 模型 / 能力 / 诊断 / 统计 / SDK") stay, and the entire surface is restyled after the international check-in panel.
- The daily automatic check-in entry uses the exact same switch form as the domestic side (`dsm-workbuddy-pool-switchrow` + `label.sw`): the CN side keeps its draft switch (still committed by the pool's Save button), while the international side controls `autoCheckin` via `/global-checkin/settings`; both look and sit in the same place.
- The check-in information-card format now applies to both regions: rounded cards with an accent dot, a large figure and a caption. CN shows `pool.autoCheckinToday`, available credits total and auto-check-in status; international shows today's checked-in count, today's credits, available credits total and next automatic run. Missing upstream fields show "—" instead of invented numbers.
- All six sub-pages and their options share one visual language: the billed-turns line, pool header and account picker, switch rows, account table, model cards and multiplier badges, capability preference rows, diagnostics rows and dialogs, ledger summary tiles, SDK values, and the bottom "鼓励一下 ★ / discard / save" bar — unified 14px/13px rounded cards, thin borders, soft layered backgrounds and `--dswba-*` tokens. The unified rules are placed after `seriesLayoutCss` as the final layer and stay inside `.dswba-unified-*`; internal class names and behaviour are unchanged.
- Functionality and the write-gate contract are unchanged: upstream 5.43.1's read-only protection stays (only international `daily-checkin` claim may use an existing desktop/import accessToken when `allowDesktopGlobalCheckin=true`), along with v5.46.0's fix for upstream issue #501's silent batch buttons. See [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md).
