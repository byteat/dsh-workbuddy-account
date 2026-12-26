# 修复账号工具弹窗错位与导出下载，国内版改为网页登录 / Fix account-tool dialog misalignment and export download; domestic build now says web sign-in

## 中文

- **账号工具行不再错位**：导出/导入与登录弹窗改为按钮行下方的整宽块；打开、关闭、成功、失败或取消都不会挤压、推走同排的网页登录、导出、导入按钮，关闭后恢复原位置与尺寸。
- **取消登录立即复位**：点击取消回到空闲状态，清除等待或取消的残留文案并停止轮询；关闭成功或失败的结果弹窗同样清除状态，不留错位。
- **导出与导入真正可用**：导出确认会生成包含全部账号与设置的 JSON 并触发浏览器下载，结果在弹窗内显示；导入选择文件后在弹窗内预览、确认，完成或失败的结果同样留在弹窗内，关闭即恢复工具行。
- **国内版改为「网页登录」**：登录按钮、标题、相关提示、签到面板脚注与文档统一改为「网页登录」（英文为 web sign-in）；流程仍是在浏览器打开授权页，未改动 OAuth 协议。

## English

- **Account-tool row no longer shifts**: export/import and sign-in dialogs now render as full-width blocks below the button row. Opening, closing, succeeding, failing or cancelling never squeezes or pushes the web sign-in / export / import buttons, and closing restores the original positions and sizes.
- **Cancel resets immediately**: cancelling sign-in returns to idle, removes waiting/cancelled residual copy and stops polling; closing a success or failure dialog also clears state so nothing stays misaligned.
- **Export and import actually work**: confirming export builds the JSON with all accounts and settings and triggers a browser download, with the result shown inside the dialog; after choosing a file, import previews and confirms inside the dialog, and success or failure stays there until closed, when the toolbar returns to rest.
- **Domestic build says web sign-in**: the button, title, related hints, check-in footer note and docs now say 「网页登录」 (web sign-in in English); the flow still opens the authorization page in a browser and the OAuth protocol is unchanged.
