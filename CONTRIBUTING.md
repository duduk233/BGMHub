# 参与 BGMHub

先读[模块边界](docs/architecture.md)。建议从一个可复现的时间窗开始：提供简短的虚构索引、查询、期望 ID 和起止毫秒。请勿上传音乐、私有索引、人评、账户资料或含真实数据的 HTML。

## 开发环境

Python 3.10+、Node.js 22+，无需安装 pip 或 npm 依赖。音频建库和 WAV 导出使用 FFmpeg；缺少它时本地会跳过静音导出用例。所有命令均从项目根目录执行。

```sh
python -X utf8 scripts/check.py
python -X utf8 scripts/check_browser.py
python -X utf8 scripts/check_browser.py --timeline
python -X utf8 scripts/release.py
python -X utf8 scripts/check_package.py
```

`check.py` 检查发布清单、文档链接、JS 语法和两套自动测试。暂存改动后再加 `--tracked`，核对 Git 中的文件与发布清单完全相符。直接运行 `python -X utf8 -m unittest discover -s tests` 或 `node --test tests/test_core.js tests/test_cli.js` 可缩小排查范围。

`npm test` 运行全部 Node 测试。浏览器检查需要支持 `--dump-dom` 的 Chrome 或 Chromium，可用 `CHROME_BIN` 指定路径。也可运行 `python -X utf8 scripts/check_browser.py --fixture check.html`，浏览器打开生成的文件，在控制台检查 `document.body.dataset.check` 是否为 `passed`。检查仅使用虚构索引和模拟媒体时钟。`check_package.py` 会检查 TGZ 内容并启动包内的 MCP，整个过程不发布到 npm。

## 提交前

- 修改排序、覆盖或证据字段时，先添加会失败的最小用例，再解释新旧候选为何不同。避免只检查第一名。
- 修改界面时，检查 320 像素窄屏与桌面、键盘操作、导出和恢复。样例没有音频；真实定位和试听需使用自己的本地曲库单独核对。
- 新增适配器时，提供无私有数据的测试和适用范围。更新 `scripts/public-files.txt` 并检查包内没有额外文件。
- 一个变更聚焦一个问题。说明影响、复现步骤、执行过的检查和仍待验证的部分。用户可见改动记入 [CHANGELOG](CHANGELOG.md)。
- 提交前确认有权按照 [MIT](LICENSE) 授权所贡献的内容。安全问题请走[私密报告渠道](SECURITY.md)。
