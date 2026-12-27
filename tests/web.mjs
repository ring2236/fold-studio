import { chromium } from 'playwright';
import { studioServer } from '../scripts/serve.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const web = process.env.FOLD_URL;
const server = web ? null : studioServer();
if (server) await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = web || 'http://127.0.0.1:' + server.address().port + '/fold-studio/';
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
const errors = [],
  requests = [];
page.setDefaultTimeout(8000);
page.on('pageerror', (err) => errors.push(String(err)));
const assets = ['index.html', 'manifest.webmanifest', 'fold-192.png', 'fold-512.png'].map(
  (s) => new URL(s, base).href,
);
const expected = new Set([base, ...assets, new URL('sw.js', base).href, new URL('?demo=report', base).href]);
context.on('request', (req) => {
  if (/^https?:/.test(req.url()) && (req.method() !== 'GET' || !expected.has(req.url())))
    requests.push(req.url());
});
const live = page.frameLocator('#live'),
  el = (s) => page.locator(s),
  click = (s) => el(s).click();
const type = async (text, key = 'Enter') => {
  await page.keyboard.insertText(text);
  await page.keyboard.press(key);
};
try {
  await page.goto(base);
  await el('#homeOpen').waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });
  const shell = await page.evaluate(async () => {
    const manifest = await (await fetch(document.querySelector('link[rel=manifest]').href)).json();
    const scope = (await navigator.serviceWorker.ready).scope;
    const keys = (await caches.keys()).filter((k) => k.startsWith('fold-studio:' + scope + ':'));
    return { manifest, scope, keys, urls: (await (await caches.open(keys[0])).keys()).map((r) => r.url) };
  });
  assert.equal(shell.scope, new URL('./', base).href);
  assert.equal(shell.keys.length, 1);
  assert.deepEqual(shell.urls.sort(), assets.sort());
  assert.deepEqual(shell.manifest.file_handlers[0].accept['text/html'], ['.html', '.htm']);
  for (const width of [390, 951, 1440]) {
    await page.setViewportSize({ width, height: width === 951 ? 792 : 900 });
    assert.equal(await el('#home').evaluate((el) => el.scrollWidth <= el.clientWidth), true);
  }
  console.log('Online home, responsive layouts, service worker and app manifest OK.');
  // Exercise the real handle/permission flow without touching the OS dialog or user files.
  await page.evaluate(
    async (text) => {
      const handle = await (
        await navigator.storage.getDirectory()
      ).getFileHandle('本机试读.html', { create: true });
      const writer = await handle.createWritable();
      await writer.write(text);
      await writer.close();
      window.showOpenFilePicker = async () => [handle];
    },
    await readFile('examples/article.html', 'utf8'),
  );
  await click('#homeOpen');
  await live.locator('#record').waitFor();
  await click('#goHome');
  await el('#recentList button').waitFor();
  assert.equal(await el('#recentList button span').textContent(), '本机试读.html');
  await page.reload();
  await click('#recentList button');
  await live.locator('#record').waitFor();
  await click('#goHome');
  await click('#recentClear');
  await el('#recent').waitFor({ state: 'hidden' });
  assert.equal(await el('#recentList button').count(), 0);
  console.log('File handle, reopen after reload, and clear recent files OK.');
  await click('#pasteCode');
  await el('#pastedHTML').fill('no HTML');
  await click('#modal [data-do=open]');
  await el('#modal #toast:visible').waitFor();
  const source =
    '<body><h2>甲</h2><table style="border-spacing:20px"><tr><td>甲</td><td> </td><td><b>丙</b></td></tr></table><h2>乙</h2><details><summary>展开查看</summary><p>藏在折叠区的文字</p></details><script>document.title="script ran"</script></body>';
  await el('#pastedHTML').fill('\x60\x60\x60html\n' + source + '\n\x60\x60\x60');
  await click('#modal [data-do=open]');
  await live.locator('td b').waitFor();
  assert.equal(await live.locator('script').count(), 0);
  await live.locator('td').first().dblclick();
  await type('新甲', 'Tab');
  await type('填补空格', 'Tab');
  await type('新丙');
  assert.equal(await live.locator('td').nth(1).textContent(), '填补空格');
  assert.equal(await live.locator('td b').textContent(), '新丙');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copiedHTML = text;
        },
      },
    });
  });
  await click('#examples');
  await click('[data-do=copySource]');
  assert.equal(
    await page.evaluate(() => window.copiedHTML),
    source.replace('<td>甲</td><td> </td><td><b>丙', '<td>新甲</td><td>填补空格</td><td><b>新丙'),
  );
  await click('#goHome');
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '<h1>直接粘贴</h1><p>含有文字</p>');
    document.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
    );
  });
  await live.getByText('直接粘贴', { exact: true }).waitFor();
  await click('#goHome');
  console.log('Paste dialog, raw paste event, empty and formatted table cells, and copy-as-source OK.');
  await context.setOffline(true);
  await page.goto(new URL('?demo=report', base).href);
  await el('[data-group="3"]').waitFor();
  assert.equal(await el('#outline [data-group]').count(), 4);
  assert.equal(await live.locator('details[open]').count(), 0);
  await el('#findText').fill('相差最大的那组');
  await el('#findText').press('Enter');
  assert.equal(await live.locator('#method details').evaluate((el) => el.open), true);
  await el('#findText').fill('');
  await click('#foldAll');
  assert.equal(await live.locator('details[open]').count(), 2);
  await click('#foldAll');
  await click('[data-group="0"]');
  const cells = live.locator('#log tbody td');
  await cells.first().dblclick();
  await type('02:00', 'Tab');
  await type('1.3', 'Shift+Tab');
  await page.keyboard.press('Enter');
  assert.equal(await cells.nth(0).textContent(), '02:00');
  assert.equal(await cells.nth(1).textContent(), '1.3');
  await el('#readingWidth').selectOption('390');
  assert.equal(await live.locator('body').evaluate(() => innerWidth), 390);
  await el('#readingWidth').selectOption('');
  await click('[data-group="1"]');
  const label = live.locator('#plot text').first();
  await label.dblclick();
  await live.locator('input.fs-label').waitFor();
  await type('相对水位（米）');
  assert.equal(await label.textContent(), '相对水位（米）');
  const pos = await el('#viewport').evaluate((el) => el.scrollTop);
  await click('#play');
  const preview = page.frameLocator('#show');
  await preview.locator('#plot').waitFor();
  await page.waitForFunction(() => document.querySelector('#show').contentWindow != null);
  await preview
    .locator('#plot')
    .evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  assert.ok((await preview.locator('body').evaluate(() => scrollY)) > 0);
  await preview.locator('#switch button').last().click();
  assert.equal(await preview.locator('#plot text').first().textContent(), '相对水位（米）');
  assert.match(await preview.locator('#peak').textContent(), /^第二天/);
  await click('#exit');
  assert.ok(Math.abs(pos - (await el('#viewport').evaluate((el) => el.scrollTop))) < 2);
  const [download] = await Promise.all([page.waitForEvent('download'), click('#save')]);
  const raw = await readFile(await download.path(), 'utf8');
  assert.match(raw, /<td>02:00<\/td><td>1\.3<\/td>/);
  assert.match(raw, /相对水位（米）/);
  assert.doesNotMatch(raw, /data-reading-position|data-fse=|<details open/);
  const original = await readFile('examples/report.html', 'utf8');
  assert.ok(raw.includes(original.match(/<script>[\s\S]*?<\/script>/)[0]));
  assert.deepEqual(
    await page.evaluate(async () =>
      (await (await caches.open((await caches.keys()).find((k) => k.startsWith('fold-studio:')))).keys())
        .map((r) => r.url)
        .sort(),
    ),
    assets,
  );
  // A pin stays attached to its live document node across a fold and a width change.
  await el('#findText').fill('相差最大的那组');
  await el('#findText').press('Enter');
  await el('#findText').fill('');
  await click('#props [data-do=target]');
  await el('[data-set="ai:request"]').fill('压缩这一句');
  await click('[data-do=pin]');
  const [tasks] = await Promise.all([page.waitForEvent('download'), click('[data-do=tasks]')]);
  const task = JSON.parse(await readFile(await tasks.path(), 'utf8'));
  assert.equal(task.targets.length, 1);
  const patch = {
    format: 'fold/patch@1',
    revision: task.revision,
    changes: [{ task: task.tasks[0].id, target: task.targets[0].id, text: { 0: '新说明' } }],
  };
  await click('#foldAll');
  await click('#foldAll');
  assert.equal(await live.locator('#method details').evaluate((el) => el.open), false);
  await click('.pinLink');
  assert.equal(await live.locator('#method details').evaluate((el) => el.open), true);
  await click('[data-do=pastePatch]');
  await el('#patchText').fill(JSON.stringify(patch));
  await click('#modal [data-do=apply]');
  const diff = page.frameLocator('#diffFrame iframe').locator('#method details p').first();
  await diff.waitFor();
  assert.equal(await diff.textContent(), '新说明');
  await click('#modal [data-do=before]');
  assert.match(await diff.textContent(), /相差最大的那组/);
  await click('#modal [data-do=after]');
  await click('#modal [data-do=apply]');
  assert.equal(await live.locator('#method details p').first().textContent(), '新说明');
  await click('#undo');
  assert.match(await live.locator('#method details p').first().textContent(), /相差最大的那组/);
  console.log('AI pin jump, exact task, folded before/after preview and undo OK.');
  await page.goto(base);
  await el('#homeOpen').waitFor();
  assert.equal(await el('#recent').isVisible(), false);
  console.log(
    'Offline relaunch, search in folds, table edits, width switch, live SVG redraw, preview and export OK.',
  );
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log('Only public shell GETs, no imported document requests or browser errors.');
} finally {
  await browser.close();
  server?.close();
}
