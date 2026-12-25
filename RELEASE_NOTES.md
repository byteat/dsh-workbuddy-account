# 1.0.6 — 设置页紧凑化与倍率同源 / Compact settings & consistent rates

## 中文

1.0.6 聚焦设置页紧凑化、倍率口径统一与图片输入默认规则；法律归属（`LICENSE` 三行 MIT 版权、`THIRD_PARTY_NOTICES.md` 归属表）与 `1.0.5` 一致。

- **倍率同源，修正「国际版不公布倍率」的误判**：目标模型下拉原先读裁剪版 `pool.catalog`（丢失 `promos`）且只刷新当前激活区域，而模型页与切换模型标签读完整 `models` 并优先当前生效促销价。现在三处统一走 `effectiveCreditMultiplier`（促销价优先于目录倍率），并主动加载国内版与国际版两区的 `/usage` 完整目录，不再依赖先切 tab；只有上游确实未提供倍率时才不显示数字，缺失倍率不等于免费。目标模型标题补上说明用途的悬浮框。
- **「通用设置」只留共用键，新增一张独立「分区设置」卡片**：共用键（签到时间/间隔、授权开关、刷新频率、CLI 三选器、图标样式）留在「通用设置」；所有按区域独立读写的设置（启用账号池、自动刷新凭据、成长兑换/活动、图片/视频工具、显示新模型、目标模型、测试请求体积、积分安全线、国内版积分读数与显示位置、国内版图片/视频模型选择与媒体目录、CN 网关主机）收进同一张「分区设置」卡片，每行用「国内版 / 国际版」标签区分，国内版专属功能不放假开关。两张卡片底色、边框、圆角与行底色、行圆角一致，标题与开关均配悬浮说明，紧凑即时生效、不混进「点保存才生效」草稿栏。
- **支持图片的模型默认勾选图片**：新增模型或勾选启用模型时，若目录声明 `supportsImages: true` 则默认勾选图片；目录刷新只为新出现的 id 补默认，保留已存在模型的手动勾选与取消，运行时 `imageSelectionExplicit` 仍保护用户显式取消。
- **紧凑化与行为修复**：删除「能力」独立分栏并将其余国内版控件与 CN 网关主机草稿迁入「通用设置」/「分区设置」，修复渠道校验兜底开关写入对象合并（保留 `maxConsecutive`/`text`）；模型卡片压成两列两行紧凑网格（564px 列 **110px → 63px**，384px 窄栏自动单列 0 重叠 0 溢出），统一设置页与独立页面卡片布局一致；无 Host pool 状态或未登录时设置仍可达；清除活动记录与清除签到记录改为两个独立按钮，互不清理。

详见 [README.md](README.md)、[docs/README/02-功能特性.md](docs/README/02-功能特性.md) 与 [LICENSE](LICENSE)。

## English

1.0.6 focuses on a compact settings page, one consistent credit-multiplier source, and a new default for image input. Legal attributions (three MIT copyright lines in `LICENSE`, attribution table in `THIRD_PARTY_NOTICES.md`) are unchanged from 1.0.5.

- **One multiplier source for every surface — correcting the "international gateway does not publish multipliers" misdiagnosis**: the target-model dropdown used to read the trimmed `pool.catalog` (dropping `promos`) and only the active region's usage snapshot, while the model list and the model-picker label read full `models` with active promotions. All three now use `effectiveCreditMultiplier` (active promotion wins over the catalog figure), and the settings page proactively loads both regions' full `/usage` catalogs regardless of which tab the card shows. A rate number is omitted only when upstream genuinely published none; a missing rate never means free. The target-model title now has a hover explanation of its purpose.
- **Shared keys stay in "General settings"; all region-scoped keys move to one separate "Regional settings" card**: shared keys (check-in hour/retry, grant switches, refresh interval, CLI route pickers, icon style) stay in "General settings"; every `regions.cn.*` / `regions.global.*` setting (pool enable, credential refresh, growth redeem/activity, image/video tools, new-model badge, target model, probe size, credit floor, CN credit readout/position, CN image/video model choices and media roster, CN gateway host) lives in ONE "Regional settings" card with 国内版 / 国际版 tags per row and no fake switches for CN-only features. Both cards share identical surface, border, radius and row styling, with hover explanations on every title and switch; changes apply immediately instead of sitting in a "Save to apply" draft bar.
- **Image input defaults ON for models that support images**: newly added or newly enabled models with `supportsImages: true` are pre-checked for image input. A directory refresh only seeds defaults for new ids and never overwrites manual picks; `imageSelectionExplicit` continues to protect explicit unticks at runtime.
- **Compactness and behavior fixes**: removed the standalone "Capabilities" tab and moved its remaining domestic controls and CN gateway draft into the settings cards, fixed the channel-reject switch to write its full object (preserving `maxConsecutive`/`text`), compressed the model card into a compact two-row grid (564px column **110px → 63px**; 384px narrow column stacks to one column with 0 overlaps/overflows), aligned the unified settings page and standalone page layouts, kept settings reachable without pool state or sign-in, and split the ambiguous "Clear" button into separate "Clear activity log" / "Clear check-in history" actions that never clear each other.

See [README.md](README.md), [docs/README/02-功能特性.md](docs/README/02-功能特性.md) and [LICENSE](LICENSE).
