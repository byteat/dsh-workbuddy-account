# 限流提示不再溢出弹窗 / Fix overflow in rate-limit tooltips

## 中文

- **去掉弹窗里的原始 JSON 报错**：限流提示悬浮框原先直接显示上游整串 JSON（含 `requestId`、`code`、`displayType` 等机器字段），现在只展示其中的中文说明句（如「您的使用量已超出频率限制，将在 … 重置」），其余字段不再塞进提示框。
- **所有弹窗强制断词与高度上限**：悬停提示、ⓘ 弹窗和原生 `title` 替代提示统一加 `overflow-wrap: anywhere`、`word-break: break-word` 与 `box-sizing: border-box`，并限制最大高度，超长连续字符在框内换行，不再穿出卡片右边界。

## English

- **No raw JSON in tooltips**: rate-limit hover tooltips previously dumped the upstream JSON envelope (including `requestId`, `code` and `displayType`). They now show only the human `msg` sentence (e.g. the rate-limit and reset-time notice) with machine fields stripped.
- **Hard wrapping and height caps on all popups**: hover cards, ⓘ dialogs and native-`title` tooltips now set `overflow-wrap: anywhere`, `word-break: break-word` and `box-sizing: border-box` with a maximum height, so long unbroken tokens wrap inside the card instead of spilling past its right border.
