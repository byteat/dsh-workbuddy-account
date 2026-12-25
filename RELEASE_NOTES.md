# 1.0.7 — 设置页紧凑对齐与越界修复 / Compact aligned settings & overflow fixes

## 中文

1.0.7 是 1.0.6 之后的界面紧凑化与视觉对齐版本；法律归属（`LICENSE` 三行 MIT 版权、`THIRD_PARTY_NOTICES.md` 归属表）与 1.0.6 一致，安装链接与预构建条目同步指向本版 `.tgz`。

- **设置卡片去空白与分区紧凑化**：修掉纵向 flex 行误用 `flex:1 1 170px` 高度基准造成的 150–250px 空白；「通用设置」只留两区共用键，新增独立「分区设置」卡片以「国内版 / 国际版」标签区分区域项，两卡底色/边框/圆角与行底色/圆角一致；分区行改单行三列网格（标题 + 国内版 + 国际版），卡片高度由 930px 降到 662px 左右；删「本池如何挑选账号」折叠块，两区独立说明紧邻移到免费额度提示之前。
- **层级与信息条位置**：「本区已计价」移到五个分栏标签之后、所有分栏之外，改为无边框/底色/圆点的纯文字，并保留条件渲染；「账号池」h3 排在「本池包含的账号」h4 之前，修正父子层级。
- **区域胶囊与当前使用徽标**：「当前使用」与区域名同一行、只显示 `activeRegion` 一枚、去掉前缀只显账号名（完整语义在 `title`）、`pointer-events:none` 且限宽 96px 靠右；除右侧对勾外整个胶囊都可点击切换区域，点对勾不切换区域；国际版不再显示「使用哪个账号」，去掉「国内版与国际版共用一套」措辞。
- **控件对齐与高度统一**：共用偏好开关两列网格对齐、长标签省略号；两张设置卡内所有下拉/数字输入/按钮统一 28px 高，账号行「自动排序」与「当前使用」同行；区域标签与控件按统一列对齐，窄栏自动换行。
- **文案缩短与三处越界修复**：564px 窄栏把三处长标题改为「自动续期」「测试使用的模型」「显示积分读数」，自动选项改「跟随我选择的模型」，积分读数开关与位置下拉改两行对齐、标题垂直居中；修掉国际版长选项把下拉撑出卡片、账号行齿轮/测试/删除折行、区域对勾越出胶囊边框三处越界，完整说明保留在 HoverCard。

详见 [README.md](README.md)、[docs/README/02-功能特性.md](docs/README/02-功能特性.md) 与 [LICENSE](LICENSE)。

## English

1.0.7 is the compactness and visual-alignment release following 1.0.6. Legal attributions (three MIT copyright lines in `LICENSE`, attribution table in `THIRD_PARTY_NOTICES.md`) are unchanged; install links and the registry entry now point to this version's `.tgz`.

- **Blank space removed and regional settings compacted**: fixed a vertical flex row's `flex:1 1 170px` height basis that created 150–250px gaps; "General settings" holds shared keys only, with a separate "Regional settings" card labeling each row 国内版 / 国际版, matching card/row surfaces; each regional row is a single three-column grid (title + domestic + international), cutting the card from 930px to about 662px. Removed the "How this pool chooses an account" disclosure and moved the two-region independence note directly before the free-quota caveat.
- **Hierarchy and shared status line**: "本区已计价" moved after the five section tabs and outside every tabpanel as plain text with no card border, fill, radius or dot, keeping its conditional rendering rules; the "账号池" h3 now precedes the nested "本池包含的账号" h4.
- **Region capsules and the active-account badge**: "当前使用" shares the line with the region name, only the active region shows one badge, the prefix is dropped so only the account name shows (full meaning in `title`), `pointer-events:none` and a 96px cap keep it right-aligned; the whole capsule except the right-hand switch clicks to switch regions, and the switch does not. The international region no longer shows the manual account picker, and "shared engine" wording was removed.
- **Uniform controls and alignment**: shared switches use a two-column grid with ellipsized long labels; all selects, number/url inputs and buttons in both settings cards share one 28px height rule; "自动排序" and "当前使用" stay on the same account row; region labels and controls align in uniform columns and wrap on narrow columns.
- **Shorter labels and three overflow fixes**: at 564px three long titles became "自动续期", "测试使用的模型" and "显示积分读数", the automatic option became "跟随我选择的模型", and the credit readout switch and position picker sit on two aligned lines with the title vertically centered. Fixed the international dropdown overflowing the card, the account row's gear/test/delete buttons wrapping, and the region switch extending past the capsule border; full explanations remain in HoverCards.

See [README.md](README.md), [docs/README/02-功能特性.md](docs/README/02-功能特性.md) and [LICENSE](LICENSE).
