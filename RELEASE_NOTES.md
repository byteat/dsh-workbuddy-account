# 批量操作等待两区刷新、会话账号外层卡片与测试口径说明 / Await both-region refresh after batch actions, session account outer card, and test-scope clarification

## 中文

- **批量操作等待刷新完成**：兑换账号 / 点亮账号 / 测试账号，以及账号池内的批量与单账号测试，在成功后等待刷新（两区批量等待两区 usage 都返回，单区操作等待当前区）完成才结束加载/禁用态，避免刷新未完成就再次点击或看到旧数据；刷新失败只影响显示，不会把已成功的批量误报为失败。
- **会话账号外层卡片**：在「会话账号」整块（折叠标题行 + 展开的新会话 / 新子任务默认账号两个下拉）外增加一层卡片，带边框、圆角、背景与内边距，风格与账号池其他卡片一致；两个下拉仍在这张外层卡片内平铺，没有第二层嵌套卡片；位置保持在账号列表之后、提示行之前。
- **「测试账号」覆盖范围说明**：统一设置页顶部的六个按钮覆盖国内版与国际版全部插件 OAuth 账号（批量测试逐区使用各自的目标模型）；「账号池」成员栏的批量按钮与积分面板的刷新测试仍是当前区域口径，只作用于当前区域已勾选/已登录的账号。桌面凭据只读且不进入插件账号列表；导入凭据显示在本机账号列表与重新检测中，但只读，不参与签到、兑换、点亮与测试。旧启动实例仍运行旧代码，重启应用后统一设置页顶部按钮才按新版本生效。

## English

- **Batch actions wait for the refresh**: Redeem accounts / Activate accounts / Test accounts, plus the pool's batch and per-account tests, now keep their loading/disabled state until the post-action refresh has settled (both regions for a unified top-row batch, the current region for a per-region action), so a second click cannot start a duplicate batch and pre-action numbers are not left on screen. A failed refresh only affects the display and is never reported as a failed batch.
- **Outer card for the session account block**: the whole session account block (collapse header plus the two expanded Main session / New subtask default account selects) now sits in one card with border, radius, background and padding matching the other pool cards. Both selects stay flat inside that card with no second nested card; the position remains between the account list and the notice lines.
- **Test account scope**: the six buttons at the top of the unified settings page cover every plugin OAuth account in both the domestic and international regions (each region uses its own test target). The batch buttons in the pool member bar and the credits panel's refresh-test remain per-region: they act only on the active region's checked/signed-in accounts. Desktop credentials are read-only and do not enter the plugin account list; imported credentials appear in the local account list and re-scan, but are read-only and never take part in check-in, redeem, activation or testing. An older running instance still executes old code — restart the app for the unified top-row buttons to run the new version.
