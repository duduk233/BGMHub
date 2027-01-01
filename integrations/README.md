# 千星奇域配乐 · Skill + CLI、DSH 和 MCP

[直接打开网页](https://bgm.070077.xyz/#mix=rescue) · [npm](https://www.npmjs.com/package/dsh-plugin-bgmhub-miliastra) · [下载 v1.4.1](https://github.com/duduk233/BGMHub/releases/tag/v1.4.1) · [选曲 Skill](../skills/bgmhub-miliastra/SKILL.md)

需要 Node.js 22+。按宿主选择一种安装方式。宿主负责理解自然语言，BGMHub 在本地检索同一份千星奇域 7.3 索引，无需额外的模型密钥。

## Skill + CLI

支持 Agent Skills 和终端命令的助手可以独立运行。进入项目目录，执行：

```sh
npx skills add https://bgm.070077.xyz
```

安装后在新会话中说「千星奇域找歌，前 10 秒紧张，后 8 秒平静」。助手会按需调用固定版本的 npm CLI，无需安装 DSH 或配置 MCP。若安装器不支持域名发现，可用 `npx skills add duduk233/BGMHub --skill bgmhub-miliastra`，也可查看 [SKILL.md](https://bgm.070077.xyz/SKILL.md)。已有 DSH 插件时无需重复安装。

要单独测试 CLI，直接运行以下命令。包名与 DSH 插件相同，命令行无需 DSH 运行环境。

```sh
npx -y dsh-plugin-bgmhub-miliastra@1.4.1 schema
npx -y dsh-plugin-bgmhub-miliastra@1.4.1 segments 10128
npx -y dsh-plugin-bgmhub-miliastra@1.4.1 stitch --example --brief
```

`search query.json` 查连续原曲（例如 `{"scene":21}`），`stitch query.json` 查跨曲方案（见下方示例）。两者可用 `-` 从标准输入读取 UTF-8 JSON，末尾加 `--brief` 只展示关键字段。完整结果和简版都包含原曲 `url`，拼接结果还提供 `mix_url`，点击后在网页重新检索相同条件。过长链接返回 `null`，请保存完整方案。查找命令向标准输出写 JSON，失败时向标准错误写原因并以非零状态退出。

## DeepSeek Harness

插件本身需要 Node.js 22+，支持 DSH 0.1.5 及以上版本（含 0.4 默认智能体模式与传统模式）。DSH 桌面版使用自带运行时；0.3 与 0.4 的 CLI 和 Web 宿主另需满足宿主 Node.js `^24.22.3 || >=26.13.1` 要求。

**桌面版**：在插件安装框粘贴 `dsh-plugin-bgmhub-miliastra@1.4.1`。推荐指定版本，避免 pnpm 选到旧版。如果提示 `declares no dsh.bundle` 或找不到版本，在同一个安装框改用以下 npm 官方安装包地址，无需更改全局安装源：

```text
https://registry.npmjs.org/dsh-plugin-bgmhub-miliastra/-/dsh-plugin-bgmhub-miliastra-1.4.1.tgz
```

**Web 版**：

```sh
dsh plugin --profile web add dsh-plugin-bgmhub-miliastra@1.4.1
dsh web
```

也可下载 [插件 TGZ](https://github.com/duduk233/BGMHub/releases/download/v1.4.1/dsh-plugin-bgmhub-miliastra-1.4.1.tgz)，将上面的包名替换为 `./dsh-plugin-bgmhub-miliastra-1.4.1.tgz`。插件注册四个工具和 `bgmhub-miliastra` Skill。试着说：「千星奇域找歌，前 10 秒紧张，后 8 秒平静。」在卡片点 ▶ 逐段试听，可拖动进度、切换候选或展开 AI 听感。点「原曲」在网页定位。不支持卡片的宿主仍能使用文字结果和链接。

## OpenCode V2 与其他 MCP 客户端

在使用配乐工具的项目内执行：

```sh
opencode mcp add bgmhub -- npx -y dsh-plugin-bgmhub-miliastra@1.4.1
opencode mcp list
```

如需所有项目可用，在 `--` 前加 `--global`。也可以解压 [源码 ZIP](https://github.com/duduk233/BGMHub/releases/download/v1.4.1/BGMHub-1.4.1.zip)，将以下内容合并到项目 `opencode.jsonc`。替换为绝对路径，例如 `D:/Tools/BGMHub/integrations/mcp.js`。

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "bgmhub": {
        "type": "local",
        "protocol": "legacy",
        "command": ["node", "/path/to/BGMHub/integrations/mcp.js"]
      }
    }
  }
}
```

在同一项目的 `/mcps` 确认 `bgmhub` 已连接。OpenCode 2.6.4 刚添加时，`mcp list` 可能暂时为空。若尚未发现服务，可在项目目录用 PowerShell 显式指定位置，触发资源发现并查看连接状态：

```powershell
$location = [Uri]::EscapeDataString($PWD.Path)
opencode api get "/api/mcp/resource?location[directory]=$location"
opencode mcp list
```

BGMHub 提供工具，资源列表为空是正常的。其他客户端选本地 stdio，命令填 `node`，参数填 `mcp.js` 的绝对路径。无需运行 HTTP 服务。OpenCode 接收 MCP 工具说明和定位链接，音乐卡片仅用于 DSH Web。参见 [OpenCode MCP 文档](https://opencode.ai/docs/mcp-servers/)。

## 试用

| 对助手说 | 工具与参数 |
|---|---|
| 千星奇域有哪些情绪标签和预设？ | `bgmhub_schema`，`{}` |
| 同一首连续播，前 10 秒紧张，后 8 秒平静，找三段。 | `bgmhub_search`，见下方 |
| 查援军抵达的连续原曲。 | `bgmhub_search`，`{"scene":21}` |
| 10128 每一段是什么感觉？ | `bgmhub_segments`，`{"bgm_id":10128}` |
| 10 秒紧张，接着 8 秒平静，交叉淡化 0.6 秒。 | `bgmhub_stitch`，见下节 |

```json
{"phases":[{"ms":10000,"prefer":["紧张"]},{"ms":8000,"prefer":["平静"]}],"limit":3}
```

自定义查询优先考虑情绪和转折。用 `phases` 或 `scene` 二选一。`query` 仅限定曲名、ID 或专辑。`must` 要求覆盖至少 80%，`exclude` 遇到阳性标注就排除。未知和并列要复听。时间单位是毫秒，区间不含末端；`segments` 显示涉及的标注段，候选起止可能落在段内。游戏节点参数需另行实测。

## 助手如何复核听感

Skill 提示宿主模型先比较候选，再解释每幕的选择。单曲搜索默认比较三条。拼接在查询顶层传 `"alternatives":5`，每个 `clips[]` 附带至多五条 `alternatives[]`（1.4.0 及更早版本上限为 2）。每条包含原曲 ID、选区、分数、复听标记和 `segments[].ai_note`。CLI `--brief` 将主选的分段原文放在 `notes`，原 `segments` 仍是段号，备选保留 `segments[].ai_note`。

备选来自同一阶段的检索结果，保留曲目限制和淡出余量，排除与当前相邻曲目冲突的候选。它们尚未与前后段重新计算接缝。决定换段后，用原始条件加上各段的 `bgm_id` 和 `at_ms` 重新运行 `stitch`，使用最后一次返回的 `mix_url`。初选与复核由同一宿主完成，无需额外的模型 API。直接运行 CLI 只返回数据，听感原文不参与算法打分。

全曲的 `arc` 概括走向，分段的 `feeling`、`scene_note`、`entry`、`exit` 与 `risk` 分别描述情绪、画面建议、进出声音和使用风险。交接先读 `joins[].listening.note` 的双曲合听记录。只有单侧观察时，依次查看窗口、对齐的 `phrase_edges` 和切点所在的 `segment_context`。段内截取需另听切点。

## 拼接与导出

网页打开 `mix_url`，点「下载拼接 WAV」即可保存当前时间线。浏览器直接读取已接入的曲库，按当前切点和淡化生成 48 kHz 双声道 WAV。修改条件会取消正在合成的旧方案。千星奇域内仅建议全段音量和渐入渐出开关。

连续选段、拼接与备选的 `reasons[]` 按阶段列出正文的标签覆盖 `matched`、待复听项 `review` 和听感风险 `risks`。`scope` 区分精确选区（`clip`）、重叠最长的乐段（`segment`）和缺失（`unknown`）。核对所有相交段后，再把具体声音与剧情动作联系起来。淡出尾音单独看 `joins`。

多阶段找歌默认可跨曲。给助手提供时长和转折，例如「15 秒前危机逼近，15–25 秒支援到达，25–40 秒激烈战斗，40–50 秒归于安宁、充满希望」。只想用一段连续原曲时直接说明。

**DSH 拼接卡片**：点「选择原曲」，按卡片列出的数字 ID 多选授权文件（如 `10063.wav`），缺少的可分批补选。文件应与原曲时间轴一致。支持浏览器能解码的单声道或立体声 WAV、MP3、FLAC，每个文件最多 128 MiB。完成后点「播放整段」，点曲名跳到该段开头；「下载 WAV」保存同一份 48 kHz 立体声混音。整个过程在本机完成，无需 FFmpeg。关闭卡片后需要重新选择原曲。

**保留方案**：点「保存剪辑方案」，其他宿主可让助手把 `bgmhub_stitch` 的完整返回值保存为 `timeline.bgmhub.json`。也可将以下请求保存为 `query.json`，运行 `plan` 生成同样的方案：

```json
{"phases":[{"ms":10000,"prefer":["紧张"]},{"ms":8000,"prefer":["平静"]}],"crossfade_ms":600}
```

```sh
npx -y dsh-plugin-bgmhub-miliastra@1.4.1 plan query.json timeline.bgmhub.json
npx -y dsh-plugin-bgmhub-miliastra@1.4.1 render timeline.bgmhub.json "./audio" output.wav
```

第一首取 10.6 秒，第二首在成片第 10 秒进入，两首重叠 0.6 秒，总长 18 秒。卡片和命令行使用相同的切点与线性淡化规则，解码器和量化方式可能使采样值略有不同。

支持复听记录的曲库可在 `clips[].clip_note` 返回精确选区的听感，在 `segments[].risk` 单列对白或剪辑风险。`joins[].listening` 的 `outgoing` 和 `incoming` 各自记录原曲过渡窗口前、中、后的声音。前曲的 `after`、后曲的 `before` 在使用范围外。只有两曲、选区与窗口都匹配时，才附上成对复听的 `note`。未补听的曲库仍用原有分段描述。试听器参数仅用于预览，千星奇域内按全段音量和渐入渐出开关考虑。

若曲库提供情绪与场景记录，`bgmhub_segments` 会给出全曲走向 `arc`，单曲与拼接结果中的分段可同时含有情绪变化 `feeling`、场景类别 `scene`、画面建议 `scene_note`。精确选区对应的画面建议为 `clip_scene`。画面示例仅供创作参考，不参与标签打分或出处筛选。

分段的 `entry` 和 `exit` 分别描述该标注段的开头和结尾。拼接时，前曲实际取用的末端（包括淡出余量）或后曲起点与对应分段边界重合，才会给出 `joins[].phrase_edges.outgoing` 或 `incoming`。这些短句只作单边参考。过渡期间以精确窗口的 `listening` 为准，合听结论只取 `listening.note`。

切在乐句中间时，`joins[].segment_context` 列出两侧覆盖交接的整段听感和原时间范围。淡化跨段时按顺序保留所有相交的标注段。直接切换取切点前后的段落。整段听感只说明附近的音乐特点，不据此判断某一拍是否对齐。

只想检查安装时，运行 `npx -y dsh-plugin-bgmhub-miliastra@1.4.1 --version`。不带参数时程序会作为 MCP 服务等待标准输入。源码仓库也提供可直接传给 `plan` 的 [示例请求](../examples/stitch.json)。

- 支持 2–6 段，总长最多 10 分钟。默认相邻换曲、直接切换。`tracks:"any"` 允许同曲剪接。每段可固定 `bgm_id`，再用 `at_ms` 固定原曲起点。`crossfade_ms` 最大 5000，且不能长于任一段。淡出尾音同时检查相邻两段的排除项。
- 每阶段每曲保留一个候选，指定曲目时最多三个。优先减少必须项待判的段数，然后综合阶段匹配、共同音色和响度差选择组合。建议复听节拍、和声和响度，音量建议不自动应用。
- `render` 需要 PATH 中的 FFmpeg。把已获授权、时间轴一致的原曲放在 `./audio`，按方案中的数字 ID 命名，如 `10128.wav`。同一 ID 只放一份 WAV、FLAC 或 MP3。导出为 48 kHz 双声道 16 位 WAV。缺文件、长度不足或目标已存在时停止。工具不会代为下载音乐。

## 联网与离线

首次调用读取[公开标注索引](https://bgm.070077.xyz/catalog-7.3-v2.json)，网络失败时从 `bgmhub.pages.dev` 重试一次。核对 SHA-256 后在当前进程内复用。网络不可用时，可提前保存同一份 JSON，将宿主环境变量 `BGMHUB_INDEX` 设为其绝对路径。校验失败时请核对插件版本及文件完整性。网页和单段在线试听需要联网，拼接卡片使用本地文件。

查询、剧情和工程文件不会发给 BGMHub。对话和工具结果仍受宿主及其模型服务的数据政策约束。包中没有音乐、真实索引或模型。音乐权利归原权利人所有，使用前请确认授权范围。
