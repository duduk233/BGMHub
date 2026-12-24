# 数据格式

[返回总览](README.md)

这里只规定结构和语义，不规定具体的词。字段名沿用[首个案例](../libraries/miliastra/README.md)的实现，普通曲库以 `id` 标识曲目。[目录导入格式](../README.md#普通音乐目录)允许部分标注。时间一律为整数毫秒、左闭右开。

## 词表

```json
{
  "version": "0.5-dev.1",
  "frozen": false,
  "human_validated": false,
  "values": {"0": "已听且无", "1": "可辨、次要", "2": "主导", "?": "缺失或无法判断"},
  "energy_values": {"0": "低", "1": "中", "2": "高", "?": "未决"},
  "use": {"core": "…", "prefer": "…", "review": "…", "reserve": "…", "detail": "…", "energy": "…", "timbre": "…", "fit": "…"},
  "policy": {"missing": "?", "exclude": "任何一票阳性即剔除；全区间明确无才通过记录检查", "source_rule": "未知不命中，不得由适配标签反填出处"},
  "tags": [
    {"id": "emotion.示例", "use": "core", "aliases": ["近义词"], "definition": "可听的判据", "contrast": "最易混淆的词"}
  ],
  "groups": [
    {"prefix": "timbre", "use": "timbre", "terms": ["音色甲", "音色乙"]}
  ]
}
```

- `tags` 是逐个定义的属性；`groups` 是同一用法的一组词，展开为 `前缀.词`。
- `frozen` 与 `human_validated` 都为假时，不得报告准确率。
- `use: "energy"` 指定能量档位；`emotional: true` 将自定义词加入情绪转折评分；`preferenceOnly: true` 限定为偏好。

## 答卷

听者每块提交一个对象：

```json
{"task": "匿名任务号", "heard_ms": 20000,
 "segments": [
   {"start_ms": 0, "end_ms": 12500, "values": "1?02…", "evidence": "一句与本段声音对应的可听依据"},
   {"start_ms": 12500, "end_ms": 20000, "values": "…", "evidence": "…"}
 ]}
```

- `heard_ms` 等于该块实际时长；`segments` 从 0 开始按顺序无缝覆盖到 `heard_ms`。
- `values` 每个字符对应派发时给出的字段顺序，取值 `0` `1` `2` `?`。整段全是 `?` 视为无效。
- 静音对照块的合法答卷只有一种：`{"task": "…", "heard_ms": 20000, "silence": true, "segments": []}`。
- 试点批次可加附加问题（如最响时刻），附加问题须在预登记中写明。

## 查询

```json
{
  "phases": [
    {"ms": 10000, "prefer": ["紧张", "压迫"]},
    {"ms": 22000, "must": ["激昂"], "prefer": ["热血"], "exclude": ["恐怖"], "energy": "2"}
  ],
  "cue_ms": 10000,
  "shape": "fall",
  "source": {"category": "战斗音乐"},
  "limit": 3
}
```

| 键 | 含义 |
|---|---|
| `phases` | 按顺序紧邻的阶段；`ms` 为正整数，`energy` 取 `"0"` `"1"` `"2"` |
| `cue_ms` | 演出内希望出现局部响度峰的时刻，须小于总时长 |
| `shape` | 首尾响度形状：`rise` 渐强、`fall` 回落、`soft` 轻入、`steady` 平稳 |
| `source` | 按事实资料筛选；未知不命中 |
| `query`、`at_ms` | 限定曲目；给出 `at_ms` 时只核对该起点，不前后挪动 |
| `limit`、`perTrack` | 返回条数、同曲最多条数 |
| `ranking` | 省略时综合排序；`emotion` 优先情绪、氛围与转折 |

同一阶段内一个词只能出现在一种条件里。`--schema` 标明 `preferenceOnly` 的字段只能放在 `prefer`。

## 候选依据

每个候选都应能导出一份依据，至少包含：

- 原始查询与检索引擎、数据的版本标识；
- 曲目编号、起止时间和音源哈希；
- 与候选相交的全部段落，以及每段的档位和证据；
- 各阶段的得分构成、覆盖待判与排除检查的结果；
- 两份判断不一致的区间、字段与双方档位。

依据再次载入时，在本地重新检索并比对，能复现同一结果才定位。这只能证明当前数据能复现记录，不能认证文件来自谁。
