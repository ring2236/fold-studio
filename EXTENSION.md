# 从浏览器打开本地 HTML

只想改一个文件时，直接把文件拖进[在线编辑器](https://ring2236.github.io/fold-studio/)即可。如果手上是 AI 生成的代码，在首页按 `⌘ / Ctrl + V` 粘贴，编辑完可从文件菜单复制源码。这两种用法都免安装。

| 你通常怎么打开文件 | 合适的入口 |
| --- | --- |
| 从 Finder 或文件夹拖进浏览器 | [在线版](https://ring2236.github.io/fold-studio/)，支持的浏览器可以从「最近打开」再次读取原文件 |
| 想从桌面启动 | 在在线版首页点「安装应用」，也可以收藏网址。完成首次在线加载后可离线使用 |
| 已经在 Chrome 中打开了本地 HTML | 使用下方扩展。点击工具栏图标，在新标签中编辑磁盘上的源文件 |

桌面应用会向支持的浏览器和系统声明 `.html` 与 `.htm` 的打开方式。具体选项取决于系统、浏览器和用户授权。[Chrome 的文件处理说明](https://developer.chrome.com/docs/capabilities/web-apis/file-handling)

## 安装 Chrome 扩展

扩展使用 Manifest V3，目前通过 GitHub Releases 分发，尚未上架 Chrome 应用商店。

1. 下载 [Fold-Studio-Extension.zip](https://github.com/ring2236/fold-studio/releases/latest/download/Fold-Studio-Extension.zip)，解压到打算长期保留的文件夹。如果已有解压目录，可直接用它。
2. 在 Chrome 地址栏输入 `chrome://extensions`，打开「开发者模式」，点「加载已解压的扩展程序」，选择直接包含 `manifest.json` 的目录。[Chrome 加载步骤](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world)
3. 需要从当前本地标签页直接读取文件时，在叠页的「详细信息」里检查「允许访问文件网址」。也可以保持关闭，每次手动选择文件。[Chrome 文件访问说明](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions)
4. 在工具栏固定「叠页 Fold Studio」。用浏览器打开一份可信的本地 HTML，点击扩展图标。也可以试 `⌘ / Ctrl + Shift + Y`。若快捷键有冲突，可在 `chrome://extensions/shortcuts` 中配置。
5. 在新标签中双击文字，点「预览」检查交互，再点「导出 HTML」生成副本。需要留存批注和设置时，请另存 `.fold.json` 项目。

升级时用新版解压内容替换原扩展目录中的文件，在扩展管理页点击重新加载。建议先另存重要项目。移除扩展或更换目录可能使旧草稿无法访问。

## 权限与边界

- [清单](extension/manifest.json)只声明 `file:///*` 这项主机权限。它在浏览器层面可覆盖本地文件，请按需要授权。没有申请普通网站、浏览历史或后台注入权限。
- [扩展后台](extension/worker.js)只在触发工具栏操作时检查当前标签。只尝试打开本机的 `file:///… .html` 或 `.htm`，不抓取线上网站或当前标签运行后的 DOM。其他场景会显示文件选择页。
- 源文件在扩展进程内临时交给新标签。地址栏不带路径或原文。交接仅允许目标标签读取一次，超时后请重新打开。扩展不向在线版传送文件，扩展与在线版的草稿各自保存在本机。
- 编辑时脚本暂停。信任文件后可以在[隔离预览页](extension/preview.html)运行内联脚本。独立导出文件保留原脚本及其能力，请仅打开可信文件。
- 适合内联资源的 UTF-8 单文件 HTML。依赖网络、相邻文件或框架实时生成界面的页面可能显示不完整。导出后请保留相关资源的相对位置。

## 从源码构建

在仓库根目录运行 `npm ci` 和 `npm run build`，再加载 `dist/extension/`。生成的扩展 ZIP、独立 HTML 和 `SHA256SUMS` 都在 `dist/` 中。安装 Playwright Chromium 后，运行 `npm run test:extension` 可在临时 Chromium 配置中验证解压、操作处理函数、文件交接、预览和导出。
