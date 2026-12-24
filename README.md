# BGMHub

[![CI](https://github.com/duduk233/BGMHub/actions/workflows/ci.yml/badge.svg)](https://github.com/duduk233/BGMHub/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/dsh-plugin-bgmhub-miliastra)](https://www.npmjs.com/package/dsh-plugin-bgmhub-miliastra) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/duduk233/BGMHub/blob/main/LICENSE)

**从千星奇域 7.3 的 207 首配乐、2,473 个标注段里，按剧情和时长选曲、跨曲拼接。**

[打开选曲网站](https://bgmhub.pages.dev/) · [DSH 音乐卡片与 OpenCode 接入](integrations/README.md) · [下载发行版](https://github.com/duduk233/BGMHub/releases/latest) · [导入自己的曲库](docs/usage.md) · [标注方法](playbook/README.md) · [MIT](LICENSE)

打开[「援军抵达」](https://bgmhub.pages.dev/#scene=21)，点《厄难之年》的 **全曲 10 段**。蓝色标出第 6–10 段，情绪依次是激昂 → 温柔 → 怀念 → 平静。第 6 段从 1:00 开始，这次只取 **1:05.2–1:55.2**，正好 50 秒。点时间试听各段，点标签查看 AI 听感。书签保存选段的起止时间。

播放器从 **0:00** 计时，进度条只覆盖选段。曲名下方保留原曲起止，波形上的竖线指示当前原曲位置。听感由 AI 生成，剪辑前请复听。

### 用自然语言选曲

在 DeepSeek Harness 或 OpenCode 里说：「前 10 秒紧张，后 8 秒平静，交叉淡化 0.6 秒。」多阶段剧情默认允许跨曲；需要一首贯穿时请说明。插件返回 18 秒时间线、原曲位置和接缝建议。DSH 拼接卡片可逐段试听、保存方案；选择已获授权的本地原曲后，还可播放整段、跳到切点和下载 WAV。

安装 [dsh-plugin-bgmhub-miliastra](https://www.npmjs.com/package/dsh-plugin-bgmhub-miliastra)（Node.js 22+），按宿主任选一行：

```sh
dsh plugin --profile web add dsh-plugin-bgmhub-miliastra@1.1.0
opencode mcp add bgmhub -- npx -y dsh-plugin-bgmhub-miliastra@1.1.0
```

[安装、参数和 WAV 导出示例](https://github.com/duduk233/BGMHub/blob/main/integrations/README.md) · [选曲 Skill](https://github.com/duduk233/BGMHub/blob/main/skills/bgmhub-miliastra/SKILL.md)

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
