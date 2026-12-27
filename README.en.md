# Fold Studio · 叠页

Edit standalone HTML reports, slides and articles in a browser. Double-click text, drag objects and export a copy with the original scripts. The interface is in Simplified Chinese.

**[Open the editor](https://ring2236.github.io/fold-studio/) · [Try a report](https://ring2236.github.io/fold-studio/?demo=report) · [Chrome extension](EXTENSION.md) · [Offline HTML](https://github.com/ring2236/fold-studio/releases/latest/download/Fold-Studio.html) · [中文](README.md)**

[![A long report with a chapter outline and an editable SVG chart](assets/report.png)](https://ring2236.github.io/fold-studio/?demo=report)

## Quick start

1. Open the website and drag in a UTF-8 HTML file. Use **打开本地文件** to pick a file, or paste HTML on the home screen. A single Markdown code block also works. No account or installation is required.
2. Double-click text. Press Enter to finish, Shift + Enter for a line break and Esc to cancel. Drag an object, use the right handle to change its width or the corner handle to scale it.
3. Click **检查** to check for clipping and asset dependencies. Use **预览** to run trusted inline scripts in a sandboxed preview.
4. **导出 HTML** downloads a copy. The arrow beside **打开文件** opens a menu for copying the HTML source or saving a `.fold.json` project with the original, annotations, changes and settings. Keep project files private if they contain sensitive information.

## Examples

- [Report](https://ring2236.github.io/fold-studio/?demo=report). Use the chapter outline and search inside collapsed sections. Move between table cells with Tab or Shift + Tab. Double-click an SVG label, then preview the chart and switch dates. The preview attempts to return to your reading position. The exported page retains its original disclosure defaults.
- [Slides](https://ring2236.github.io/fold-studio/?demo=ride). Drag thumbnails to reorder slides, or use Alt + Up or Down on a focused thumbnail. Use **交互** to add explanations, click-to-reveal answers, cycling text or a slider with a live calculation.
- [Article](https://ring2236.github.io/fold-studio/?demo=article). Edit a highlighted phrase and try the original counter in preview.

## Choosing how to open files

The [web app](https://ring2236.github.io/fold-studio/) caches its public shell for offline use after a successful first load in supported browsers. **安装应用** offers a desktop shortcut or installation instructions. Browsers that support file handles can keep up to five recent entries on this device. Reopening may require permission.

The optional Manifest V3 [extension ZIP](https://github.com/ring2236/fold-studio/releases/latest/download/Fold-Studio-Extension.zip) is distributed through GitHub Releases. Unpack it, open `chrome://extensions`, enable developer mode and load the folder containing `manifest.json`. To open the on-disk source of the current local HTML tab, enable file URL access in extension details and click the toolbar icon. Otherwise, pick a file manually. Its only host permission is `file:///*`. The extension does not scrape websites. See Chrome’s [unpacked extension instructions](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world) and [file access controls](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions).

You can also open the [offline single file](https://github.com/ring2236/fold-studio/releases/latest/download/Fold-Studio.html). It starts with the slide demo. Click the logo to go home.

## AI-assisted revisions

Use **圈选批注** to mark content, specify a change and list what to preserve. Export the task JSON, share it with a model you choose and import its proposed patch. Fold verifies the revision, permitted targets and field types. Compare the before and after views before applying the patch. Undo works on the whole batch.

Fold does not call an AI service. Task files include selected text, annotations, styles and interaction values. Inspect them before sharing. See the [patch guide](AI.md).

## Compatibility and privacy

- Designed for static markup with inline assets. The editor recognizes common sibling slide structures such as `.slide`, `[data-slide]` and Reveal-style sections. The left sidebar settings let you use a continuous document or specify a CSS selector for slides.
- Edits use the original source locations. Sorting moves complete sibling blocks. Hard-coded slide indices in scripts remain unchanged.
- You can edit existing SVG `text` and `tspan` content. For recognized redraws targeting a literal element ID, an optional small helper reapplies an unambiguous exact label match in the same container. Numerical readings follow the original code by default. Editing text does not update formulas or geometry.
- Embedded images can be enlarged. Simple single-source image elements can be replaced with PNG, JPEG, WebP, GIF or AVIF files up to 8 MB each.
- Content created entirely at runtime, nested slide stacks, Canvas drawings and framework applications may not be editable. The editor and preview restrict external dependencies. Exports retain the original URLs and relative paths.
- Imports stay in your browser. The editor does not upload your document. Drafts use local browser storage and may be cleared or unavailable. Keep project backups.
- **Preview and open only HTML you trust.** Exported pages retain the original scripts, including any network or storage access they implement. Check the result in the target browser.

## Development

Use Node.js 22 or later. Run `npm ci` and `npm run build` to create the hosted app in `docs/`, the offline copy in `dist/Fold-Studio.html`, the unpacked extension in `dist/extension/`, the extension ZIP and checksums. Run `npm run dev` to serve the editor on [localhost](http://127.0.0.1:4180).

Run `npx playwright install chromium` followed by `npm run check:all`. For browser tests using an existing desktop Chrome installation, use `CHROME_CHANNEL=chrome npm run check`. Extension tests use a temporary Playwright Chromium profile and invoke the registered action handler.

[Third-party notices](THIRD_PARTY_NOTICES.txt) · [Report a problem with a minimal redacted example](https://github.com/ring2236/fold-studio/issues/new)
