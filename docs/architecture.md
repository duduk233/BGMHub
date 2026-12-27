# 模块与适配器

[首页](../README.md) · [数据格式](../playbook/formats.md) · [贡献指南](../CONTRIBUTING.md)

```text
音乐目录 + 可选标注 → libraries/local/catalog.py → 索引 JSON
                        ↑ core/audio.py            ├→ find.js → 查询、依据、接缝
其他格式的索引 → libraries/<名称>/adapter.js         └→ web/render.py → 离线 HTML
                                      两个入口共用 core/search.js
```

| 模块 | 契约 |
|---|---|
| [core/search.js](../core/search.js) | `prepare(doc)` 创建独立查询实例。`explain` 返回候选与筛除诊断，`describe` 还原证据，`join` 比较相邻区间。只读索引，无文件或网络访问。 |
| [core/audio.py](../core/audio.py) | 从本地 FFmpeg 读取时长和 R128 M。每 100 ms 存一个以时间格结束点计时的值，单位为 0.1 LUFS；前 3 格和非有限值为 `null`。 |
| [core/annotation.py](../core/annotation.py) | 独立的分块、匿名 WAV 和完整答卷校验工具。目录导入接受部分标注，正式盲标回收有更严格的要求。 |
| [web/](../web/) | 模板、样式和交互；打包时将受信任的适配代码、许可证与转义后的数据写入单个 HTML。`scene_links.js` 负责表单、定位和证据恢复。 |
| [libraries/](../libraries/) | 曲库标识、来源字段、时间映射、标签扩展与界面定制。普通目录和千星兼容适配分开维护。 |
| [skills/bgmhub/](../skills/bgmhub/SKILL.md) | 用当前库的 `--schema` 翻译需求，调用本地 CLI。引擎不处理自由文本意图。 |
| [web/transport.js](../web/transport.js) | 控制单个试听区间的加载、拖动、暂停、结束与释放。界面只处理片内毫秒，媒体元素使用原曲时间。 |
| [web/sequence.js](../web/sequence.js) | 整段在线预览。按已配置的曲库和曲目 ID 选择媒体源，用当前曲目的时钟换算演出时间，预载下一首，在接缝处控制两路音量。 |
| [web/timeline.js](../web/timeline.js) | 跨曲编辑、分段音量、试听和 WAV 下载。复用 `integrations/stitch.js` 生成方案，`#mix=` 可选带有按阶段顺序记录的整数百分比 `gains` 和布尔值 `normalize`。默认通过原生播放器串播，调音后 [Web Audio 播放器](../web/sequence.js) 和 WAV 编码器复用同一组浮点选段及峰值系数。混音代码由构建器从 [DSH 客户端](../integrations/client.js) 提取。 |
| [integrations/](../integrations/) | DSH 与 MCP 通过 `miliastra.js` 共用校验和查询。`stitch.js` 生成时间线，`render.js` 只通过本地命令行运行。 |

## 1.x 兼容范围

遵循语义化版本。1.x 保持 `bgmhub_schema`、`bgmhub_search`、`bgmhub_segments` 和 `bgmhub_stitch` 的现有参数及结果字段，保留 `plan`、`render` 的命令行用法和 `#clip=ID,起点,终点` 链接。调用方应允许新增可选字段。排序、文案和曲库可单独更新；需要复现时同时记录软件版本和曲库版本。

`bgmhub-stitch-1` 沿用 0.3.0 的方案格式，时间均为整数毫秒。`clips` 按演出顺序连续覆盖 `[0, duration_ms)`，`timeline_start_ms`、`timeline_end_ms` 表示演出时间，`start_ms`、`end_ms` 表示原曲时间。除末段外，原曲长度等于演出时长加 `crossfade_ms`。`joins` 的 `at_ms` 指下一段开始时间。缺失响度用 `null` 表示。导出端只读取时间与数字曲目 ID，忽略描述、URL 和调音建议。

## 接入新曲库

1. **优先使用目录导入。** 文件名加 `.bgm.json` 提供局部标注，`--spec` 指定自定义词表。只换词表不需要写 JS。
2. **已有索引时**，对照[最小示例](../examples/library.json)提供 `info`、`fields`、`spec`、`tracks`。`info` 应能区分数据版本。ID 要唯一，全部使用字符串或全部使用安全整数。时间用整数毫秒，左闭右开。轨道含 `duration_ms` 和按时间升序、互不重叠的 `segments`；每段的 `values` 字符顺序严格对应 `fields`。响度、专辑和复听信息可选。缺失区间保持未知。
3. **旧格式需要转换时**，在 `libraries/<名称>/adapter.js` 提供 `prepare(doc)`，参考[兼容实现](../libraries/miliastra/adapter.js)。Node 导出模块，浏览器脚本暴露 `BgmSearch`。统一用 `api.idOf` 读取曲目和候选 ID。命令 `node find.js --profile 名称 索引.json --schema` 检查字段与权限。
4. **需要离线页时**，在该目录提供 `view.js`，定义 `libraryView(doc, examples, prefix)`，返回 `name` 及可选的 `audio(track)`、`shortcuts`、`actions` 等。省略 `audio` 时只显示时间和依据。调用 `web.render.render(doc, profile_dir, examples, audio_prefix='./')`，返回索引字符串和 HTML。只传项目内审查过的适配器路径。
5. **验收**：同一查询在 CLI 与页面中应产生相同的片段和顺序。测试并列、缺口、精确起点、重复 ID、拒绝篡改、无响度及跨段转折。不要把曲库名称、曲目数量或外部 ID 写入共享引擎。

## 排序与回放

候选起点来自曲首尾、分段边界、覆盖阈值交点，以及查询启用的转折窗或局部峰。每阶段等权，主导按 1、次要按 0.6 计时；情绪优先时，阶段得分为 `(2 × 情绪氛围均分 + 原阶段均分) / 3`，转折检查两侧各最多 3 秒。未知只表示证据不足。必须项待判的候选排在明确达标者之后，同分按 ID、起点排序。

离线选曲页导出的依据包含归一化查询、库版本和候选详情。重新载入时先按当前库复算，再对照完整候选。该流程可检查结果一致性，不能认证文件作者。公开站点只提供分享链接和拼接 WAV。详见[检索规则](../playbook/steps/07-retrieval.md)。
