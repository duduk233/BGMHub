# 千星奇域配乐 · DSH 和 OpenCode

[直接打开网页](https://bgmhub.pages.dev/#scene=21) · [npm](https://www.npmjs.com/package/dsh-plugin-bgmhub-miliastra) · [下载 v1.0.0](https://github.com/duduk233/BGMHub/releases/tag/v1.0.0) · [选曲 Skill](../skills/bgmhub-miliastra/SKILL.md)

需要 Node.js 22+。按宿主选择一种安装方式。宿主负责理解自然语言，BGMHub 在本地检索同一份千星奇域 7.3 索引，无需额外的模型密钥。

## DeepSeek Harness

**桌面版**：在插件安装框粘贴 `dsh-plugin-bgmhub-miliastra@1.0.0`。如果提示 `declares no dsh.bundle` 或找不到版本，安装源可能还缓存着 npm 发布期间的占位包 `0.0.0-stage`。在同一个安装框改用以下 npm 官方安装包地址，无需更改全局安装源：

```text
https://registry.npmjs.org/dsh-plugin-bgmhub-miliastra/-/dsh-plugin-bgmhub-miliastra-1.0.0.tgz
```

**Web 版**：

```sh
dsh plugin --profile web add dsh-plugin-bgmhub-miliastra@1.0.0
dsh web
```

也可下载 [插件 TGZ](https://github.com/duduk233/BGMHub/releases/download/v1.0.0/dsh-plugin-bgmhub-miliastra-1.0.0.tgz)，将上面的包名替换为 `./dsh-plugin-bgmhub-miliastra-1.0.0.tgz`。插件注册四个工具和 `bgmhub-miliastra` Skill。试着说：「用 BGMHub 查援军抵达，场景 21。展开首选的全曲拆段。」在卡片点 ▶ 逐段试听，可拖动进度、切换候选或展开 AI 听感。点「原曲」在网页定位。不支持卡片的宿主仍能使用文字结果和链接。

## OpenCode V2 与其他 MCP 客户端

在使用配乐工具的项目内执行：

```sh
opencode mcp add bgmhub -- npx -y dsh-plugin-bgmhub-miliastra@1.0.0
opencode mcp list
```

如需所有项目可用，在 `--` 前加 `--global`。也可以解压 [源码 ZIP](https://github.com/duduk233/BGMHub/releases/download/v1.0.0/BGMHub-1.0.0.zip)，将以下内容合并到项目 `opencode.jsonc`。替换为绝对路径，例如 `D:/Tools/BGMHub/integrations/mcp.js`。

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
| 前 10 秒紧张，后 8 秒平静，找三段。 | `bgmhub_search`，见下方 |
| 查援军抵达的连续原曲。 | `bgmhub_search`，`{"scene":21}` |
| 10128 每一段是什么感觉？ | `bgmhub_segments`，`{"bgm_id":10128}` |
| 10 秒紧张，换首平静的 8 秒，交叉淡化 0.6 秒。 | `bgmhub_stitch`，见下节 |

```json
{"phases":[{"ms":10000,"prefer":["紧张"]},{"ms":8000,"prefer":["平静"]}],"limit":3}
```

自定义查询优先考虑情绪和转折。用 `phases` 或 `scene` 二选一。`query` 仅限定曲名、ID 或专辑。`must` 要求覆盖至少 80%，`exclude` 遇到阳性标注就排除。未知和并列要复听。时间单位是毫秒，区间不含末端；`segments` 显示涉及的标注段，候选起止可能落在段内。游戏节点参数需另行实测。

## 拼接与导出

向助手提出上面的换曲需求，DSH 卡片点「保存剪辑方案」，其他宿主可让助手把 `bgmhub_stitch` 的完整返回值保存为 `timeline.bgmhub.json`。也可将以下请求保存为 `query.json`，运行 `plan` 生成同样的方案：

```json
{"phases":[{"ms":10000,"prefer":["紧张"]},{"ms":8000,"prefer":["平静"]}],"crossfade_ms":600}
```

```sh
npx -y dsh-plugin-bgmhub-miliastra@1.0.0 plan query.json timeline.bgmhub.json
npx -y dsh-plugin-bgmhub-miliastra@1.0.0 render timeline.bgmhub.json "./audio" output.wav
```

第一首取 10.6 秒，第二首在成片第 10 秒进入，两首重叠 0.6 秒，总长 18 秒。卡片展示各段原曲；交叉淡化在导出时完成。

只想检查安装时，运行 `npx -y dsh-plugin-bgmhub-miliastra@1.0.0 --version`。不带参数时程序会作为 MCP 服务等待标准输入。源码仓库也提供可直接传给 `plan` 的 [示例请求](../examples/stitch.json)。

- 支持 2–6 段，总长最多 10 分钟。默认相邻换曲、直接切换。`tracks:"any"` 允许同曲剪接。每段可固定 `bgm_id`，再用 `at_ms` 固定原曲起点。`crossfade_ms` 最大 5000，且不能长于任一段。淡出尾音同时检查相邻两段的排除项。
- 每阶段每曲保留一个候选，指定曲目时最多三个。优先减少必须项待判的段数，然后综合阶段匹配、共同音色和响度差选择组合。建议复听节拍、和声和响度，音量建议不自动应用。
- `render` 需要 PATH 中的 FFmpeg。把已获授权、时间轴一致的原曲放在 `./audio`，按方案中的数字 ID 命名，如 `10128.wav`。同一 ID 只放一份 WAV、FLAC 或 MP3。导出为 48 kHz 双声道 16 位 WAV。缺文件、长度不足或目标已存在时停止。工具不会代为下载音乐。

## 联网与离线

首次调用读取[公开标注索引](https://bgmhub.pages.dev/catalog-7.3-v1.json)，网络失败时从同一 Pages 项目的固定部署重试一次。核对 SHA-256 后在当前进程内复用。网络不可用时，可提前保存同一份 JSON，将宿主环境变量 `BGMHUB_INDEX` 设为其绝对路径。校验失败时请核对插件版本及文件完整性。网页和卡片试听需要联网。

查询、剧情和工程文件不会发给 BGMHub。对话和工具结果仍受宿主及其模型服务的数据政策约束。包中没有音乐、真实索引或模型。音乐权利归原权利人所有，使用前请确认授权范围。
