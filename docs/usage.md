# 建库、检索与复核

[首页](../README.md) · [自然语言选曲 Skill](../skills/bgmhub/SKILL.md) · [从零建立标注流程](../playbook/README.md) · [千星适配器](../libraries/miliastra/README.md)

## 普通音乐目录

需要 Python 3.10+ 和包含 `ebur128`、`ametadata` 的 FFmpeg（PATH 或 `FFMPEG` 环境变量指定可执行文件）。下文从包含 `find.js` 的项目根目录运行。macOS、Linux 可将 `python` 改为 `python3`。

```powershell
python -X utf8 index_local.py 'D:\Music'
```

递归读取 WAV、MP3、FLAC、Ogg、Opus、M4A、AAC 和 WebM，在输入目录生成 `bgmhub.json` 和 `bgmhub.html`，浏览器打开后者。播放格式由浏览器决定。页面引用音频相对路径，不修改音频。再次建库会更新这两个生成文件，按文件哈希复用响度。请勿把私人曲库及标注提交到源码仓库。

只有音频时可按文件名、目录、时长、首尾响度和峰值检索。情绪、音色等听感依赖实际标注。可给 `example.wav` 增加同目录文件 `example.wav.bgm.json`，然后重新建库。以下仅示范数据格式：

```json
{
  "id": "cue-A",
  "title": "示例",
  "source": {"category": "对白", "album": "演示"},
  "segments": [
    {"start_ms": 0, "end_ms": 10000, "values": {"emotion.紧张": 2, "emotion.平静": 0}},
    {"start_ms": 10000, "end_ms": 18000, "values": {"emotion.紧张": 0, "emotion.平静": 2}}
  ]
}
```

时间为整数毫秒，左闭右开，分段按时间排列且不可重叠。`0/1/2` 表示无、次要、主导；能量为低、中、高。`?`、缺失字段和未标注的时间均按未知处理。可附 `evidence` 记录每段听感依据。建议在顶层附音源 `sha256` 以阻止同名换曲后沿用旧标注。未指定 `id` 时按相对路径生成，重命名会改变 ID。

默认使用 [34 个通用字段](../core/tags.json)。`--spec 自定义词表.json` 可以替换词表。每个标签有唯一 `id`，可选 `aliases`、`group`、`definition`、`emotional`、`preferenceOnly`。`use: "energy"` 指定唯一能量字段，`use: "timbre"` 参与音色比较。标签简称与别名必须唯一。新增同格式曲库无需改代码。

## 按目录切换曲库

每个目录单独建库，使用同一份目录名列表，在页面顶部切换。只填写同级目录名，包含当前目录。每次只加载所选目录中的曲目和词表。不要直接对两个目录的共同父级建库。

```sh
python3 index_local.py "Music/预告片" --collections "预告片" "场景音乐"
python3 index_local.py "Music/场景音乐" --collections "预告片" "场景音乐"
```

专辑按版本检索时，在词表中声明 `"sourceFields":["category","album","version"]`，并在每首标注的 `source` 中填写文本版本号，如 `"version":"2.0"`。页面按数字顺序列出版本，可在 `alias` 填写版本别名。双语专辑可在 `source` 中提供 `zh` 和 `en` 分行展示，保留完整 `title` 用于文本搜索。

在[原神 PV 播放器](https://bgm.070077.xyz/pv/#mix=rescue)里，「全部版本」可跨曲拼接，选择某个版本后可在同一首里拼接。展开「备选片段」可以只换一幕，复制链接会保留版本、淡化时长和换入的选段。连续原曲仍可单独选择。

为版本专辑构建同类试听页时，使用 `libraries/local` 适配器、`info.format="genshin-pv-web-1"` 和 `web.render.render(..., timeline=True, audio_prefix=...)`。该模式按 `source.version` 定位授权目录中的 OGG 文件，支持串联试听和链接分享。普通目录建库不会自动开启拼接。

独立抽查的判断可保存在标注文件的 `repeats` 数组，格式与 `segments` 一致。两组分别检查时间范围，首遍计入评分，独立复听用于显示差异和核对硬条件。

## 命令行查询

Node.js 22+ 读取 UTF-8 JSON 文件，查询参数传 `-` 时读取标准输入。命令行与网页共用同一检索引擎。

```powershell
node find.js 'D:\Music\bgmhub.json' --schema
node find.js 'D:\Music\bgmhub.json' examples/query.json
```

`query.json` 示例：

```json
{"ranking":"emotion","phases":[{"ms":10000,"prefer":["紧张"]},{"ms":8000,"prefer":["平静"]}],"limit":5}
```

`must` 每项需覆盖本阶段至少 80%，未知或复听分歧可能改变结论时标记待判。`exclude` 有阳性记录就排除。`prefer` 只参与排序。`ranking` 省略时沿用综合排序。`query` 搜 ID、曲名或专辑；指定 `at_ms` 时要求完整 ID。转折和共同音色来自标注；接缝响度供复听，未自动调音。

自然语言需求由加载 Skill 的助手翻译成查询。网页搜索框用于曲名、ID 和专辑。以下命令的标准输出均为 UTF-8 JSON：

```powershell
node find.js examples/library.json --schema
node find.js examples/library.json examples/query.json --record 1 --out left.json
node find.js examples/library.json examples/query.json --record 2 --out right.json
node find.js examples/library.json --join left.json right.json
```

`--schema` 列出当前库支持的条件。`--record 1` 生成首选的网页依据，按网页规则扩展候选数量并重新核验排名。页面最多支持六阶段、每段一小时、每曲 1/2/3/8 段，来源可按曲库声明筛选分类和版本。`--join` 读取同一曲库的两份网页依据并重新核对，返回接缝两侧响度、后减前的差值和共同音色。

示例的 `delta_lu` 是 `null`，因为没有实际响度测量；真实曲库中它表示后段减前段，正数表示后段更响。两侧各取最多 1 秒。`--out` 写入 UTF-8 新文件，已有同名文件时拒绝覆盖。普通查询输出包含多条候选，网页只接受 `--record` 或页面「导出依据」生成的单条记录。

## 在网页中核对

1. 选择时长，按需要添加阶段。用「偏好」试选，对明确要求再用「必须」或「排除」。想让变化发生在阶段边界时，选「情绪与转折优先」。
2. 展开候选，检查每项覆盖秒数和未知时长。真实音源可听转折、局部响度峰和上下文。网页文本框仅匹配曲名、ID、专辑。
3. 选「设为前段，比较接缝」，再找后段。响度差和共同音色是复听线索，不能验证和声或乐句。
4. 右上角「载入依据」重新运行原查询，核对证据后定位。在线版入口在「选曲说明」中。裸链接 `#clip=cue-A,3000,21000` 只保留位置；含特殊字符的 ID 先做 URL 编码。
5. 点「全曲」或时间轴下的色条，查看标注段和实际选用范围。点标签展开听感。书签保存起止时间，换场景后点「收藏」可回到原片段；旧版收藏只保留曲目。按 `/` 聚焦搜索框；按 `Esc` 收起窄屏筛选或停止试听。

6. 底栏左侧显示选段已播放时间，右侧显示选段总长；原曲范围单独列在曲名下。进度条聚焦后按左右键调整 1 秒，按住 Shift 调整 5 秒，Home 回到片头，End 停在片尾。在线版展开详情可复制片段链接。

## 常见问题

| 现象 | 怎么处理 |
|---|---|
| 搜情绪时全是待判或并列 | 先核对目录内是否存在分段标注。响度无法判断紧张、平静或希望。 |
| 读取不到 FFmpeg | 在同一终端运行 `ffmpeg -version` 和 `ffmpeg -filters`。若使用 `FFMPEG`，填写程序路径，勿附额外命令。 |
| 页面可检索但无法播放 | 保留 HTML 与音源的相对位置，并确认浏览器支持文件编码。无音频示例没有播放按钮。 |
| 标注越界或错位 | 使用索引里的 `duration_ms` 和 `sha256` 核对实际文件。修改旁边的标注文件后重新建库。 |
| 拒绝重建或恢复 | 先备份被改动的文件。曲库版本变化时用原版本复查旧依据，勿改记录冒充新版本。 |
