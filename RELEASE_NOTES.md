# 修复会话路由 403、统一自动签到时间窗口与优化账号区排版 / Fix session-route 403, unify auto check-in window and tidy account sections

## 中文

- **会话路由不再误报「API密钥无效（403）」**：保留 1.5.0 的会话账号路由与「跟随全局 / 手动首选」语义；补全 DSH 0.3 宿主的会话查找兼容（同时读取 `ctx.sessions` 与 `ctx.get('sessions')`），路由异常不再被 `.catch(() => null)` 静默吞成 403，也不再静默改用其他账号。会话确实没有可用账号时返回 409 与明确操作提示（打开「会话账号」选择可用账号，或检查账号池与登录状态），保留 fail-closed 语义；宿主不再把它显示成 API Key 错误。
- **国内版与国际版自动签到统一**：两区共用同一套引擎与 ±30 分钟随机时间规则，只在选定时间 `checkinHour` 前后 30 分钟内各自独立触发；移除一个区到期就带动另一区立即签到的跨区联动，去掉国内版遗留的 0 点后旧签到路径，并让两区每次 tick 前对齐共享设置。窗口前不触发，一个区到期不提前带动另一区。
- **账号区排版优化**：「会话账号」并入「账号池」标题块，作为整宽卡片行；展开后的主会话/子任务下拉按两列对齐、窄栏自动折为一列。「账号别名」标题、说明与每个账号的登录账号、别名输入框、保存/清除按钮按当前设置页卡片分组与对齐，窄栏输入行独占一行，无溢出与重叠；全部文案与功能保持不变。

## English

- **Session routing no longer shows a misleading「API key invalid (403)」**: 1.5.0's session account routing and its follow-global / manual-preference semantics stay authoritative. Session lookup now works on DSH 0.3 hosts via both `ctx.sessions` and `ctx.get('sessions')`, and routing errors are no longer swallowed by `.catch(() => null)` into a 403 or a silent switch to another account. When a session truly has no usable account, the plugin returns a 409 with actionable guidance (choose an available account in the Session account menu, or check the account pool and sign-in status), preserving fail-closed behaviour without an API-key error.
- **One auto check-in policy for CN and international**: both regions share the same engine and ±30-minute random trigger around the selected `checkinHour`, each with its own independent daily target. A due region no longer forces the other region to run immediately; the legacy CN post-midnight pool timer is not scheduled, and both engines align their shared settings before each tick. Nothing runs before the window, and one region's schedule never pulls the other forward.
- **Account-section layout**: the Session account row now lives inside the Account pool header as a full-width card row; its expanded main-session and subtask selects align in two columns and stack on narrow layouts. The Account alias title, note, per-account identity, input and Save/Clear buttons are grouped and aligned to the current settings card layout, with the input taking its own line on narrow widths — no overflow or overlap, with all copy and behaviour unchanged.
