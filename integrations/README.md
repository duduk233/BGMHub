# 千星奇域配乐 · DSH 和 OpenCode

[直接打开网页](https://bgmhub.pages.dev/#scene=21) · [下载 v0.2.0](https://github.com/duduk233/BGMHub/releases/tag/v0.2.0) · [选曲 Skill](../skills/bgmhub-miliastra/SKILL.md)

需要 Node.js 22+。按宿主选择一种安装方式。宿主负责理解自然语言，BGMHub 在本地检索同一份千星奇域 7.3 索引，无需额外的模型密钥。

## DeepSeek Harness Web

下载 [dsh-plugin-bgmhub-miliastra-0.2.0.tgz](https://github.com/duduk233/BGMHub/releases/download/v0.2.0/dsh-plugin-bgmhub-miliastra-0.2.0.tgz)，在文件所在目录执行：

```sh
dsh plugin --profile web add ./dsh-plugin-bgmhub-miliastra-0.2.0.tgz
dsh web
```

插件注册三个工具和 `bgmhub-miliastra` Skill。试着说：「用 BGMHub 查援军抵达，场景 21。展开首选的全曲拆段。」在候选卡片点 ▶ 从选段起点试听，可拖动进度、切换候选或展开 AI 听感跳到某一段。点「原曲」在网页定位。不支持卡片的宿主仍能使用文字结果和链接。已在 DSH `0.1.5-rc.3` 的 `web` 配置上检查安装和启动。

## OpenCode V2 与其他 MCP 客户端

解压 [BGMHub-0.2.0.zip](https://github.com/duduk233/BGMHub/releases/download/v0.2.0/BGMHub-0.2.0.zip)。在使用配乐工具的项目内，替换下面的绝对路径：

```sh
opencode mcp add bgmhub -- node "/path/to/BGMHub/integrations/mcp.js"
opencode mcp list
```

如需所有项目可用，在 `--` 前加 `--global`。也可以将以下内容合并到项目 `opencode.jsonc`。Windows 路径示例：`D:/Tools/BGMHub/integrations/mcp.js`。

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

```json
{"phases":[{"ms":10000,"prefer":["紧张"]},{"ms":8000,"prefer":["平静"]}],"limit":3}
```

自定义查询优先考虑情绪和转折。用 `phases` 或 `scene` 二选一。`query` 仅限定曲名、ID 或专辑。`must` 要求覆盖至少 80%，`exclude` 遇到阳性标注就排除。未知和并列要复听。时间单位是毫秒，区间不含末端；`segments` 显示涉及的标注段，候选起止可能落在段内。游戏节点参数需另行实测。

## 联网与离线

首次调用读取[公开标注索引](https://bgmhub.pages.dev/catalog-7.3-v1.json)，网络失败时从同一 Pages 项目的固定部署重试一次。核对 SHA-256 后在当前进程内复用。网络不可用时，可提前保存同一份 JSON，将宿主环境变量 `BGMHUB_INDEX` 设为其绝对路径。校验失败时请核对插件版本及文件完整性。网页和卡片试听需要联网。

查询、剧情和工程文件不会发给 BGMHub。对话和工具结果仍受宿主及其模型服务的数据政策约束。包中没有音乐、真实索引或模型。音乐权利归原权利人所有，使用前请确认授权范围。
