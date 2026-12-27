# v1.0.0 发布文案

以下文案可直接用于 GitHub 仓库简介和 Release 页面；数字和说法均以发版时的官方页面为准。

## GitHub 仓库简介（About）

> Bob 的 PaddleOCR 在线 OCR 插件：每日 20,000 页免费额度，单模型支持 50 种语言的高精度识别，纯 JavaScript、无本地模型。

## Release 标题

> PaddleOCR 在线 v1.0.0｜每日 20,000 页免费额度，高精度多语言 Bob OCR

## Release 正文

**截图给 Bob，PaddleOCR 来认字。**

把百度开源的 **PaddleOCR** 接入 Bob：截图、剪贴板图片或访达选图，直接交给百度 AI Studio 托管的 PaddleOCR 服务，几秒拿回文字。纯 JavaScript 插件，不需要本地模型、Python 或后台服务。

### ✨ 为什么值得装上

- 💰 **每日 20,000 页免费额度**：按 [AI Studio 官方配额规则](https://ai.baidu.com/ai-doc/AISTUDIO/Xmjclapam)，每个用户、每个模型每日可解析 20,000 页；个人日常使用约等于免费。（额度、模型和规则可能调整，以官方页面为准。）
- 🌍 **高精度多语言识别**：默认 `PP-OCRv6` 单模型支持 50 种语言——中文、英文、日文及 46 种拉丁语系语言；内置 `PP-OCRv5` 兼容备选。
- ⚡ **截图即用**：安装后照常触发 Bob 的“截图 OCR”或“访达选图 OCR”，不用另开网页。
- 🔐 **用自己的令牌**：令牌只填在 Bob 设置里，发布包不含令牌、遥测或广告。
- 🧩 **开源可控**：MIT 许可，纯 JavaScript，代码和构建、测试脚本都在仓库中。

### 📦 安装

1. 下载本 Release 的 `BobAIStudioOCR-1.0.0.bobplugin`，双击安装到 Bob（需要 Bob 1.22.1+）。
2. 登录 [AI Studio](https://aistudio.baidu.com/paddleocr/task)，从 [Access Token 页面](https://aistudio.baidu.com/account/accessToken)复制你自己的访问令牌。
3. 打开 **Bob → 设置 → OCR → 服务 → PaddleOCR 在线（AI Studio）**，粘贴令牌，选择模型并保存。
4. 点击“验证”。验证会提交插件内置的合成测试图，消耗一次额度，但不会上传你的截图。

完整说明、隐私与数据流见仓库 [README](README.md)。

> 非官方项目，与百度、PaddleOCR 团队或 Bob 开发者没有隶属或背书关系。图片会直接上传到百度 AI Studio，请勿用于识别你不愿上传的敏感内容。
