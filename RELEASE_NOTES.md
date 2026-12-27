# 顶部操作行两区生效、会话账号平铺与位置调整 / Two-region top action row, flat session account panel and placement

## 中文

- **顶部操作行覆盖国内版与国际版**：「已全部签到」「刷新状态」「兑换账号」「点亮账号」「测试账号」「重新检测账号」均作用于两区全部插件 OAuth 账号，不再跟随当前激活的区域标签。「重新检测账号」同时请求两区的账号重扫并刷新两区列表；批量兑换、点亮、测试由卡片统一发起两区范围请求，任一区域未登录或当前标签无账号时按钮仍可用；活动日志按行标注所属区域，两区汇总行标注「两区」，开始行账号数为两区合计；操作完成后同时刷新两区状态。
- **测试路由按区解析目标模型**：两区范围测试不再因为发起请求的区域没有可用目标模型而被拒绝，每个区域各自选择目标模型，没有可用模型的区域跳过。
- **会话账号展开内容平铺**：去掉面板与折叠标题的边框、背景和内边距，主会话 / 子任务两个下拉直接排在父卡片内，保持原有间距与两列布局（窄栏折成一列）。
- **会话账号位置调整**：从「账号池」标题块移到账号列表下方、提示行（如橙色「账号池里目前没有可用的账号……」）上方；提示行不显示时仍紧跟账号列表。

## English

- **Top action row covers both regions**: "All checked in", "Refresh status", "Redeem accounts", "Activate accounts", "Test accounts" and "Re-scan accounts" now act on every plugin OAuth account in both the domestic and international regions instead of following the active region tab. Re-scan calls both regions' account-refresh routes and refreshes both lists; redeem/activate/test are sent once from the card with the two-region scope, so they stay usable when the active tab is signed out or has no accounts. Activity log rows carry their own region badge, two-region summary lines are tagged "Both", the start line counts accounts across both regions, and both regions are re-read after a batch.
- **Per-region test target**: a two-region test is no longer refused when the requesting region has no usable target model; each region resolves its own target, and a region without one is skipped.
- **Flat session account content**: the panel and its toggle no longer draw borders, backgrounds or padding; the main-session / subtask selects sit directly in the parent card with the existing spacing and two-column layout (one column on narrow widths).
- **Session account placement**: moved out of the "Account pool" heading block to just below the account list and above the notice lines (such as the amber "no usable account in the pool" message); it stays directly below the list when no notice is shown.
