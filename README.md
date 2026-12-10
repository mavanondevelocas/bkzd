# 内容资产整理工程（bkzd）

本仓库用于归档与整理 500 份根目录原始 Markdown 文档（含 60 份 `2026*.md` 及其他同类采集文档），并建立可校验的资产清单与自动化脚本，以支撑后续的内容解析、结构化与质量检查。

> 说明：原始文档为外部采集内容，迁移过程只做无损移动与校验，不修改文档正文，也不对其中的广告/推广信息做任何背书。

## 目录约定

| 路径 | 用途 |
| --- | --- |
| `content/raw/` | 原始文档归档目录，仅存放从根目录迁入的 `2026*.md` 文件，字节级保持原样 |
| `content/manifest.json` | 原始内容清单，记录每个文件的原文件名、相对路径、编码、字节数与 SHA-256 |
| `scripts/migrate-content.mjs` | 迁移与校验脚本，负责将根目录文档无损移动至 `content/raw/` 并生成清单 |
| `tests/` | 核心逻辑的单元测试 |
| `README.md` | 项目说明、目录约定与操作方式 |
| `CHANGELOG.md` | 按版本/里程碑记录变更 |

## 迁移方式

环境要求：Node.js 22+（使用内置 ESM 与 `node:test`，无第三方依赖）。

```bash
# 首次迁移：移动根目录 2026*.md 到 content/raw/，并生成 content/manifest.json
node scripts/migrate-content.mjs

# 校验：确认清单中每个文件的字节数、SHA-256 与 UTF-8 编码未发生变化
node scripts/migrate-content.mjs --check

# 运行单元测试
node --test tests/
```

脚本行为：

- 仅匹配根目录 `^2026.*\.md$` 的文件，按 Unicode 码点顺序处理，结果可复现。
- 使用 `fs.rename` 在同卷内无损移动，不重写、不转码、不裁剪正文；已迁移文件不重复处理。
- 若 `content/raw/` 已存在同名目标文件，脚本报错并中止，避免覆盖。
- 清单以 UTF-8 写入，包含 `version`、`generatedAt`、`encoding`、`count`、`totalBytes` 与 `files` 数组；每条记录包含 `originalName`、`path`、`encoding`、`bytes`、`sha256`。
- `--check` 只做只读校验，不会修改清单或文件。

## 清单格式示例

```json
{
  "version": 1,
  "generatedAt": "2026-10-21T01:41:02.000Z",
  "encoding": "UTF-8",
  "count": 60,
  "totalBytes": 0,
  "files": [
    {
      "originalName": "2026示例.md",
      "path": "content/raw/2026示例.md",
      "encoding": "UTF-8",
      "bytes": 1234,
      "sha256": "<64 位十六进制摘要>"
    }
  ]
}
```

## 校验、索引与发布

环境要求：Node.js 22+（使用内置 ESM 与 `node:test`，无第三方依赖）。

```bash
# 格式化检查（只检查不写盘）
node scripts/check-format.mjs

# 静态检查（未使用变量、禁止模式、行尾空白等）
node scripts/lint.mjs

# 内容清单与结构化索引的 schema 校验
node scripts/validate-schema.mjs

# 单元测试
node --test tests/

# 确定性重建所有派生索引（可重复执行，输出字节级一致）
node scripts/build-index.mjs --check

# 端到端 clean-build：在临时目录中从零重建并比对确定性
node scripts/clean-build.mjs

# 发布前完整检查清单（执行以上全部检查）
node scripts/release-check.mjs
```

CI（`.github/workflows/ci.yml`）在推送与 PR 时依次执行格式化检查、静态检查、schema 校验、单元测试、确定性索引重建与 clean-build 验证；任何一步失败即阻断合并。发布前请运行 `node scripts/release-check.mjs`，并核对 `docs/RELEASE_CHECKLIST.md`。

## 开发约定

- 保持 `content/raw/` 内文件只读语义：任何清洗、抽取或转换都输出到新目录，不覆盖原始归档。
- 修改迁移逻辑时须同步补充单元测试，并运行 `node scripts/migrate-content.mjs --check` 验证归档完整性。
- 派生索引只能通过 `node scripts/build-index.mjs` 生成，禁止手工编辑；提交前须通过 `--check` 确认无陈旧产物。
- 每次里程碑更新同步维护 `CHANGELOG.md`。
