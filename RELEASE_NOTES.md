# 跟进上游：会话首选账号与别名、国内猫猫旅行、国内池限流保护、ACP 入口 / Upstream follow-up: per-session account routing & aliases, CN cat travel, CN pool rate-limit protection, ACP entry

## 中文

- **按会话保持首选账号（#539）**：可在会话/子任务菜单为当前会话固定使用某个账号，不再为单个任务改动全局选号；会话账号路由失效时回退到安全候选，国内与国际区域严格隔离。
- **账号别名与完整名称（#539）**：账号页显示完整上游名称，可按区域为稳定账号 id 设置本机别名，显示为「别名 · 完整名称」；别名只保存在本机，不写设置、凭据或上游，不改变排序与选中账号。
- **国内版猫猫旅行（#463）**：成长中心新增默认关闭的「自动旅行」开关与手动运行按钮；约每 30 分钟检查，旅行中只读，回程先确认领奖再按服务端今日名额决定是否派出，未知名额不误派，领取失败不再派出；账号池卸载时停止后台重排与在途批次。
- **国内池限流保护**：遇到明确 6004 时默认跨会话暂停换号，按不同账号触发次数退避 5/10/20/40/60 分钟；可选自动等待冷却后重试（默认关闭）。修复混合排除时丢失冷却截止时间、慢请求重复半开、旧版 pi-ai 丢失响应头后未保留冷却等待，以及 DSH 0.4 请求完成事件下冷却被通用重试抢先处理的问题。
- **11158 与自动签到边界**：11158 归类为「账号套餐不含该模型」，不换号、不记账号失败、不冷却；自动签到不再按 enterprise 字段提前排除，以上游 active 状态为准并记住不支持的账号，只读批量操作显示 Host 原因。
- **目录与错误归因**：国际版目录对齐 WorkBuddy AI 5.13.4 客户端；目录复核二次失败时保留可用降级名册；本地文本/字节计价拒绝、本地计价拒绝与空白 JSON 不再误归因上游，并给出可操作恢复文案；客户端正常断开不再打印 mid-flight WARN；诊断路径不再重复输出文件路径；只读凭据探测提示显示 Host 具体原因且不重复；修正单账号与传输失败提示。
- **ACP 入口**：新增 `dsh-workbuddy-account/acp` 子路径入口，只声明 `inject = ['llm']`，供无 `settings` 服务的编辑器桥挂载，复用主入口同一个 `apply`。
- **名称统一**：插件自身的日志前缀、模块注释等内部标识统一为 `dsh-workbuddy-account`；上游署名、版权与出处说明保留不变。
- **DSH 宿主范围**：`engines.dsh` 与全部 `dsh-*` peer/devDependency 范围放宽到 `>=0.1.7-rc.1 <0.5.0-0`，兼容 0.4 完成事件并继续拒绝 0.5 线；开发/测试基线仍为 fork 现有的 0.3.0-rc.1，未在本机 profile 安装或独立实测 0.4 宿主。

## English

- **Per-session preferred account (#539)**: pin the account a session or subtask uses from the session account menu without changing the global selection for one task; a failed session route falls back to a safe candidate and CN/global routing stays isolated.
- **Account aliases and full names (#539)**: the account page shows full upstream names and lets you set a local alias per region for a stable account id, displayed as “alias · full name”; aliases stay local, never touch settings, credentials or upstream, and do not change ordering or the selected account.
- **Domestic cat travel (#463)**: the growth center gains an opt-in “advance cat travel automatically” switch (off by default) and a manual run button; checks run about every 30 minutes, a traveling trip is read-only, an arrived trip is claimed first and a new trip departs only when the server confirms today's quota remains. Unknown quota never dispatches, a failed claim never dispatches, and plugin disposal stops background rescheduling and in-flight batches.
- **CN pool rate-limit protection**: an explicit 6004 pauses failover across sessions by default, backing off 5/10/20/40/60 minutes as distinct accounts hit it; optional auto-wait for cooldown is off by default. Fixes the lost cooldown deadline under mixed exclusions, repeated half-open requests from slow callers, lost cooldown wait when older pi-ai drops response headers, and generic retries pre-empting the cooldown on DSH 0.4 completion events.
- **11158 and auto check-in boundaries**: 11158 is classified as “this account plan does not include the model” — no failover, no account failure, no cooldown; auto check-in no longer pre-excludes by enterprise field, trusts upstream active status, remembers unsupported accounts, and read-only batch operations show the Host's reason.
- **Catalog and error attribution**: the international catalog aligns with WorkBuddy AI 5.13.4; a failed catalog revalidation keeps the usable degraded roster; local text/byte pricing rejections, local pricing rejection and blank JSON are no longer blamed on the upstream and carry actionable recovery copy; normal client disconnects no longer log the mid-flight WARN; diagnostic paths are not echoed twice; read-only probe copy shows the Host's reason without duplication; single-account and transfer failure copy is corrected.
- **ACP entry**: new `dsh-workbuddy-account/acp` subpath entry declares only `inject = ['llm']` for editor bridges without a `settings` service and reuses the main entry's `apply`.
- **Unified naming**: the plugin's own log prefixes, module comments and internal identifiers now consistently use `dsh-workbuddy-account`; upstream attribution, copyright and provenance notices are preserved.
- **DSH host range**: `engines.dsh` and every `dsh-*` peer/devDependency range widen to `>=0.1.7-rc.1 <0.5.0-0`, compatible with 0.4 completion events while still refusing the 0.5 line; the dev/test baseline remains this fork's 0.3.0-rc.1, and no local profile install or independent real-host verification on 0.4 was performed.
