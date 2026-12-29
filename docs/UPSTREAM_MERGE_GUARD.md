# 上游并入禁区与历史踩坑

并入 `dingminhua/dsh-connect-workbuddy` 之前先读本表。表中每一项都是本 fork 真踩过的坑，附提交依据与现行防护。

| 踩坑 | 依据 | 原因 | 现行防护 | 并入禁区 |
| --- | --- | --- | --- | --- |
| 会话路由 403 / 409 | `2f12618` revert、`187c182`、`d786554`、`34bd1b0` | 1.5.0 上游移植把路由异常静默吞成 403，宿主显示为「API 密钥无效」；DSH 0.3 会话查找未兼容 | 双路查 `ctx.get('sessions')` / `ctx.sessions`；异常不吞；无可用账号返回 409 + 可操作提示、fail-closed | `src/index.ts` 会话段、`src/session-*` |
| 国内 0 点自动签到 / 跨区联动 | `d786554`、`6a6ff68` | 一区到期带动另一区立即签到；旧状态残留 `checkinHour=0`；设置对齐失败仍 tick | 两区各自 ±30 分钟窗口；`alignSharedCheckinSettings` 在启动/sync/arm/tick 前；对齐失败用 `alignedRegionTick` 跳过本轮 | `global-checkin.ts`、`checkin-tick.ts`、`index.ts` 签到调度 |
| 反代部署卡片路由全量 403 | `824f101` | 反代下 `req.socket.localAddress` 恒为回环地址，原样转发的 Host/Origin 过不了闸门 | `trustedHosts` 默认关闭，每次现读、逐条校验 authority | `web-status.ts` 的 `requireLoopback`、`index.ts` 的 `trustedHosts` |
| dshmarket `held: author` | PR #27104、`fkysly` 评论 8128984000 | 删掉条目披露，但 `engines.dsh` 覆盖 `<0.2.3` 且 `ctx.webServer.register(entry)` 未接入 `connection.admit` / `requestRejection` | `engines.dsh` 下限不动；市场条目 `data/plugins/*.yml` 保留两语披露；本仓库 submission yml 与 locale 一致，受 `locale-meta.spec` 约束 | `package.json` 宿主范围、submission yml 描述、市场条目披露句 |
| `model.badge` 被静默丢弃 | `a56bcd5` revert（5.20.17） | `registerModelDiscovery` 契约 `LlmDiscoveredModel` 无 badge 字段 | 促销走本地 `promos` 与自有解析 | `src/adapter.ts` 的 badge 注册字段 |
| 模型名加 id 后缀 | `abefad2` revert | 真实选择器显示长到截断、每行撑长、更难读 | 同名行维持「原名 + 积分倍率」 | 模型 picker 文案 |
| PR #104 合并回滚 | `39fcb80` | 提交原文未写理由，不推测 | 该 PR 涉及改动不套用 | 对应文件 |

## 并入核对

1. 只并适合当前改动的小修复，不整体 merge `upstream/main`。
2. 上表禁区任一命中则不并，不靠事后修补。
3. 并入后跑 `pnpm run check`：双 tsc → build → `check:pii` → 全量 vitest 0 failed。
4. 核对 `package.json` 宿主范围未变、市场条目披露句仍在、发行说明只写当前版本。
