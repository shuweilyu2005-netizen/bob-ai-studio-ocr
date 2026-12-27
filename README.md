# PaddleOCR 在线（AI Studio）— Bob OCR 插件

一个开源的 Bob 文本识别插件。它直接调用百度 AI Studio 托管的 PaddleOCR 异步任务接口，把 Bob 的截图或图片转换成文字。插件只有 JavaScript，不需要本地模型、Python 环境或后台服务；**每位用户使用自己的 AI Studio 访问令牌**。

> 非官方项目，与百度、PaddleOCR 团队或 Bob 开发者没有隶属或背书关系。PaddleOCR、AI Studio、Bob 等名称归其各自权利人所有。

## 特性

- 内置 `PP-OCRv6`（默认）和 `PP-OCRv5`（兼容备选）两个文字识别模型。
- 只把识别到的文字返回给 Bob，不返回坐标框或版面数据。
- Bob 设置中的“验证”按钮会用内置合成测试图实际检查当前模型，并在当前模型不可用时提示可用的备选模型。
- 访问令牌保存在 Bob 的设置中，不包含在发布包里；插件代码不包含遥测、广告或自建服务器。
- 无需本地桥接服务、LaunchAgent 或额外的模型文件。

## 环境要求

- macOS 和 Bob 1.22.1 或更新版本。
- 一个百度 AI Studio 账号及属于你自己的访问令牌。
- 可访问 `paddleocr.aistudio-app.com` 的网络。识别会消耗该 AI Studio 账号的服务额度，请留意官方额度规则。

## 安装与配置

### 1. 获取自己的 AI Studio 访问令牌

1. 登录或注册[百度 AI Studio](https://aistudio.baidu.com/paddleocr/task)。每人应使用自己的账号和令牌，不要借用或共享令牌。
2. 打开 [AI Studio Access Token 页面](https://aistudio.baidu.com/account/accessToken)，复制页面中属于你的访问令牌；也可以在 PaddleOCR 任务页的“API 调用示例”中查看 `TOKEN`。相关接口说明见[官方 API 文档](https://ai.baidu.com/ai-doc/AISTUDIO/Kmfl2ycs0)。
3. 只复制令牌本身。插件会自动去掉首尾空白、外层引号以及 `Bearer ` 或 `token ` 前缀。

> 访问令牌相当于你 AI Studio 账号的凭据。不要发到 Issue、聊天、截图或仓库里。若怀疑泄露，请立即在 AI Studio 令牌页面撤销或重置。

### 2. 安装插件

1. 在本仓库的 **Releases** 页面下载 `BobAIStudioOCR-<version>.bobplugin`。
2. 双击下载的文件，在 Bob 的提示中确认安装。
3. 打开 **Bob → 设置 → OCR → 服务**，点击添加按钮，选择 **PaddleOCR 在线（AI Studio）**。
4. 在 **AI Studio Access Token** 中粘贴自己的令牌；按需选择模型并保存。
5. 点击 **验证**。验证会先检查令牌，再用插件内置的合成测试图（1180×600，只有几行中英文测试文字）实际提交一次 OCR，因此会消耗一次云端额度；它不会上传你的截图。若当前模型不可用，插件会再测试其它内置模型并提示你手动切换，但不会自动修改已保存的模型。

安装后即可照常通过 Bob 的“截图 OCR”或“访达选图 OCR”使用本插件。

## 模型与限制

| 模型 | 用途 |
|---|---|
| `PP-OCRv6`（默认、推荐） | 当前推荐模型；官方标注支持 50 种语言。插件在 Bob 的语言菜单中声明了 18 个常用语言代码。 |
| `PP-OCRv5`（兼容备选） | 结果同为 `ocrResults` 结构，语言菜单为 `auto`、简体中文、繁体中文、英文、日文。 |

- **模型列表是静态的。** AI Studio 没有公开的“可用模型列表 API”，Bob 的菜单也只能在安装前静态声明。若官方发布或下线模型，需要更新 `plugin/main.js` 的 `COMPATIBLE_MODELS` 和 `plugin/info.json` 的菜单并重新发布版本。当前的“验证”只覆盖内置模型，不会自动发现新模型。
- **只解析通用文字识别结果。** 插件读取 `ocrResults[].prunedResult.rec_texts`。`PaddleOCR-VL`、`PP-StructureV3` 等不同家族的版面解析或 Markdown 结果不兼容，需要另写结果适配。
- **只返回文字。** 不返回坐标框、分段、表格或版面结构。
- **有超时限制。** 单次 OCR 等待最多约 285 秒；云端排队时可能需要较长时间。繁忙或额度用完时会返回对应错误。
- **免费额度以官方为准。** 本插件不提供额度、代理或共享令牌。

## 隐私与数据流

```text
Bob 截图 / 剪贴板图片 / 访达选图
  → 本插件 main.js
  → POST https://paddleocr.aistudio-app.com/api/v2/ocr/jobs
  → 轮询任务状态
  → 下载 AI Studio 返回的预签名 JSONL 结果
  → 提取 rec_texts
  → 只把识别文字返回给 Bob
```

- **图片会离开本机。** 待识别的图片会直接上传到百度的 AI Studio 服务，并受百度及 AI Studio 的条款和数据处理规则约束。本插件没有开发者自建服务器，也无法控制百度的数据保留或使用方式。请不要用它识别你不愿上传到第三方的密码、证件、财务资料等内容。
- **令牌的使用范围。** 访问令牌只作为 `Authorization` 请求头发送给 `paddleocr.aistudio-app.com`。下载预签名的结果地址时不会携带令牌。插件不会把令牌写入日志或识别结果。
- **验证的图片。** “验证”提交的是仓库自带的合成 `plugin/probe.png`，不包含用户的截图或识别内容。这一步会消耗一次额度。
- **插件自身的存储和日志。** 插件本身不保存图片或识别结果；写入 Bob 日志的调试信息只有模型名称和识别行数，不包含令牌、图片或识别正文。Bob 是否按自身设置保存 OCR 历史，由 Bob 的偏好设置决定。
- **没有遥测。** 插件代码不包含统计、追踪或广告，也不向开发者或其它第三方发送数据。

## 常见问题

**提示令牌无效或已经过期？**  
确认复制的是你自己的 AI Studio 访问令牌，而不是模板里的 `<TOKEN>` 占位文字；然后重新粘贴并保存。

**提示额度用完或请求过多？**  
通常是当前 AI Studio 账号达到配额或服务繁忙。稍后重试，或查看官方额度规则；用其他人的令牌并不会绕过你账号的配额。

**验证提示当前模型不可用？**  
可在“模型”菜单中手动改选仍可用的内置模型，或等待官方恢复。如果两个内置模型都不可用，需要更新插件以支持当时的可用模型。

**为什么没有未来新模型的选项？**  
见上面的“模型与限制”。维护者确认新模型与当前结果结构兼容后，需要把模型名加入列表并发布新版本。

## 开发与构建

需要 Python 3.9+ 构建插件；JavaScript 测试需要 Node.js 18+。运行时不需要 Python 或 Node。

```text
plugin/
  info.json         插件元信息、菜单和空令牌选项
  main.js           全部运行时逻辑
  probe.png         验证用合成测试图
scripts/build_plugin.py   生成无令牌 .bobplugin
tests/
  test_plugin.js    JavaScript 逻辑测试
  test_build.py     构建与防盗用令牌测试
  api_probe.py      用你自己的令牌直接探测 API
```

构建：

```bash
python3 scripts/build_plugin.py
# 生成 dist/BobAIStudioOCR-1.0.0.bobplugin 并打印 SHA-256
```

`scripts/build_plugin.py` 只打包 `info.json`、`main.js` 和 `probe.png`，并**会拒绝** `apiToken.defaultValue` 非空的构建，避免把开发者的个人令牌打进发布包。发布包默认令牌为空，由用户在 Bob 设置中填写自己的令牌。

测试：

```bash
node --test tests/test_plugin.js
python3 -m unittest discover -s tests -p 'test_*.py'
```

API 探针（可选，需要自己的令牌和一次云调用额度）：

```bash
PADDLEOCR_ACCESS_TOKEN="你的令牌" python3 tests/api_probe.py --model PP-OCRv6
```

探针默认上传合成图 `plugin/probe.png`。不要把真实令牌或私人截图写进命令历史、测试、Issue 或仓库。

## 发布

发布到 GitHub 的步骤、`appcast.json` 和 GitHub Release 的注意事项见 [RELEASING.md](RELEASING.md)。仓库添加 `bobplugin` topic 后，Bob 的第三方插件列表可以从 GitHub 发现这个项目。

## 参与贡献

欢迎提交 Issue 和 Pull Request。提交前请运行上面的测试，并确认 diff 中没有令牌、个人路径、私人截图或其他个人信息。对模型兼容性的改动，请附上使用合成测试图的实际结果。

## 许可证

[MIT](LICENSE)
