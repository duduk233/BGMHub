# 公开范围与发布检查

[首页](../README.md) · [逐文件清单](../scripts/public-files.txt) · [安全与隐私](../SECURITY.md)

BGMHub 在同一仓库维护通用功能和适配器。实际曲库始终放在仓库外。使用 [MIT](../LICENSE) 授权贡献者有权许可的代码、文档和虚构示例；第三方名称仅用于说明兼容性。FFmpeg、Node.js 和 Python 由用户自行安装。

| 范围 | 发行包内容 |
|---|---|
| 通用实现 | 检索与分段校验、响度测量、基础词表、离线界面、Python 建库入口与 Node CLI |
| 适配器 | 普通音乐目录；千星 7.3 格式兼容代码、扩展词表、场景查询和使用说明 |
| 文档与验证 | 八步方法、去除原件链接的案例汇总、选曲 Skill、虚构样例、独立测试、CI 和发布脚本 |
| 宿主接入 | DSH 工具和 Web 卡片、千星 Skill、本地 MCP 服务及安装说明 |
| 不进入发行包 | 音乐、剪辑、第三方素材、真实曲目索引、标注与响度序列、个人导出记录、原始答卷、人评、会话信息、旧版存档、真实库回放快照及专用生产脚本 |

## 发行包

从项目根目录运行：

```sh
python -X utf8 scripts/check.py --tracked
python -X utf8 scripts/release.py
python -X utf8 scripts/check_package.py
```

`dist/` 下生成版本化 ZIP 和同名 `.sha256`。脚本仅收录清单中的相对路径，额外生成一份 `examples/demo.html`。文件按固定顺序、固定时间戳和 LF 换行写入。脚本在干净目录解压并重新运行公开检查，完成后才写入输出目录。脚本不创建远程仓库、不上传、不打 Git 标签。

发布前核对 `VERSION`、更新记录和 Git 标签。检查文件内容、示例截图和第三方权利。确认两次独立构建校验值一致后，将 ZIP、插件 TGZ、校验文件和从 ZIP 中提取的 `examples/demo.html`（命名为 `BGMHub-demo.html`）一同附到 Release。清单只能控制文件路径，无法替代内容审查。

### 通过域名分发 Skill

`python -X utf8 scripts/skill_site.py dist/skill-site` 在新目录中生成 `SKILL.md` 和 `.well-known/agent-skills/index.json`（Agent Skills Discovery 0.2.0）。索引记录 Markdown 的 SHA-256，部署时保留隐藏目录和 LF 换行。确认 `SKILL.md` 固定的 npm 版本已可用，再把两份文件部署到 `https://bgm.070077.xyz/` 根目录。用 `npx skills add https://bgm.070077.xyz --list` 确认发现，再在空项目安装并试跑示例。

### 发布到 npm

1. npm Trusted Publisher 指向 `duduk233/BGMHub` 的 `publish.yml`，允许 `npm publish`，环境名留空。无需在仓库保存 npm 令牌，也无需单独授权 `npm dist-tag`。
2. 等待 `main` 目标提交的跨平台 CI 通过。创建 `v主版本.次版本.补丁版本` 的 GitHub Release 草稿，核对目标提交并上传上述资产。发布正式 Release 后，[发布工作流](../.github/workflows/publish.yml)自动运行。普通提交、单独推标签、草稿和预发布不会发布 npm 包。
3. 只读任务检查提交是否属于 `main`、标签与版本是否一致，重跑测试。若附有 TGZ，`check_package.py --artifact 路径.tgz` 会按清单逐文件比对标签源码、验证插件入口并启动包内的 MCP；没有 TGZ 时从标签构建。只有发布任务有 OIDC 权限。它核对 SHA-256 后上传同一份 TGZ，生成 npm 来源证明。
4. 在 [Actions](https://github.com/duduk233/BGMHub/actions/workflows/publish.yml) 查看结果。npm 可能还需要几分钟处理。核对 `latest`、`dist.integrity`、`dist.attestations` 和 GitHub Release 的 TGZ 摘要。若授权配置有误，修正后重跑失败任务；若版本已存在，先核验已发布内容，不能覆盖旧版本。

### 验证桌面版插件发现

发布后用桌面版相同的 `pnpm view` 字段分别检查 npm 和镜像。裸包名与指定版本都应返回本次版本和 `dsh.bundle.patch`：

```sh
pnpm view dsh-plugin-bgmhub-miliastra name version description engines peerDependencies dsh --json --registry=https://registry.npmjs.org/
pnpm view dsh-plugin-bgmhub-miliastra name version description engines peerDependencies dsh --json --registry=https://registry.npmmirror.com/
```

若返回 `0.0.0-stage`，先核实 npm 正式版本，再检查镜像同步和缓存。同步成功后仍需复验上述命令。最后在干净的宿主配置中安装并调用四个工具。[安装指南](../integrations/README.md)提供固定版本和 TGZ 地址。

## 公开验证与维护者验证

公开测试覆盖虚构曲库的候选区间、未知处理、证据恢复、接缝、目录缓存及适配器。真实曲库回放由持有授权数据的维护者在独立环境执行。首个版本在三个历史索引、两种排序下对照 122 组查询和 21,540 条候选，包含顺序、未舍入分数和完整依据。这是兼容性记录，无法据此推断新曲库的实际听感准确率。
