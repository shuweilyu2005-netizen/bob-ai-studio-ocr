# 发布说明

本文给仓库维护者使用。插件用户只需要看 [README](README.md)。

Bob 的[发布插件](https://bobtranslate.com/plugin/quickstart/publish)页面要求把项目放在 GitHub、添加 `bobplugin` topic，并可从仓库根目录的 `appcast.json` 或最新 GitHub Release 获取插件包。发布前请按下面顺序操作。

## 0. 使用准备好的发布文案

[RELEASE_NOTES.md](RELEASE_NOTES.md) 中已备好 GitHub 仓库简介、Release 标题和正文，包含“每日 20,000 页免费额度”“单模型支持 50 种语言的高精度识别”等亮点，并附官方来源与额度说明。**这些是吸引人的宣传词，不是保证**：发版前请重新核对[官方配额规则](https://ai.baidu.com/ai-doc/AISTUDIO/Xmjclapam)和[模型介绍](https://www.paddleocr.ai/latest)，不要改成“完全免费”“无限额度”等无法保证的说法。

## 1. 先确定公开身份

- 当前 `plugin/info.json` 中的 `identifier` 是 `com.bobaiocr.aistudio`，`author` 是 `Bob AI Studio OCR contributors`。
- 如果希望使用自己的域名或 GitHub 命名空间，请在**首次公开发布前**修改。`identifier` 只能包含数字、小写字母和点；发布后再改会被 Bob 当成另一个插件，旧版本收不到更新。不要在公开元数据中填私人邮箱、家庭住址等信息。
- 本仓库的 `LICENSE` 使用 MIT，版权人也是匿名化的贡献者名称；可按需要调整。

## 2. 补上仓库地址

确认 GitHub 仓库地址（示例中写作 `OWNER/REPO`）后，在 `plugin/info.json` 中加入：

```json
  "homepage": "https://github.com/OWNER/REPO",
  "appcast": "https://raw.githubusercontent.com/OWNER/REPO/main/appcast.json",
```

`appcast` 用于 Bob 内检查更新；如果没有它，Bob 的第三方插件列表仍可在有 GitHub Release 的情况下发现插件，但无法自动检查后续更新。这两个字段会影响最终包，所以要在生成发布包**之前**加好。

## 3. 提高版本号并检查

发布新版本时同时修改：

- `plugin/info.json` 的 `version`（如 `1.0.1`）
- `CHANGELOG.md`（如有）
- `appcast.json` 的 `versions[0]`（见下文）

然后运行全部检查：

```bash
node --test tests/test_plugin.js
python3 -m unittest discover -s tests -p 'test_*.py'
python3 scripts/build_plugin.py
```

构建脚本会生成 `dist/BobAIStudioOCR-<version>.bobplugin`，并打印 SHA-256。这个包**按设计不包含令牌**；构建脚本在 `apiToken.defaultValue` 非空时会直接失败。不要通过修改脚本或模板绕过这个限制来发布个人令牌。

## 4. 生成 `appcast.json`

将下面的示例保存为仓库根目录的 `appcast.json`，然后替换 `OWNER`、`REPO`、版本、说明、SHA、时间戳。`timestamp` 使用毫秒时间戳。`sha256` 和包内 `version` 必须与对应下载包严格一致；`identifier` 和 `minBobVersion` 必须与 `plugin/info.json` 一致。

```json
{
  "identifier": "com.bobaiocr.aistudio",
  "versions": [
    {
      "version": "1.0.0",
      "desc": "首个公开版本：使用自己的 AI Studio 令牌，支持 PP-OCRv6 / PP-OCRv5。",
      "sha256": "<填入上一步打印的 SHA-256>",
      "url": "https://github.com/OWNER/REPO/releases/download/v1.0.0/BobAIStudioOCR-1.0.0.bobplugin",
      "minBobVersion": "1.22.1",
      "timestamp": 1798374000000
    }
  ]
}
```

版本按新到旧排列。以后发布时，把新版本放在 `versions` 最前面，保留旧版本供旧版链接下载。`dist/` 和 `*.bobplugin` 已被 `.gitignore` 排除：包应作为 GitHub Release 附件上传，而不是提交到源码树。

## 5. 提交、打标签、发布

1. 提交 `plugin/`、`appcast.json` 等公开文件并推送到 `main`（或其他默认分支；若分支名不同，要同步修改 `appcast` URL）。
2. 添加 Git tag，例如 `v1.0.0`，然后推送 tag。
3. 在 GitHub 的 **Releases** 中使用该 tag 新建 Release，上传**刚刚这次构建**的 `dist/BobAIStudioOCR-1.0.0.bobplugin`。
4. 检查 Release 附件和 `appcast.json` 的 SHA-256 完全一致。

上传前可以再一次确认包内令牌默认为空（只打印安全检查结果，不打印任何凭据）：

```bash
python3 - <<'PY'
import json, zipfile
from pathlib import Path
package = next(Path("dist").glob("*.bobplugin"))
with zipfile.ZipFile(package) as archive:
    info = json.loads(archive.read("info.json"))
token = next(o for o in info["options"] if o["identifier"] == "apiToken")
print("package:", package.name)
print("apiToken.defaultValue is empty:", not str(token.get("defaultValue", "")).strip())
PY
```

## 6. 添加 topic 并确认收录

在 GitHub 仓库设置中添加 **`bobplugin`** topic。Bob 的第三方插件列表每天会抓取带该 topic 的仓库；它读取仓库根目录的 `appcast.json`，找不到时回退到最新 Release。保证仓库不是 fork（或者按 Bob 文档新建独立仓库）。

## 发布前隐私检查清单

- [ ] 没有提交任何真实访问令牌；`apiToken.defaultValue` 为空。
- [ ] 没有上传旧的自用 `.bobplugin`（其中可能含令牌）。
- [ ] 没有私人截图、个人绝对路径、用户名、邮箱或本机应用数据目录。
- [ ] 不把完整工作区或无关项目加入仓库；只提交本插件项目。
- [ ] 如曾意外公开令牌：立刻在 AI Studio 撤销/重置，并删除对应的 Git 历史、Release 附件和缓存；只删当前文件不够。
- [ ] README 说明了图片会发送到百度 AI Studio、会消耗额度，以及令牌由用户自己填写。
