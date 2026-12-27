import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';

const root = await mkdtemp(join(tmpdir(), 'fold-ext-'));
const ext = join(root, 'unpacked');
const { mkdir } = await import('node:fs/promises');
await mkdir(ext);
for (const [name, bytes] of Object.entries(unzipSync(await readFile('dist/Fold-Studio-Extension.zip')))) {
  assert.match(name, /^[\w.-]+$/);
  await writeFile(join(ext, name), bytes);
}
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  viewport: null,
  acceptDownloads: true,
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--window-size=1440,987'],
});
context.setDefaultTimeout(6500);
const errors = [],
  requests = [];
context.on('page', (page) => page.on('pageerror', (e) => errors.push(String(e))));
context.on('console', (msg) => {
  if (msg.type() === 'error') console.log('browser:', msg.text().slice(0, 240));
});
context.on('request', (req) => {
  if (/^https?:/.test(req.url())) requests.push(req.url());
});
try {
  const worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  assert.deepEqual(await worker.evaluate(async () => (await chrome.permissions.getAll()).origins), [
    'file:///*',
  ]);
  assert.equal(await worker.evaluate(() => chrome.extension.isAllowedFileSchemeAccess()), true);
  const dir = worker.url().replace(/worker.js$/, '');
  const home = context.pages()[0] || (await context.newPage());
  async function action() {
    await home.bringToFront();
    const [p] = await Promise.all([
      context.waitForEvent('page'),
      worker.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        if (!chrome.action.onClicked.hasListener(openActive)) throw Error('Action handler missing');
        await openActive(tab);
      }),
    ]);
    await p.waitForURL((u) => u.href.startsWith(dir + 'editor.html'));
    await p.waitForFunction(() => location.hash === '');
    assert.equal(p.url(), dir + 'editor.html');
    return p;
  }
  const sample = await readFile('examples/report.html', 'utf8');
  const source = join(root, '测试 100% + #.HTML');
  await writeFile(source, sample);
  await home.goto(pathToFileURL(source).href + '?mode=read#compare');
  await home.locator('#switch button').last().click();
  assert.match(await home.locator('#peak').textContent(), /^第二天/);
  const editor = await action();
  await editor.locator('#outline:visible').waitFor();
  assert.equal(await editor.locator('#name').textContent(), '测试 100% + #.HTML');
  const live = editor.frameLocator('#live');
  assert.equal(await live.locator('script').count(), 0);
  assert.match(await live.locator('#peak').textContent(), /^第一天/);
  await editor.locator('[data-group="1"]').click();
  await editor.locator('#play').click();
  await editor.locator('#modal [data-do=apply]').click();
  const preview = editor.frameLocator('#show');
  await preview.locator('#switch button').last().click();
  assert.match(await preview.locator('#peak').textContent(), /^第二天/);
  assert.equal(await preview.locator('body').evaluate(() => !!window.chrome?.runtime?.id), false);
  assert.equal(await preview.locator('body').evaluate(() => self.origin), 'null');
  assert.equal(
    await preview.locator('body').evaluate(() => {
      try {
        localStorage.getItem('draft');
        return true;
      } catch {
        return false;
      }
    }),
    false,
  );
  assert.equal(
    await preview.locator('body').evaluate(() => {
      try {
        return !!top.document;
      } catch {
        return false;
      }
    }),
    false,
  );
  await editor.locator('#exit').click();
  const [download] = await Promise.all([editor.waitForEvent('download'), editor.locator('#save').click()]);
  assert.equal(await readFile(await download.path(), 'utf8'), sample);
  assert.equal(await readFile(source, 'utf8'), sample);
  assert.equal(await worker.evaluate(() => pending.size), 0);
  console.log(
    'Extension ZIP loads the local source via its registered action, previews without privileged APIs, exports original bytes.',
  );
  await editor.locator('#goHome').click();
  await editor.locator('[data-demo=ride]').click();
  await editor.locator('#thumbs .thumb.current').waitFor();
  await editor.locator('#play').click();
  await editor.locator('#playback:not([aria-busy]) #show').waitFor();
  await preview.locator('#start.active').waitFor();
  await editor.keyboard.press('ArrowRight');
  await preview.locator('#streets.active').waitFor();
  await editor.locator('#exit').click();
  console.log('A second preview accepts keyboard navigation without clicking the slide.');
  await home.goto('about:blank');
  const fallback = await action();
  await fallback.locator('#homeNote:visible').waitFor();
  assert.equal(await fallback.locator('#homeOpen').isVisible(), true);
  assert.equal(await fallback.locator('#installApp').isVisible(), false);
  assert.deepEqual(
    await worker.evaluate(() =>
      [
        'https://example.org/a.html',
        'file://host/share/index.htm',
        'file:///tmp/a.md',
        'file:///tmp/fold.pdf',
        'file:////remote/page.html',
        'file:///tmp/%00.html',
      ].map((url) => localFile({ url, active: true })),
    ),
    Array(6).fill(null),
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log('Fallback, local-file guards, one-time handoff and zero HTTP requests verified.');
} finally {
  await context.close();
  await rm(root, { recursive: true, force: true });
}
