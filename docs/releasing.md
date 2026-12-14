# 发布说明

仓库地址为 `grok-radar`（GitHub Topics：`macos`、`swift`、`grok-bot`、`dashboard`、`local-first`）。

> A local macOS dashboard for Grok Bot activity, conversations, and weekly quota.

## 发布新版本

1. 更新 `mac/Info.plist` 中的 `CFBundleShortVersionString` 与 `CFBundleVersion`，并在[版本记录](../CHANGELOG.md)补充对应版本的变更说明。
2. 运行本机验证（JS 测试、Swift 测试、`plutil -lint`、构建与签名校验，命令见[贡献指南](../CONTRIBUTING.md#本机验证)），确保 `.github/workflows/checks.yml` 全部通过。
3. 通过 Pull Request 合并到 `main`，在 PR 说明中写清改动摘要、影响范围与实际验证结果；提交文件仅保留源码、应用图标、合成示例和公开资料，不包含个人数据或本地构建产物。
4. 在 `main` 上创建与 `mac/Info.plist` 一致的标签（如 `v0.2.0`）并发布 GitHub Release。发布说明以[版本记录](../CHANGELOG.md)为基础提供中英文摘要，注明 MIT 许可及[从源码运行](../README.md#从源码运行)说明。

## 分发 Mac 安装包

普通本地构建使用临时签名，适用于从源码运行。需要提供公开的可下载安装包时，先用项目自己的 Developer ID Application 签名、启用 Hardened Runtime，再完成 Apple 公证。构建脚本的 `WORKBENCH_SIGN_IDENTITY` 可选择签名身份，公证与分发验证需要单独完成。[Apple 的签名说明](https://developer.apple.com/documentation/xcode/creating-distribution-signed-code-for-the-mac) · [Apple 的公证说明](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)

在干净的 Apple Silicon Mac 环境验证首次打开、申请权限、实时刷新、事件详情、休眠恢复和退出。把已验证的 ZIP 和 SHA-256 校验值附到 Release。发布包里只放应用和发布所需资料。
