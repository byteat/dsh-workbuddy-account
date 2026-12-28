# 跳过原因如实显示 / Show the actual reason for skipped probes

## 中文

- 修复「已跳过」一律套用桌面/导入只读长提示的问题：活动记录与模型行现按 Host 返回的 `result.message` 分流——国内池冷却守卫显示「国内池冷却或等待对话恢复，已跳过本次测试。」；桌面/导入只读凭据显示指向「网页登录」的本地化指引；无具体消息时显示中性「已跳过」。
- 流式与整批两种测试返回、活动记录与模型行口径一致，不再把英文只读原文或只读指引拼到冷却跳过上；删除旧账号、重新网页登录后的新跳过记录如实反映原因（历史累积日志不随删号清除）。

## English

- Fix skipped probes always showing the desktop/import read-only guidance: the activity log and model rows now follow the Host's `result.message` — the domestic cooldown guard shows its own reason, read-only desktop/import credentials show the localized "Sign in on the web" guidance, and an unspecified skip shows a neutral "Skipped".
- Both streamed and whole-batch test answers use the same wording in the activity log and model rows; raw English read-only text is never appended to a cooldown skip. New skip entries after deleting an old account and signing in again report their actual reason (accumulated history logs are not cleared by account removal).
