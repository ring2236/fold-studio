# 叠页 Fold Studio

直接在浏览器里编辑 HTML。双击改字、拖动排版，保留原有脚本。适合交互报告、幻灯片、文章和 AI 生成的独立网页。

**[打开在线编辑器](https://ring2236.github.io/fold-studio/)　·　[体验长报告](https://ring2236.github.io/fold-studio/?demo=report)　·　[浏览器扩展](EXTENSION.md)　·　[单文件离线版](https://github.com/ring2236/fold-studio/releases/latest/download/Fold-Studio.html)　·　[English](README.en.md)**

[![叠页首页，可以打开本地文件、粘贴源码或进入三个示例](assets/home.png)](https://ring2236.github.io/fold-studio/)

## 一分钟上手

1. 打开[在线版](https://ring2236.github.io/fold-studio/)，无需账号或安装。拖入 UTF-8 编码的 `.html`、`.htm` 或 `.fold.json`。如果拿到的是代码，在首页直接粘贴，支持完整的 Markdown HTML 代码块。
2. 双击文字修改。拖动选中的对象，拖右侧手柄调宽度，拖右下角等比缩放。点「选上一级」调整整个容器。
3. 通过左侧目录查找长文内容，或拖动幻灯片缩略图换序。点「检查」核对可能的越界和外部资源依赖。
4. 点击「预览」试用交互。画布编辑时暂停脚本，预览只应打开你信任的文件。
5. 「导出 HTML」下载副本，保留原文件。也可以点「打开文件」旁的下拉箭头，复制修改后的 HTML 源码，或另存可编辑项目。

## 试试三份示例

| 示例 | 可以动手试的操作 | 源文件 |
| --- | --- | --- |
| [潮汐观察站](https://ring2236.github.io/fold-studio/?demo=report) | 搜索「相差最大的那组」，跳进折叠区。再到第二章双击「水位（米）」，改完预览并切换日期 | [长报告](examples/report.html) |
| [十分钟骑行圈](https://ring2236.github.io/fold-studio/?demo=ride) | 拖动缩略图、写讲稿，插入一个可操作的滑块实验 | [幻灯片](examples/ride.html) |
| [窗边植物笔记](https://ring2236.github.io/fold-studio/?demo=article) | 修改段落中的强调文字，预览时试用原来的计数按钮 | [文章](examples/article.html) |

[![连续长报告的章节目录与可编辑 SVG 图表](assets/report.png)](https://ring2236.github.io/fold-studio/?demo=report)

### 长报告与图表

- **目录与搜索**　按章节定位，展开子目录可跳到小标题、表格、折叠区和图片。长文搜索会打开匹配项所在的折叠区。临时展开状态和阅读宽度仅作用于编辑视图。预览会尽量返回当前阅读位置。
- **表格与图片**　双击文字后用 `Tab` 或 `Shift + Tab` 在可编辑单元格间移动。双击内嵌图片可放大查看。选中普通 `img` 可替换为 8 MB 以内的 PNG、JPEG、WebP、GIF 或 AVIF。多源图片保留原有资源配置。
- **动态图表**　支持编辑源文件里已有的 SVG `text` 和 `tspan`。对于能识别的按元素 ID 重绘的容器，「重绘后保留文字」会在导出时追加一小段脚本，仅在原容器中按标签和完整原文唯一匹配。可在属性栏关闭。纯数字默认保留脚本计算结果，文字修改不会重算数据或图形。

### 幻灯片和交互

叠页会识别常见的 `.slide`、`[data-slide]` 和 Reveal 风格的同级页面。识别有误时，点左栏设置切换「长网页」，或指定 `.deck > article` 等 CSS 选择器。页面元素需要有相同父元素和明确的结束标签。讲稿支持 `data-notes`、直接子元素 `aside.notes` 和隐藏的 `aside`，嵌套富文本讲稿会保留原结构。

「交互」面板可为普通文字添加点击揭晓、解释和轮换表述，也可以插入线性、平方或百分比滑块实验。新增交互随导出网页保存。

<details>
<summary>查看幻灯片工作区</summary>

![缩略图、演示页面、备注和属性面板](assets/editor.png)

</details>

### 和 AI 协作

按 `C` 圈选对象，写下修改要求和必须保留的内容。把任务 JSON 交给自己选择的 AI。导回改动时，编辑器会检查版本、目标和字段，显示文字差异及首个改动处的前后对照。确认后才应用，整批改动可以撤销。

编辑器不会自动调用模型，也不需要 API 密钥。任务 JSON 包含所选对象的文字、已设置的样式、交互值和批注，分享前请核对。[查看提示词和改动格式](AI.md)

<details>
<summary>查看改动审阅界面</summary>

![同一页修改前后的切换和逐字段差异](assets/review.png)

</details>

## 日常使用

| 入口 | 适用场景 |
| --- | --- |
| [在线版](https://ring2236.github.io/fold-studio/) | 在浏览器内编辑。支持文件句柄的浏览器可记录最近打开的 5 个文件，再次读取时可能需要授权 |
| 首页「安装应用」 | 方便从桌面启动。在支持的环境中，首次完整加载后可离线重新打开 |
| [Chrome 扩展](EXTENSION.md) | 已在浏览器里打开本地 HTML 时，点击工具栏图标，在新标签中读取原始文件。通过 GitHub Releases 分发，尚未上架应用商店 |
| [独立离线版](https://github.com/ring2236/fold-studio/releases/latest/download/Fold-Studio.html) | 下载后直接打开，无需服务器或 CDN。默认进入演示示例，点左上角图标可回首页 |

## 保存与隐私

- **导出 HTML** 生成可以独立打开的副本，保留原文脚本及讲稿，不带编辑器、AI 批注和预览中的临时点击状态。
- **另存项目** 生成 `.fold.json`，含原文、修改、页序、讲稿、设置和批注，适合备份或换设备。请按原文件的敏感程度保管。
- **本机草稿** 按原文内容保存。重新打开相同原文时可恢复。文件菜单可清除当前草稿。首页「清空列表」只清除最近文件记录。隐私模式、存储限额和清理站点数据都可能影响本机记录。

编辑器在本机处理文件，不会主动上传原文。在线版由 GitHub Pages 提供，离线缓存只包含公开的应用页面、清单和图标。对敏感材料可使用独立离线版。

**请只预览和打开可信的 HTML。** 隔离预览限制外部依赖、弹窗、存储等功能。独立导出文件仍会运行原脚本，包括原脚本中的网络和存储操作。请在目标浏览器中复核最终副本。

## 快捷键

| 操作 | 快捷键 |
| --- | --- |
| 首页粘贴源代码 / 打开文件 | `⌘ / Ctrl + V` / `⌘ / Ctrl + O` |
| 在长文中查找 | `⌘ / Ctrl + F` |
| 编辑完成 / 取消 / 换行 | `Enter` / `Esc` / `Shift + Enter` |
| 表格下一格 / 上一格 | `Tab` / `Shift + Tab` |
| 插入文本框 / 圈选批注 | `T` / `C` |
| 微调位置 | 方向键，按住 `Shift` 每次移动 10 px |
| 调整页序 | 聚焦左栏缩略图后按 `Alt + ↑ / ↓` |
| 撤销 / 重做 | `⌘ / Ctrl + Z` / `⌘ / Ctrl + Shift + Z` |
| 导出 HTML / 另存项目 | `⌘ / Ctrl + S` / `⌘ / Ctrl + Shift + S` |

## 兼容范围

推荐近期桌面 Chrome 或 Edge。手机可用来查看、修改文字和预览。精细拖动和快捷键建议使用桌面设备。

- 编辑和隔离预览优先支持内联 CSS、脚本和图片。相对路径、外部脚本与远程地址会原样保留，导出时不会打包这些资源。
- 直接编辑依赖原始 HTML 中的静态元素。仅在运行时生成的节点、Canvas 绘图、嵌套演示栈或完整框架应用可能无法直接编辑。并非所有重绘逻辑都能识别。
- 调整页序会移动完整页面，原脚本里的固定页码或索引保持不变。已有内容安全策略也可能限制新增内联交互。请特别检查跳转和数据切换。
- 原始元素可以改字和排版，新增对象可以删除。编辑器不会随意移除原脚本可能引用的节点。

## 开发与测试

需要 Node.js 22 或更高版本。

```sh
npm ci
npm run build
npm run dev
```

访问 [127.0.0.1:4180](http://127.0.0.1:4180)。构建生成 `docs/` 在线应用、`dist/Fold-Studio.html` 单文件、`dist/extension/` 扩展目录、`dist/Fold-Studio-Extension.zip` 和 `dist/SHA256SUMS`。

```sh
npx playwright install chromium
npm run check:all
```

`npm test` 运行模型测试。`CHROME_CHANNEL=chrome npm run check` 可以用已安装的 Chrome 验证网页、编辑和离线流程。扩展测试使用 Playwright Chromium 临时配置，调用注册的扩展操作处理函数。

- [解析与导出](src/model.js) 使用 parse5 记录原始标签和文字的位置。
- [文档目录](src/outline.js)、[重绘文字](src/redraw.js)、[项目校验](src/project.js)、[扩展后台](extension/worker.js) 各自独立。
- [第三方声明](THIRD_PARTY_NOTICES.txt) 包含 parse5、entities 和 Lucide 的许可文本。

欢迎[提交 Issue](https://github.com/ring2236/fold-studio/issues/new)。请附上浏览器版本、复现步骤和脱敏后的最小 HTML。
