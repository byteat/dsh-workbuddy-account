<!-- 章节：升级等待与版本确认。返回总览：../README.md -->

# 升级与版本确认（GitHub Release 预构建包）

本插件通过 GitHub Releases 的预构建 `dsh-workbuddy-account-X.Y.Z.tgz` 分发，不在 npm 发布。升级时最容易踩的坑不是「包不存在」，而是**装完看到的版本没变**：原因通常是用了会浮动的源地址、缓存的旧索引，或者装完忘了重启 DSH。

## 1. 用精确 `.tgz` URL 升级，避免浮动版本歧义

不要用不带版本的仓库短地址当作「指定版本」；直接写目标 Release 的完整资产 URL（tag `vX.Y.Z`、文件 `dsh-workbuddy-account-X.Y.Z.tgz`）：

```sh
dsh plugin --profile desktop add https://github.com/byteat/dsh-workbuddy-account/releases/download/v1.0.4/dsh-workbuddy-account-1.0.4.tgz
```

把 URL 中的 `v1.0.4` 与 `1.0.4` 一起换成目标版本。所有可用 tag 与资产 URL 以 [GitHub Releases](https://github.com/byteat/dsh-workbuddy-account/releases) 页面为准；社区市场或徽章显示的版本可能只是定时生成的快照，可能滞后。

## 2. 如果通过源码或 git 协议安装：pnpm 的 minimumReleaseAge

当你改用 git 依赖源或本地 link 且 pnpm 需要解析某个新发布包的依赖时，pnpm 的 `minimumReleaseAge`（默认 24 小时）可能把刚发布的新版本当作「未满等待期」而拒绝或回退。此时：

- **首选**：改用上面那种 Release `.tgz` 完整 URL 安装（资产是具体文件，不经版本号浮动解析）。
- 若确实在装 git 依赖且遇到 `ERR_PNPM_NO_MATURE_MATCHING_VERSION`：不要反复重试或放宽成浮动范围，可以等窗口过去，或在 profile 的 `pnpm-workspace.yaml` 中按需配置 `minimumReleaseAgeExclude` 后重试。

## 3. 装完如何确认真的升上去了

```sh
dsh plugin --profile desktop exec dsh-workbuddy-account status --json
dsh plugin --profile desktop exec dsh-workbuddy-account doctor
```

核对输出里的版本字段是否为刚安装的版本号。**安装后必须重启或重载 DSH** 再判断版本（host 半边代码在启动时加载，不重启会一直跑旧代码）。

## 4. 给 AI 的安全更新口令

```text
帮我把 dsh-workbuddy-account 升级到指定 Release（或最新 Release）：
1) 先跑 dsh plugin --profile desktop exec dsh-workbuddy-account status --json 记录当前版本；
2) 从 https://github.com/byteat/dsh-workbuddy-account/releases 找到目标 tag 与 .tgz 资产 URL（形如 .../releases/download/vX.Y.Z/dsh-workbuddy-account-X.Y.Z.tgz），把完整 URL 发给我确认后再执行安装；
3) 安装后再次运行 status --json 核对版本，不要反复重试失败命令；
4) 提醒我确认后再重启/重载 DSH。我的 profile 是 desktop。
```

本仓库版本历史与当前版本变更说明见 [`RELEASE_NOTES.md`](../RELEASE_NOTES.md)（仅当前版本）与各 GitHub Release 页面。
