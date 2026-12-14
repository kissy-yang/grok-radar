# 贡献指南 / Contributing

欢迎用中文或英文提 Issue 或 PR。修复前可先搜索相关 Issue。跨模块的改动可以先开一个提案，让维护者和贡献者对齐行为。

## 本机验证

在项目根目录运行。JavaScript 测试需要 Node.js 22，Swift 测试和构建需要 Apple Silicon Mac 上的 Xcode Command Line Tools。

```sh
node --test *.test.mjs
test_dir="$(mktemp -d)"
xcrun --sdk macosx swiftc -parse-as-library -module-cache-path "$test_dir/module-cache" \
  mac/GrokLocalSource.swift mac/WorkbenchConnection.swift mac/GrokLocalSourceTests.swift \
  -o "$test_dir/native-tests"
"$test_dir/native-tests"
bash mac/build.sh "$test_dir/Grok Radar.app"
codesign --verify --deep --strict "$test_dir/Grok Radar.app"
```

Swift 测试用合成缓存和临时账本，运行整套测试不要求登录 Grok Bot 或开启辅助功能。若改动涉及实时状态、唤醒或交接，在有官方客户端的 Mac 上补测对应操作。提交时写清改动前后的行为、已运行的检查和未覆盖的环境。

| 文件 | 主要职责 |
| --- | --- |
| `app.mjs`、`index.html`、`style.css`、`mascot.css` | 接收 Mac 端更新，协调工作台各区显示与交互 |
| `ledger-session.mjs`、`event-store.mjs` | 按账号加载账本，串行保存修改，归并交接回执 |
| `live-updates.mjs`、`event-view.mjs` | 跟踪运行状态，计算统计、筛选结果和各时间段的事件数 |
| `status-filter.mjs`、`usage-view.mjs`、`format.mjs` | 状态菜单、额度仪表、趋势图与本地化格式 |
| `routing*.mjs` | 事件路由、角色绑定与交接表单 |
| `data.mjs`、`otlp.mjs` | 导入 JSON、CSV 与 OTLP |
| `mac/Workbench.swift`、`mac/GrokDesktopActivity.swift` | WebKit、刷新、系统电源状态与实时读取 |
| `mac/GrokLocalSource.swift`、`mac/WorkbenchConnection.swift` | 本机镜像、交接和账号账本 |

## 更新界面和账本

Mac 端分别推送完整快照和实时运行状态。两条路径都通过 `renderEventViews` 更新统计、流转图和事件日志，避免出现 Bot 已开始运行、待处理数仍停在上一次刷新的情况。首次读到 Bot 正在等待用户处理却找不到对应回合时，只有流转图提示该状态，历史事件保持原样。

每次切换账号都会开启新的账本会话。旧会话的读写结果不会覆盖当前账号的账本。加载失败后，点「刷新」可以重试。

每个会话按顺序处理写入。修改前只复制索引，复用只读事件，省去把整本账本转成 JSON 再读回来的步骤。保存成功后界面才显示新数据。磁盘仍使用第 1 版格式。

客户端返回交接结果后，如果本机保存失败，工作台会自动重试写入一次。再次失败时，结果只保留在当前会话中。请在切换账号或退出前点「刷新」重试保存。重试不会再次打开客户端或发送消息。

新增页面模块时，同步更新 `mac/web-assets.txt`。构建脚本和 WebKit 共用这份清单。运行 `node --test web-assets.test.mjs` 检查页面引用与清单是否一致，再运行上面的构建和签名检查。

请用合成数据或脱敏后的最小示例报告问题。公开问题和 PR 中请去掉账号、对话、机器路径和凭证。对可能泄露数据的问题，参见[安全报告方式](SECURITY.md)。
