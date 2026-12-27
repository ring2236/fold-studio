# Fold Studio · 叠页

Edit standalone HTML slides and documents in a browser. Double-click to rewrite text, drag to adjust the layout and reorder slides, and download HTML that keeps the original scripts.

**[Open the editor](https://ring2236.github.io/fold-studio/) · [Download the offline HTML](https://github.com/ring2236/fold-studio/releases/latest/download/Fold-Studio.html) · [中文](README.md)**

![The Fold Studio workspace with a five-slide cycling presentation](assets/editor.png)

## Quick start

The interface is in Simplified Chinese. Open the online editor or download `Fold-Studio.html` and open it in a recent desktop browser. No account, installation or API key is required.

1. Use **打开文件** to open a UTF-8 HTML file or drag one onto the window. The arrow beside this button opens examples and project controls.
2. Double-click text to edit. Press Enter to finish, Shift + Enter for a line break, and Esc to cancel. Drag a selected object, use the right handle to change width, and the corner handle to scale.
3. Reorder slides by dragging thumbnails. Use Alt + Up or Down with a focused thumbnail for keyboard reordering. Use the gear above the thumbnails to switch between a continuous document and sibling slide elements selected by CSS.
4. **交互** adds click-to-reveal answers, explanations, cycling text or a slider with a live calculation. **检查** flags possible clipping and asset dependencies. **预览** runs inline scripts in a sandboxed preview.
5. **导出 HTML** downloads a new webpage. **另存可编辑项目** in the file menu saves the original HTML, annotations, changes and settings in a `.fold.json` file. Keep project files private if the source contains private information.

Try the included [slide deck](examples/ride.html) and [article](examples/article.html).

## AI-assisted revisions

Use **圈选批注** to mark a region and write instructions. Export the task JSON, share it with a model of your choice and import its proposed patch. Fold checks the revision, permitted targets and field types. Review the changes and a visual comparison before applying them. The entire patch can be undone.

The editor does not call an AI service. Task files contain selected text, annotations, styles and interaction values. Inspect them before sharing. See the [patch guide](AI.md).

## Compatibility and privacy

- Best suited to standalone HTML with static content and inline assets. Common sibling structures such as `.slide`, `[data-slide]` and Reveal-style sections are detected. Long documents work as one scrollable canvas.
- Source scripts are paused during editing. Changes are written at source locations. Untouched markup and scripts are retained. Sorting moves complete sibling blocks and leaves hard-coded page numbers in scripts unchanged.
- Script-generated content, nested slide stacks, Canvas and text inside SVG are outside the direct editing model. External files are blocked on the canvas and in preview. Exports keep their original paths. Make sure relative assets are still available beside the downloaded file.
- Import processing happens in your browser. The editor does not upload your document. Drafts use local browser storage and may be cleared or unavailable. Use the project file for durable backups.
- **Preview and open only HTML you trust.** Exported HTML preserves original script behavior, including any network or storage access it implements. Validate the result in its intended browser.

## Development

Requires Node.js 22 or later. Run `npm ci` and `npm run build` to create `docs/index.html` and its identical offline copy `dist/Fold-Studio.html`. Run `npm run dev` to serve it on [localhost](http://127.0.0.1:4180).

Run `npx playwright install chromium` followed by `npm run check`. To use a locally installed Chrome, run `CHROME_CHANNEL=chrome npm run check`.

[Third-party notices](THIRD_PARTY_NOTICES.txt) · [Report a problem with a minimal, redacted example](https://github.com/ring2236/fold-studio/issues/new)
