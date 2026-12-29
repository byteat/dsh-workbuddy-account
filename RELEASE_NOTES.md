# 设置排版与提示细节修正 / Settings layout and tooltip refinements

## 中文

- **「共用偏好开关」标题与选项字号**：放大的是「共用偏好开关」这六个字的标题（14.5px），下方选项标签恢复 12.5px。
- **左右两列分隔**：共用偏好开关两列间距加宽，每项加轻量边框/卡片底分隔，左列开关不再挨着右列文字，避免误看。
- **「显示积分」排版**：改为清晰的两行结构——第一行区域标记加开关，第二行整宽下拉框，修掉之前下拉框错位偏移的问题。
- **积分旁绿色图标**：✓/⚡ 等图标改用自定义提示卡，鼠标悬停和点击都能显示说明（原先原生 `title` 点击不弹）。
- **分区设置提示范围**：只在鼠标悬停行首文字或点击 ⓘ 时弹出说明，鼠标移到开关上不再弹提示框。
- **帮助光标**：文字/图标提示处统一显示问号光标（`cursor: help`），按钮保持手型光标（`cursor: pointer`）。

## English

- **"Shared preference switches" title vs option size**: the group title "共用偏好开关" grows to 14.5px; option labels return to 12.5px.
- **Two-column separation**: wider column gap and a light card border per item separate left-column switches from right-column labels so they never read as one row item.
- **"Show credits" row layout**: clean two-line structure per region — tag and switch on line 1, full-width position select on line 2 — fixing the misaligned dropdown.
- **Green status icons by credits**: ✓/⚡ stamps use a styled tooltip card that opens on both hover and click (native `title` never opened on click).
- **Regional settings tooltip scope**: hints appear only on hovering the leading row title or clicking ⓘ, not when hovering the switch itself.
- **Help cursor**: hover-to-describe text/icons show the question-mark cursor (`cursor: help`) while buttons keep the hand cursor (`cursor: pointer`).
