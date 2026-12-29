# 弹层防裁切与全局对齐梳理 / Popup clipping fix and alignment overhaul

## 中文

- **悬停与信息按钮弹窗彻底不再被裁切**：`HoverCard` 提示与 ⓘ 点击弹窗统一改用 Portal 挂到 `document.body` 并按视口坐标固定定位、自动收边。此前行标题与账号池面板设了 `overflow: hidden`，把弹窗裁掉导致鼠标悬浮和点击信息按钮都不出现描述。
- **补齐遗漏的描述提示**：新增全局原生 `title` 描述接管——自动排序/手动排序、行内编辑/上下移动/删除/设备按钮、模型「图片/可关闭思考」与测试/测速按钮等带原生 `title` 的控件，悬停立即显示同款说明卡，离开时原样恢复 `title`；「积分统计」标题补上悬停说明与 ⓘ 弹窗。
- **共用偏好开关归位**：标题「共用偏好开关」字号恢复与普通行标题一致（13px，与「失败重试间隔」相同），标题与 8 个子开关放在同一个行卡片内作为「通用设置」的子卡片，子开关文字在前、开关在后，两列间距加宽。
- **列与控件严格对齐**：
  - 通用设置、分区设置、单区设置的行首标签左缘统一对齐；
  - 分区设置所有行的「国内版 / 国际版」标记、开关、下拉框左缘分别对齐，「显示积分」的开关与下拉框也落在同一列线上；
  - 单区设置采用固定三列网格（名称 / 国内版标记 / 控件），每列内部标签、标记、开关与输入框宽度位置逐行对齐；
  - 「图标样式」行使用与其他行一致的行首标题 + ⓘ 结构。
- **弹窗互不打架**：设置行的悬停弹窗只包文字标签，ⓘ 按钮放在悬停弹窗外部并列，点 ⓘ 只弹说明弹窗、不叠出悬停提示。
- **视频/生图模型选择不消失、不挤压**：「按模式指定视频模型」和「生图模型（水印）」改为通栏整行展示，不再挤在半行窄格里；下拉框加入本地选中保持——写入成功但镜像未刷新（或旧宿主不返回镜像）时选中项保持不回弹、整行不消失，写入失败才回滚。

## English

- **Popups never clipped again**: `HoverCard` tooltips and ⓘ click dialogs now render through a portal into `document.body` with viewport-fixed, clamped coordinates. Previously card titles and pool panels had `overflow: hidden`, clipping popups so hover and ⓘ clicks showed nothing.
- **Missing descriptions covered**: a delegated tooltip layer takes over native `title` controls (sort segments, row action buttons, model image/thinking labels, test/TPS buttons) showing the same styled card immediately on hover and restoring `title` verbatim on leave; the "Credit statistics" heading gains a hover card and ⓘ button.
- **Shared switches in one sub-card**: the "共用偏好开关" title matches regular row titles (13px, same as "失败重试间隔"), and sits together with its 8 switches inside a single sub-card of "通用设置" with text before switches and a wider two-column gap.
- **Strict alignment**: leading labels align across 通用设置 / 分区设置 / 单区设置; regional tags, switches and selects share one vertical line per column (including "显示积分"); single-region rows use a fixed three-column grid (label / tag / control); "图标样式" uses the standard row title structure.
- **No popup collisions**: row hover cards wrap only the label text with ⓘ buttons as siblings, so clicking ⓘ opens only the dialog without stacking a hover tooltip.
- **Video/image model pickers stay put and full width**: "Video model per mode" and "Image model (watermark)" render as full-width rows instead of being squeezed into half-width tracks; dropdowns keep the user's choice locally until the settings mirror catches up, so selections never bounce back to the default on older hosts and the row never disappears.
