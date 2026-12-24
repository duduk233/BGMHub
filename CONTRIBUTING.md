# 参与 BGMHub

先读[模块边界](docs/architecture.md)。建议从一个可复现的时间窗开始：提供简短的虚构索引、查询、期望 ID 和起止毫秒。请勿上传音乐、私有索引、人评、账户资料或含真实数据的 HTML。

## 开发环境

Python 3.10+、Node.js 22+，无需安装 pip 或 npm 依赖。只有真实音频建库需要 FFmpeg。所有命令均从项目根目录执行。

```sh
python -X utf8 scripts/check.py
python -X utf8 scripts/release.py
```

`check.py` 检查发布清单、文档链接、JS 语法和两套自动测试。暂存改动后再加 `--tracked`，核对 Git 中的文件与发布清单完全相符。直接运行 `python -X utf8 -m unittest discover -s tests` 或 `node --test tests/test_core.js tests/test_cli.js` 可缩小排查范围。

## 提交前

- 修改排序、覆盖或证据字段时，先添加会失败的最小用例，再解释新旧候选为何不同。避免只检查第一名。
- 修改界面时，检查 320 像素窄屏与桌面、键盘操作、导出和恢复。样例没有音频；真实定位和试听需使用自己的本地曲库单独核对。
- 新增适配器时，提供无私有数据的测试和适用范围。更新 `scripts/public-files.txt` 并检查包内没有额外文件。
- 一个变更聚焦一个问题。说明影响、复现步骤、执行过的检查和仍待验证的部分。用户可见改动记入 [CHANGELOG](CHANGELOG.md)。
- 提交前确认有权按照 [MIT](LICENSE) 授权所贡献的内容。安全问题请走[私密报告渠道](SECURITY.md)。
