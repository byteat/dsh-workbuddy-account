# 发版流程（GitHub Release 预构建 `.tgz`）

本仓库（`byteat/dsh-workbuddy-account`）**不通过 npm 发布**：分发渠道只有公开 Git 仓库与 GitHub Release 的预构建安装包 `dsh-workbuddy-account-<version>.tgz`。本机与用户的 DSH profile 通过该 `.tgz` 的 Release 下载 URL 安装。

## 1. 发版前的硬规则

- **先取得用户明确确认再发版**：版本号、是否更新本机 profile 都先由用户拍板；未确认不发 tag、不建 Release。
- 普通 commit + push 到 `main`；**禁止 `git push --force`**，禁止覆盖已有 tag。
- **保留全部历史 Release 与历史 tag**，不清理、不删除旧版本。
- `package.json` 的 `author` 保持 `byteat`、`license` 保持 `MIT`。`LICENSE` 的三行 Copyright 与来源归属说明、`THIRD_PARTY_NOTICES.md` 的归属表不得删改丢失误署名（上游 `dsh-connect-workbuddy` 的 `LaoDing`、`workbuddy-global-checkin` 贡献者、本 fork `byteat`）。
- CI（`.github/workflows/ci.yml`）只在 push 到 `main` 或 PR 时跑测试与 `check:pii`，`permissions: contents: read`，不会自动发布 tag、npm 或 Release；发布动作全由本流程手动执行。

## 2. 发版前检查（按顺序执行，一项不过不发版）

### 2.1 工作树与版权核对

```bash
git status --short --branch
git fetch origin main
git rev-parse HEAD origin/main
```

确认工作树干净、`HEAD` 与 `origin/main` 一致（或先普通合并/变基到最新，禁 force），并核对 `LICENSE` 三行版权行与 `THIRD_PARTY_NOTICES.md` 归属表完整。

### 2.2 平台核对

核对 `docs/WINDOWS.md` 平台登记表：本次改动若触碰 Windows/macOS/Linux 分支路径、进程句柄或凭据路径，按登记表口径确认证据等级，不夸大未实测平台的能力。CI 测试矩阵包含 `ubuntu-latest` 与 `windows-latest`。

若本次含上游 `dingminhua/dsh-connect-workbuddy` 并入，先按 `docs/UPSTREAM_MERGE_GUARD.md` 逐条核对禁区与现行防护，禁区命中则不并。

### 2.3 宿主范围核对

核对 `package.json` `peerDependencies.dsh` 与 `engines.dsh` 的上界是 `<0.5.0-0` 而不是 `<0.5.0`：`-0` 预发布后缀让 `0.4.0-alpha.1` / `0.4.0-rc.1` 这类预发布宿主也在范围内、同时拒绝正式版 `0.5.0`；删掉 `-0` 会把预发布宿主一起排除。`pnpm-workspace.yaml` 的 overrides 与 lockfile 同步，不漂移。

### 2.4 宿主与平台测试字符串自检

```bash
node node_modules/vitest/vitest.mjs run tests/dsh-line.spec.ts tests/platform-standing.spec.ts tests/privacy-gate.spec.ts
```

上述测试核对 `README.md`（`受支持的宿主范围`）、`README.en.md`（`Supported host range`）、本文件（`宿主范围核对`、`平台核对`）与 `docs/WINDOWS.md` 的约定没有漂移。

### 2.5 升版本号与文档同步

1. `package.json` 的 `version` 递增（默认补丁号 +1，或用户指定版本号）。不改依赖版本，不动 `pnpm-lock.yaml`。
2. 同步安装链接中的 `vX.Y.Z` 与 `<version>.tgz`：
   - `README.md`、`README.en.md`
   - `docs/README/07-安装.md`
   - `awesome-dsh-plugin-submission/byteat__dsh-workbuddy-account.yml` 的 `tarball`
3. `RELEASE_NOTES.md` **只写当前版本**，中英对照（`## 中文` 与 `## English`），首行形如 `# 中文一句话 / English one-liner`，**不带版本号**（版本号只出现在 Release 标题里）。不堆历史版本段落，**不要 `--generate-notes`** 生成提交列表来充当正文，也不要把历史变更列表复制进正文。
4. 若 `description` 或 `meta` 变动，保持 `locale/en.json`、`locale/zh.json` 与 `awesome-dsh-plugin-submission/byteat__dsh-workbuddy-account.yml` 三处同步（`locale-meta.spec.ts` 会校验）。

### 2.6 跑完整门禁与全新构建

在本机跑门禁时若遇到 pnpm 预执行 install 或签名 node 的原生绑定限制，用已验证的 node 直接调 `tsc`/`vitest` 或带 `--config.verifyDepsBeforeRun=false` 并设 `npm_config_verify_deps_before_run=false`，但步骤一项不能省：

```bash
pnpm run check
```

它依次跑通 `typecheck`（双 `tsc`）→ `build`（`tsdown` + `verify-entry-artifacts.mjs`，全新构建 `lib/`）→ `check:pii` → 全量 `vitest run`（要求 0 failed）。确认 `lib/` 共享 chunk 里的 `WORKBUDDY_ACCOUNT_VERSION` 已是新版本号。

### 2.7 隐私核对（发布门禁，不得跳过）

完整规则以 `docs/PRIVACY.md` 为权威：

```bash
node scripts/check-pii.mjs
```

必须输出 `check-pii: clean` 且退出码为 0。注释、`JSDoc`、测试夹具、文档、截图、提交信息与 Release 正文都不允许出现真实手机号（用 `1XX****XXXX`）、昵称（用 `账号A`）、uin/uid（用 `100000000001`）、邮箱（用 `someone@example.com`）或真实本机用户名路径。截图里的像素由人工核对，`check-pii` 看不见像素；`.tgz` 分发包和公开 git 历史一旦发布即永久公开。

## 3. 打包与提交推送

### 3.1 `pnpm pack` 打 `.tgz`

把包输出到仓库外的临时目录（不要把 `.tgz` 提交进 git）：

```bash
mkdir -p /tmp/wb-pack
pnpm --config.verifyDepsBeforeRun=false pack --pack-destination /tmp/wb-pack
```

`prepack` 会再跑一次 `pnpm run build && node scripts/check-pii.mjs`。生成文件必须严格名为 `dsh-workbuddy-account-<version>.tgz`。解包核对：

- 解压后 `node scripts/verify-entry-artifacts.mjs <解压出的 package 目录>` 6 个入口全部 `ok`。
- 包内 `package.json` 的 `version` 与本次版本一致；`files` 白名单里的每个条目在包内真实存在；包内没有测试、临时文件或旧变更日志文件。
- `shasum -a 256` 记下本地 `.tgz` 哈希。

### 3.2 普通 commit + push

```bash
git add package.json README.md README.en.md RELEASE_NOTES.md docs/README/07-安装.md awesome-dsh-plugin-submission/byteat__dsh-workbuddy-account.yml
git commit -m "chore: 发布 vX.Y.Z（一句话主题）"
git push origin main
```

提交信息用中文，只含上面 6 类同步文件，不带 `.tgz` 或临时脚本。

## 4. 轻量 tag 与创建 GitHub Release

先确认 tag 不存在、GitHub CLI 已登录当前 GitHub 账号（本 fork 为 `byteat`）：

```bash
gh auth status
git ls-remote --tags origin refs/tags/vX.Y.Z
```

上面第二条命令必须无输出（若已有同名 tag，停下来找用户确认，绝不覆盖）。本仓库惯例使用**轻量 tag**（与 `v1.0.3`、`v1.0.4` 一致）：

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

随后**创建 GitHub Release**：

```bash
gh release create vX.Y.Z /绝对路径/dsh-workbuddy-account-X.Y.Z.tgz \
  --repo byteat/dsh-workbuddy-account \
  --verify-tag \
  --title "vX.Y.Z" \
  --notes-file RELEASE_NOTES.md
```

约定：
- Release 标题**只写版本号** `vX.Y.Z`（不带说明）；版本号后的说明只放在正文一级标题里，正文首行形如 `# 中文一句话 / English one-liner`（不带版本号），与 `RELEASE_NOTES.md` H1 一致；正文用 `--notes-file` 传 `RELEASE_NOTES.md`（只写当前版本、中英对照），明确不要用 `--generate-notes`。
- 必须上传 `.tgz` 构建产物作为资产（不要像旧上游流程那样「不附产物」），`--verify-tag` 保证 tag 已存在。

## 5. 发布后核对（保存证据）

```bash
gh release view vX.Y.Z --repo byteat/dsh-workbuddy-account --json tagName,name,isDraft,isPrerelease,assets,url
gh release download vX.Y.Z --repo byteat/dsh-workbuddy-account --pattern "dsh-workbuddy-account-X.Y.Z.tgz" --dir /tmp/wb-dl
shasum -a 256 /tmp/wb-pack/dsh-workbuddy-account-X.Y.Z.tgz /tmp/wb-dl/dsh-workbuddy-account-X.Y.Z.tgz
git ls-remote origin refs/tags/vX.Y.Z
gh release list --repo byteat/dsh-workbuddy-account --limit 5
```

核对项：
- `isDraft=false`、`isPrerelease=false`，资产 `state=uploaded` 且大小与本地一致。
- 线上复下 `.tgz` 的 sha256 与本地**完全相同**；再解包确认包内版本与 `lib/` 版本常量正确。
- 远端 `refs/tags/vX.Y.Z` 指向本次 release commit；历史 Release 仍在列表里。
- 核对完成后删除 `/tmp` 下的 `.tgz`、解包目录和临时脚本，确认 `git status --short` 为空。

## 6. 本机 profile 更新（仅用户明确选择更新时）

只有用户在发版前确认里同意更新本机时才执行；否则 profile 继续跑旧版本。升级 `dsh-workbuddy-account` 到刚发布的 `.tgz` URL 后需要重启/重载 DSH 生效，重启前提示用户应用会短暂中断。升级后插件首次扫描会自动清理金库里残留的旧 `desktop` 条目。
