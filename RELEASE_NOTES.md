# 单区设置开关排版与提示修正 / Single-region settings switch layout and tooltip fixes

## 中文

- **单区设置提示修正**：整行（含开关）套一个悬停说明，鼠标移到开关上也会显示描述；每一项只保留一个 ⓘ 信息按钮，点击打开对应说明弹窗，不再出现旁边多余的 ⓘ 无响应。
- **共用偏好开关**：改为文字在前、ⓘ 居中、开关在后，窄栏文字省略不挤压开关；标签字号略放大（12.5px → 13.5px），两列网格保持对齐。
- **其他开关**：分区设置行与单区设置行统一为文字在前、开关在后，去掉开关旁重复的 ⓘ，视觉更紧凑。

## English

- **Single-region settings tooltips**: the whole row (including its switch) shares one hover card, so hovering the switch shows the description too; each item keeps exactly one ⓘ info button that opens the click popup, with no dead duplicate ⓘ beside the switch.
- **Shared preference switches**: text first, ⓘ in the middle, switch last; long labels ellipsize instead of squeezing the switch, and the label font grows slightly (12.5px → 13.5px) while the two-column grid stays aligned.
- **Other switches**: region rows and single-region rows use the same text-first, switch-last order and drop the redundant ⓘ next to the switch for a tighter layout.
