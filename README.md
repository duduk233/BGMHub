# BGMHub

[![CI](https://github.com/duduk233/BGMHub/actions/workflows/ci.yml/badge.svg)](https://github.com/duduk233/BGMHub/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/dsh-plugin-bgmhub-miliastra)](https://www.npmjs.com/package/dsh-plugin-bgmhub-miliastra) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/duduk233/BGMHub/blob/main/LICENSE)

**用网页或 AI 助手，从千星奇域 7.3 的 207 首配乐、2,473 个标注段中按情绪选段，跨曲拼接。**

[在线选曲](https://bgm.070077.xyz/) · [接入 AI 助手](https://github.com/duduk233/BGMHub/blob/main/integrations/README.md) · [下载发行版](https://github.com/duduk233/BGMHub/releases/latest) · [导入自己的曲库](docs/usage.md) · [标注方法](playbook/README.md)

## 在 AI 助手里跨曲拼接

**Skill + CLI**：在支持 Agent Skills 和终端命令的助手中，用 Node.js 22+ 安装一次。无需配置 MCP 或准备本地曲库。

```sh
npx skills add https://bgm.070077.xyz
```

助手按需调用 CLI，读取公开标注，在本机选曲。也可以使用 [DSH 插件或 MCP](https://github.com/duduk233/BGMHub/blob/main/integrations/README.md)。接入后直接描述演出：

> 千星奇域找歌。前 15 秒危机逼近，15–25 秒支援到达，25–40 秒激烈战斗，40–50 秒归于安宁，充满希望。

助手把剧情拆成四段，BGMHub 按情绪、共同音色和接缝响度差组合片段。Skill 提示助手对比每段主选与备选的 AI 听感，例如分辨「低弦步步逼近」和「开场就全力齐奏」，换段后重新检查接缝。多阶段默认允许跨曲；需要同一首贯穿时直接说明。下面是[示例条件](https://github.com/duduk233/BGMHub/blob/main/skills/bgmhub-miliastra/SKILL.md#多阶段示例)的 **50 秒初选时间线**：

![DSH 拼接音乐卡片：四首曲目按 0、15、25、40 秒入场，可跳转、播放和下载 WAV](https://raw.githubusercontent.com/duduk233/BGMHub/main/docs/stitch-card.png)

| 演出时间 | 剧情 | 原曲与截取范围（点击定位） |
|---|---|---|
| 0–15 秒 | 危机逼近 | [倾危的判词 · 1:00–1:15.8](https://bgm.070077.xyz/#clip=10086,60000,75800) |
| 15–25 秒 | 支援到达 | [驭光裁影 · 2:27.6–2:38.4](https://bgm.070077.xyz/#clip=10191,147600,158400) |
| 25–40 秒 | 激烈战斗 | [流金疾驰 · 2:20–2:35.8](https://bgm.070077.xyz/#clip=10013,140000,155800) |
| 40–50 秒 | 归于安宁 | [欢夏的存念 · 1:40–1:50](https://bgm.070077.xyz/#clip=10134,100000,110000) |

[在网页中打开并编辑这条时间线 →](https://bgm.070077.xyz/#mix=rescue)

示例在每个切点交叉淡化 **0.8 秒**，前一首多取 0.8 秒尾音，下一首按时进入。结尾用平静、治愈、温柔、开阔近似表达「希望」，请复听确认。

**DSH** 在对话里显示音乐卡片，可逐段试听、保存剪辑方案。选择已授权的本地原曲后，能连听整段、跳到切点并下载 WAV。**MCP** 返回同一份时间线和原曲链接，可用本地 CLI 与 FFmpeg 导出。自然语言由宿主模型理解，无需额外的模型密钥。

### 试跑 CLI

```sh
npx -y dsh-plugin-bgmhub-miliastra@1.4.1 stitch --example --brief
```

输出这条 50 秒方案的 `mix_url`、每段原曲链接和接缝建议。可直接查看 [SKILL.md](https://bgm.070077.xyz/SKILL.md)，也可以用 `npx skills add duduk233/BGMHub --skill bgmhub-miliastra` 从 GitHub 安装同一份 Skill。

### DSH 插件与 MCP（可选）

DSH 桌面版在插件安装框输入 `dsh-plugin-bgmhub-miliastra@1.4.1`。DSH Web 或 OpenCode 用户安装 Node.js 22+，按应用选一条命令：

```sh
dsh plugin --profile web add dsh-plugin-bgmhub-miliastra@1.4.1
opencode mcp add bgmhub -- npx -y dsh-plugin-bgmhub-miliastra@1.4.1
```

[安装、参数和 WAV 导出示例](https://github.com/duduk233/BGMHub/blob/main/integrations/README.md) · [选曲 Skill](https://github.com/duduk233/BGMHub/blob/main/skills/bgmhub-miliastra/SKILL.md)

## 在网页里选曲

**跨曲拼接**：[打开示例](https://bgm.070077.xyz/#mix=rescue)，点「编辑阶段」设置 2–6 段的时长、能量和标签，总长最多 10 分钟。相邻阶段自动换曲，可选直接切换或交叉淡化。切回「连续原曲」会保留各阶段条件。

**比较整套或只换一幕。** 时间线上方最多显示 3 套方案。展开任一幕的「备选片段」，可试听最多 5 个替换选段，查看听感、对白风险以及换入后前后两处的响度差。点「换入」只改这一幕。点「我的搭配」可在比较其他方案后回到自己的选择。分享和下载跟随当前方案。修改筛选条件会重新选曲。

**先看每幕的推荐依据。** 卡片显示标签覆盖时长，点「推荐依据」展开声音、情绪、画面建议和复听提示。比如援军登场时，低弦托起号声能突出队伍入场，强奏也可能盖住对白。遇到这类提示，点时间线跳到对应阶段复听。标有「第几段听感」的文字描述所在乐段，段内某个动作可能落在选区之外。淡出尾音只在交接处核对。

**调整每段音量。** 时间线显示曲库记录的原曲响度走势。各段推子从左到右排列，点曲名可跳到该段。向上推增大音量，向下拉减小音量，也可在推子下方直接输入 0–300 的整数百分比。100% 保持原音量，0% 静音。点 ▶ 试听整段，准备好音频后可以边听边调。下方单曲按钮仍播放原音量，底部音量只影响监听。

**检查整段输出。** 在「整段输出」中选择交叉淡化时长，查看 WAV 格式和预计大小。勾选「整段峰值归一化」后，浏览器按各段音量和淡化重叠处的实际采样值计算最高峰，将整段统一调到 −1 dBFS，保留各段相对强弱。默认关闭，仅在峰值会溢出时整体降低以防削波。全静音时保持静音。

**点「下载拼接 WAV」保存成品。** 浏览器从已接入的曲库读取本次用到的曲目，合成 48 kHz 双声道 WAV。点「复制链接」分享当前方案、各段音量和归一化设置。「重置音量」会恢复各段 100% 并关闭归一化。

### 连续原曲

打开[「援军抵达」](https://bgm.070077.xyz/#scene=21)，点候选曲目的「全曲」查看情绪走向。蓝色标出选用的段落，点时间试听各段，点标签展开声音变化、画面建议、段首和段尾。起止时间可能落在段内，复听时要留意被截掉的起势或收束。

播放器从 **0:00** 计时，进度条只覆盖选段。曲名下方保留原曲起止，波形上的竖线指示当前原曲位置。听感由 AI 生成，剪辑前请复听。

## 离线示例

![蓝色选曲界面。左侧设置紧张和平静两个阶段，右侧显示三首虚构曲目的候选时间轴。](docs/preview.png)

从 [Releases](https://github.com/duduk233/BGMHub/releases/latest) 下载 `BGMHub-demo.html`，用浏览器打开。发行包 `BGMHub-版本号.zip` 中也包含 `examples/demo.html`。示例使用虚构标注，无音频。

**从源码体验**：克隆后进入仓库，任选一条命令运行。无需安装第三方 Python 或 npm 包。

```sh
git clone https://github.com/duduk233/BGMHub.git
cd BGMHub
```

```sh
# Node.js 22+：在终端查看示例排名
node find.js --demo

# Python 3.10+：生成 bgmhub-demo.html，用浏览器打开
python -X utf8 index_local.py --demo
```

示例需求：前 10 秒必须紧张，后 8 秒转为平静。试着改成「持续平静」，观察同一首曲子的推荐起点怎样变化。

| 默认候选 | 原曲位置 | 为什么 |
|---|---|---|
| `cue-A` 桥上的脚步 | 3–21 秒 | 第 13 秒转折，恰好落在选段第 10 秒 |
| `cue-B` 走廊尽头 | 0–18 秒 | 紧张覆盖 9 秒，转折比目标早 1 秒 |
| `cue-C` 未标注片段 | 0–18 秒 | 缺少听感证据，列为覆盖待判 |

## 使用自己的曲库

准备 Python 3.10+ 和 FFmpeg（含 `ebur128`、`ametadata`）。进入解压后的 BGMHub 目录，把下面的目录替换为你有权使用的音源路径：

```sh
python -X utf8 index_local.py "D:\Music"
```

打开音乐目录中的 `bgmhub.html` 即可筛选、试听、比较首尾和接缝。命令同时生成 `bgmhub.json`，供 CLI 使用。macOS、Linux 可用 `python3` 和本机路径。音频留在原处，重建时按内容复用响度测量。

**只有音频时**，可查文件名、专辑目录、时长和响度变化。**要按情绪、能量或音色查找**，请先提供分段标注。例如 `song.wav` 的标注文件名为 `song.wav.bgm.json`。参考[示例格式](examples/sidecar.json)，填入真实时间与判断后重新建库。未标注的部分保留为未知。程序不会自动听歌打标或调用模型服务。

## 从一句话到可复查的候选

想在网页里直接理解剧情，可参考[浏览器端选曲调研与实测](docs/browser-retrieval.md)。文档比较了检索增强、语言模型重排和纯本地运行的成本，实验模型尚未接入播放器。

网页搜索框匹配曲名、ID 或专辑。支持 Skill 的助手可加载 [SKILL.md](skills/bgmhub/SKILL.md)，按当前曲库的词表把自然语言转成查询。也可以直接编辑[查询 JSON](examples/query.json)：

```sh
node find.js examples/library.json --schema
node find.js examples/library.json examples/query.json --record 1 --out pick.json
```

在示例页点右上角「载入依据」，选择 `pick.json`，应定位到 **cue-A · 3–21 秒**。换成自己的索引后，请在对应版本的网页里载入。更多命令见[使用指南](docs/usage.md)。

## 项目边界

- [本地目录](libraries/local/)可独立使用。[千星奇域 7.3](libraries/miliastra/README.md) 网站与插件使用公开索引，开发者也可[适配其他曲库](docs/architecture.md)。
- [公开范围](docs/distribution.md)包括代码、文档、词表、示例和测试。音源、真实曲库和人工评价由使用者自行保管。生成的 HTML 内含索引和标注，分享前请阅读[隐私说明](SECURITY.md)。
- 匹配分只用于候选排序。硬性排除、剪辑位置和目标平台的播放表现仍需复核。

[参与贡献](CONTRIBUTING.md) · [更新记录](CHANGELOG.md) · [许可证](LICENSE)
