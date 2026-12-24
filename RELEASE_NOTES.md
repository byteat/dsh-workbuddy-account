# 5.46.0 — 修复只读凭据下账号池批量按钮静默无动作 / Fix silent batch buttons under read-only credentials

## 中文

- 修复上游 issue [#501](https://github.com/dingminhua/dsh-connect-workbuddy/issues/501)：勾选账号全为 `desktop`/`import` 只读凭据时，「兑换勾选的账号」「点亮勾选的账号」「测试勾选的账号」点击后转一下就恢复、无日志无提示的问题。
- 只读保护不变，补足可见反馈：
  - `testAllAccounts` 对 `skipped` 行也调用 `onRow`，NDJSON 流逐账号输出「已跳过：桌面/导入凭据只读，请在 WorkBuddy 客户端操作或改用插件 OAuth」（`row.probeSkipped`）；
  - 手动 `growthRun` 不再过滤掉只读账号，而是返回显式 `skipped` 行并附跳过原因；这些账号**不**计入 growth 状态的 settled 集合，后续改用插件 OAuth 登录仍会被尝试；
  - 客户端日志对只读跳过行显示具体原因（`row.poolLogReadonlySkipped`），空批次且有勾选账号时显示 `row.poolLogEmptyBatch`；
  - 「重新检测账号」在账号列表无变化时显示 `row.rescanNoChange`，不再毫无反馈。
- 同步更新 `README.md` / `README.en.md` / `docs/README/07-安装.md` / dshmarket 条目与 GitHub About；基础功能仍为 v5.45.0 的单入口签到风格界面、国际版全账号每日自动签到及 WorkBuddy 模型与账号池管理。详见 [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md)。

## English

- Fixes upstream issue [#501](https://github.com/dingminhua/dsh-connect-workbuddy/issues/501): when all checked pool accounts use read-only `desktop`/`import` credentials, "Redeem selected", "Activate selected" and "Test selected" briefly spun and then did nothing with no log or explanation.
- The read-only protection is unchanged; visible feedback is added:
  - `testAllAccounts` calls `onRow` for `skipped` rows too, so the NDJSON stream reports each account as "Skipped: desktop/import credentials are read-only; use the WorkBuddy app or plugin OAuth" (`row.probeSkipped`);
  - Manual `growthRun` no longer filters read-only accounts out; it returns explicit `skipped` rows with the reason. Those ids are **not** folded into the growth state's settled set, so a later plugin OAuth sign-in is still tried;
  - The client logs the specific reason for read-only skips (`row.poolLogReadonlySkipped`) and an explicit warning for an empty batch with checked members (`row.poolLogEmptyBatch`);
  - "Detect accounts again" now shows `row.rescanNoChange` when the account list is unchanged.
- Updated `README.md` / `README.en.md` / `docs/README/07-安装.md`, the dshmarket entry and the GitHub About text. Built on v5.45.0's single-entry check-in-style UI, international daily check-in for all accounts, and WorkBuddy model/account-pool management. See [docs/GLOBAL-CHECKIN.md](docs/GLOBAL-CHECKIN.md).
