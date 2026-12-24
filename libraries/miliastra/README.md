# 千星奇域 7.3 适配器

[在线检索](https://bgm.070077.xyz/)或使用 [Skill + CLI、DSH 或 MCP](../../integrations/README.md) 即可查询公开标注。下文供已有 7.3 索引的开发者使用。包中没有游戏音频、真实索引或游戏资源提取工具。只有音乐目录时，请用[普通建库](../../docs/usage.md)。

在 BGMHub 根目录执行下面的命令，用实际文件路径替换 `path/to/library.json`：

```sh
node find.js --profile miliastra path/to/library.json --schema
node find.js --profile miliastra path/to/library.json examples/query.json --record 1 --out pick.json
```

已有完整本地资料时，可按下表找到同版本的索引和播放器。路径均相对资料根目录，恢复依据时不要混用时钟。

| 用途 | 索引 | 播放器 |
|---|---|---|
| 默认：207 首游戏文件 | `bgm-tag/game-player-73/library.json` | `bgm-73-game.html` |
| 207 首标注音源 | `bgm-tag/full-207/library.json` | `bgm-73-aligned-full.html` |
| 185 首历史人评 | `bgm-tag/production-v3/library.json` | `bgm-73-library.html` |

已有授权的 HTTPS 试听库时，游戏文件时钟下可为各曲目添加 `preview_source`（`album` 或 `game`），并向 `web.render.render` 传入以 `/` 结尾的 `audio_prefix`。播放器点击后按 `{前缀}{bgm_id}.mp3` 加载。打包前应核对全部地址、版本与时间轴，专辑预览须与游戏时间一致且提供 `album_end_ms`。此模式隐藏本地文件对照和混音链接。默认本地版不需要网络。

[数据适配](adapter.js) 保持旧 `bgm_id`、来源条件、数值排序和导出结构。[界面适配](view.js) 负责音源路径、时钟对照和快捷场景。20 条[基准场景](queries.json)与第 21 条[援军预设](rescue.json)分开维护。`#scene=21` 查询连续原曲；「试听 A 修订版」打开此前保留的跨曲方案。

[通用 34 项](../../core/tags.json)后追加[画面适配 22 项](tags.json)。打包和回归时核对原词表定义和全部 56 项顺序。画面适配只参与偏好评分，地域等出处由来源资料提供。检索直接读取索引内的封存词表，不修改证据。

游戏版已将 199 首标签映射到游戏时钟，另 8 首直接标注游戏音源，不再次平移。遇到未核准的区间会跳过。游戏文件时间可供试听；真机节点参数与时间对应关系仍待验证。原 60 条评价仅对应原版本片段。所有第三方名称仅用于说明兼容性，其权利属于各自权利人。
