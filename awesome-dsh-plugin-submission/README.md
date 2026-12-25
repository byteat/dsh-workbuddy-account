# 市场收录目录（Awesome DSH Plugin Submission）

本目录存放本项目的注册表条目**本地镜像**（`byteat__dsh-workbuddy-account.yml`）与维护说明。若向 [Awesome DSH Plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) 注册表提交或更新条目，正式数据在对方仓库的 `data/plugins/` 里；外部当前是否已收录以外部仓库实时状态为准，本目录不写死外部状态。上游 `dingminhua/dsh-connect-workbuddy` 若另有条目由其维护者维护，与本 fork 条目互不替代。

## 本地镜像字段与同步约束

- `url`：本仓库地址 `https://github.com/byteat/dsh-workbuddy-account`；`name`：`byteat/dsh-workbuddy-account`；`category`：`model`。
- `icon`：指向本仓库 GitHub 托管的 `icons/dsh-workbuddy-account-128.png`（位图；不指向不存在的 64px 图标）。
- `tarball`：指向本仓库 GitHub Release 的预构建包，形如 `https://github.com/byteat/dsh-workbuddy-account/releases/download/vX.Y.Z/dsh-workbuddy-account-X.Y.Z.tgz`。本项目不在 npm 发布，因此**必须用 `tarball`** 给使用者提供可安装的 Release 包地址；每次发版同步改为新版本的 Release 资产 URL。
- `description.en` / `description.zh`：必须与 `locale/en.json` 的 `meta.description`、`locale/zh.json` 的 `meta.description` 一致（`tests/locale-meta.spec.ts` 硬断言）。`package.json` 的 `description` 保持中文且与英文 description 不同。改一处描述就同步核对这几处。
- `screenshots.json`：截图声明在本仓库根目录的 [`screenshots.json`](../screenshots.json)，由本仓库维护（4 张正式界面截图，均须过 PII 核对）。

## 向外部注册表提 PR 的步骤（仅确需更新外部条目时）

1. 先在本仓库改好 `byteat__dsh-workbuddy-account.yml` 并跑 `node node_modules/vitest/vitest.mjs run tests/locale-meta.spec.ts` 确认一致。
2. 在 fork 的注册表仓库里，从同步了对方 main 的分支只改 `data/plugins/byteat__dsh-workbuddy-account.yml` 这一个文件。
3. 对方仓库的 `README.md` / `README.zh.md` 由**对方仓库自己的脚本**生成（在对方仓库目录按对方 `contributing.md` 执行其 `npm ci` 与 `scripts/generate-readme.mjs`；本仓库没有 `generate-readme.mjs`，不要在本仓库执行）。按对方 CI 规则决定是否需提交再生成文件，绝不手工编辑对方 README 正文。
4. 推分支开 PR，只改本 fork 自己的条目文件；外部 PR 编号与合并状态由外部实时记录，不在本 README 固化旧编号当作当前状态。
