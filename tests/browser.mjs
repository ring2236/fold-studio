import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const temp = await mkdtemp(join(tmpdir(), 'fold-browser-'));
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
  headless: true,
  args: ['--window-size=1440,987'],
});
const context = await browser.newContext({ viewport: null, acceptDownloads: true });
const page = await context.newPage(),
  errors = [],
  requests = [];
page.on('pageerror', (err) => {
  errors.push(String(err));
  console.error(err);
});
page.on('request', (req) => {
  if (!/^https?:/.test(req.url())) return;
  const base = process.env.FOLD_URL;
  const allowed = base
    ? [
        base,
        ...['manifest.webmanifest', 'sw.js', 'fold-192.png', 'fold-512.png', 'index.html'].map(
          (asset) => new URL(asset, base).href,
        ),
      ]
    : [];
  if (req.method() !== 'GET' || !allowed.includes(req.url())) requests.push(req.url());
});
page.setDefaultTimeout(5000);
const file = (path) => pathToFileURL(resolve(path)).href;
const studio = process.env.FOLD_URL || file('docs/index.html');
const live = page.frameLocator('#live');
const el = (selector) => page.locator(selector);
const byAction = (name) => el('[data-do="' + name + '"]').last();
const click = (s) => el(s).click();
const ready = async () => {
  await el('#thumbs .thumb.current:visible, #outline:visible').first().waitFor();
  await live.locator('body').waitFor();
};
const type = async (value) => {
  await page.keyboard.insertText(value);
  await page.keyboard.press('Enter');
};
const thumb = (i) => el('#thumbs .thumb').nth(i);
const expectPage = async (i) => {
  await page.waitForFunction(
    (n) => document.querySelector('#pageNum').innerText.split(' ')[0] === String(n).padStart(2, '0'),
    i,
  );
};
const change = async (name, value) => {
  const node = el('#props [data-set="' + name + '"]');
  await node.fill(String(value));
  await node.press('Tab');
};
async function download(fn, name) {
  const [f] = await Promise.all([page.waitForEvent('download'), fn()]);
  const path = join(temp, name);
  await f.saveAs(path);
  return { path, text: await readFile(path, 'utf8') };
}
async function load(name, input) {
  await el('#file').setInputFiles(input);
  await page.waitForFunction((n) => document.getElementById('name').textContent === n, name);
  await ready();
}
async function openHTML(name, html) {
  await load(name, { name, mimeType: 'text/html', buffer: Buffer.from(html) });
}
async function external(path, run) {
  const p = await context.newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  p.setDefaultTimeout(5000);
  try {
    await p.goto(file(path));
    await run(p);
  } finally {
    await p.close();
  }
}
async function drag(x, y, endX, endY) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(endX, endY, { steps: 15 });
  await page.mouse.up();
}
async function step(name, fn) {
  process.stdout.write(name + ' ... ');
  await fn();
  console.log('OK');
}
try {
  await page.goto(studio);
  if (await el('#home').isVisible()) await click('[data-demo=ride]');
  await ready();
  const original = await readFile('examples/ride.html', 'utf8');
  await step('Launch offline, detect 5 slides, load inert thumbnails and export original', async () => {
    assert.equal(await el('.thumb').count(), 5);
    assert.equal(await live.locator('script').count(), 0);
    await page.waitForFunction(() => document.querySelectorAll('.mini iframe').length >= 4);
    if (process.env.CAPTURE) {
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.mini iframe')].every((f) =>
          f.contentDocument.querySelector('section.active'),
        ),
      );
      await page.screenshot({ path: resolve(process.env.CAPTURE) });
    }
    const pristine = await download(() => click('#save'), 'original.html');
    assert.equal(pristine.text, original);
  });
  await step('Inline rich text, drag, undo and redo, numeric inspector and notes', async () => {
    const title = live.locator('#start h1');
    await title.dblclick({ position: { x: 52, y: 34 } });
    await live.locator('[contenteditable]').waitFor();
    await type('十五分钟');
    assert.equal(await title.textContent(), '十五分钟骑行圈');
    assert.equal(await title.locator('em').textContent(), '骑行圈');
    const b = await title.boundingBox();
    await drag(b.x + 46, b.y + 30, b.x + 75, b.y + 48);
    const moved = await title.evaluate((t) => t.style.translate);
    assert.match(moved, /px/);
    await click('#undo');
    assert.equal(await title.evaluate((t) => t.style.translate), '');
    await click('#redo');
    assert.equal(await title.evaluate((t) => t.style.translate), moved);
    await change('style:size', 88);
    assert.equal(await title.evaluate((t) => getComputedStyle(t).fontSize), '88px');
    await el('#speech').fill('自定义备注 & 草稿');
    await click('#review');
    await el('#checkStats').waitFor();
    await click('#dismiss');
  });
  await step('Pointer reorder, keyboard reorder and original scripts after export', async () => {
    const first = await thumb(0).boundingBox(),
      third = await thumb(2).boundingBox();
    await drag(first.x + 61, first.y + 42, third.x + 72, third.y + third.height - 13);
    await expectPage(3);
    assert.equal(await el('#speech').inputValue(), '自定义备注 & 草稿');
    await thumb(2).focus();
    await page.keyboard.press('Alt+ArrowUp');
    await expectPage(2);
    await click('#undo');
    await expectPage(3);
    const { path, text } = await download(() => click('#save'), 'rearranged.html');
    assert.ok(text.indexOf('id="streets"') < text.indexOf('id="start"'));
    assert.equal(text.slice(text.indexOf('<script>')), original.slice(original.indexOf('<script>')));
    assert.doesNotMatch(text, /fs-selected|data-fse/);
    await external(path, async (p) => {
      assert.equal(await p.locator('.slide.active').getAttribute('id'), 'streets');
      await p.locator('#next').click();
      assert.equal(await p.locator('.slide.active').getAttribute('id'), 'model');
      await p.locator('#delay').fill('4');
      assert.equal(await p.locator('#km').textContent(), '1.50');
      await p.locator('#next').click();
      assert.equal(await p.locator('.slide.active h1').textContent(), '十五分钟骑行圈');
      assert.equal(await p.locator('.slide.active aside').textContent(), '自定义备注 & 草稿');
    });
  });
  await step('Add text and slider, configure click-to-reveal, preview and download', async () => {
    await click('#insert');
    await live.locator('[contenteditable]').waitFor();
    await type('骑行安全提示');
    await click('#labEntry');
    await el('[data-set="effect"]').selectOption('reveal');
    await el('[data-set="fxValue"]').fill('查看提示');
    await byAction('widget').click();
    await change('widget:factor', 3);
    await el('[data-tab="format"]').click();
    await change('style:x', 970);
    await change('style:y', 481);
    await click('#play');
    const preview = page.frameLocator('#show');
    await preview.locator('#streets.active').waitFor();
    await el('#playback:not([aria-busy]) #show').waitFor();
    await page.keyboard.press('ArrowRight');
    await preview.locator('#model.active').waitFor();
    await preview.locator('#delay').fill('6');
    assert.equal(await preview.locator('#km').textContent(), '1.00');
    await click('#exit');
    const { path, text } = await download(() => click('#save'), 'experiment.html');
    assert.match(text, /data-fold-runtime="1"/);
    await external(path, async (p) => {
      await p.locator('#next').click();
      await p.locator('#next').click();
      const reveal = p.locator('[data-fold-fx="reveal"]');
      assert.equal(await reveal.getAttribute('aria-expanded'), 'false');
      await reveal.click();
      assert.equal(await reveal.getAttribute('aria-expanded'), 'true');
      await p.locator('[data-fold-widget] input').fill('7');
      assert.equal(await p.locator('[data-fs-output]').textContent(), '147');
    });
    await click('#remove');
    assert.equal(await live.locator('[data-fold-widget]').count(), 0);
    await click('#undo');
    assert.equal(await live.locator('[data-fold-widget]').count(), 1);
  });
  let projectPath;
  await step('AI pin, restricted tasks, version check, before/after, apply and undo', async () => {
    await thumb(0).click();
    await expectPage(1);
    await click('#comment');
    const title = live.locator('#streets h2'),
      box = await title.boundingBox();
    await page.mouse.click(box.x + 28, box.y + 19);
    await el('[data-set="ai:request"]').fill('把标题压缩为一个问题');
    await el('[data-set="ai:keep"]').fill('保留数字');
    await byAction('pin').click();
    assert.equal(await el('.pin').count(), 1);
    const { text } = await download(() => byAction('tasks').click(), 'tasks.json');
    const task = JSON.parse(text);
    assert.equal(task.targets.length, 1);
    assert.equal(task.targets[0].text[0], '出门前，先看这三件事');
    assert.doesNotMatch(text, /骑行安全提示|<script>|自定义备注/);
    const patch = {
      format: 'fold/patch@1',
      revision: task.revision,
      changes: [
        {
          task: task.tasks[0].id,
          target: task.targets[0].id,
          text: { 0: '出门看哪三件事？' },
          style: { size: 61 },
        },
      ],
    };
    await byAction('pastePatch').click();
    await el('#patchText').fill(JSON.stringify({ ...patch, revision: 'stale' }));
    await byAction('apply').click();
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('已变化'));
    assert.equal(await title.textContent(), '出门前，先看这三件事');
    await el('#patchText').fill(JSON.stringify(patch));
    await byAction('apply').click();
    assert.equal(await el('#diffs del').count(), 2);
    const diff = page.frameLocator('#diffFrame iframe').locator('#streets h2');
    await diff.waitFor();
    await page.waitForFunction(
      () =>
        document.querySelector('#diffFrame iframe').contentDocument.querySelector('#streets h2')
          .textContent === '出门看哪三件事？',
    );
    await byAction('before').click();
    assert.equal(await diff.textContent(), '出门前，先看这三件事');
    await byAction('after').click();
    assert.equal(await diff.textContent(), '出门看哪三件事？');
    if (process.env.CAPTURE_DIFF) await page.screenshot({ path: resolve(process.env.CAPTURE_DIFF) });
    await byAction('apply').click();
    assert.equal(await title.textContent(), '出门看哪三件事？');
    await click('#undo');
    assert.equal(await title.textContent(), '出门前，先看这三件事');
    await click('#redo');
    assert.equal(await title.textContent(), '出门看哪三件事？');
    const result = await download(() => click('#save'), 'applied.html');
    assert.doesNotMatch(result.text, /把标题压缩|保留数字|fold\/tasks/);
    const project = await download(async () => {
      await click('#examples');
      await byAction('project').click();
    }, 'deck.fold.json');
    projectPath = project.path;
    assert.equal(JSON.parse(project.text).state.pins.length, 1);
    await page.waitForFunction(() => document.getElementById('saved').textContent.includes('已存'));
  });
  await step(
    'Reload a local draft, reopen project with order, notes, annotations and experiments',
    async () => {
      await page.reload();
      if (await el('#home').isVisible()) await click('[data-demo=ride]');
      await byAction('restore').click();
      await live.locator('#streets.active').waitFor();
      assert.equal(await live.locator('#streets h2').textContent(), '出门看哪三件事？');
      await click('#examples');
      await byAction('article').click();
      await live.locator('#record').waitFor();
      await load('十分钟骑行圈.html', projectPath);
      assert.equal(await live.locator('#streets h2').textContent(), '出门看哪三件事？');
      assert.equal(await el('#pinCount').textContent(), '1');
      await thumb(2).click();
      assert.equal(await el('#speech').inputValue(), '自定义备注 & 草稿');
      assert.equal(await live.locator('[data-fold-widget]').count(), 1);
    },
  );
  await step(
    'Re-edit a standalone export without a project file, preserve positions and reopen its slider',
    async () => {
      await load('experiment.html', join(temp, 'experiment.html'));
      await thumb(2).click();
      const widget = live.locator('[data-fold-widget]');
      await widget.locator('strong').click();
      await click('#labEntry');
      assert.equal(await el('[data-set="widget:factor"]').inputValue(), '3');
      await change('widget:factor', 4);
      assert.equal(await widget.locator('strong').textContent(), '100');
      await click('#undo');
      assert.equal(await widget.locator('strong').textContent(), '75');
      await click('#redo');
      await el('[data-tab="format"]').click();
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      );
      const before = await widget.boundingBox();
      await drag(before.x + 20, before.y + 25, before.x + 40, before.y + 25);
      const after = await widget.boundingBox();
      assert.ok(Math.abs(after.x - before.x - 20) < 2, JSON.stringify({ before, after }));
      assert.ok(Math.abs(after.y - before.y) < 2);
      const result = await download(() => click('#save'), 're-edited.html');
      assert.equal(result.text.match(/data-fold-runtime="1"/g).length, 1);
      await external(result.path, async (p) => {
        await p.locator('#next').click();
        await p.locator('#next').click();
        await p.locator('[data-fold-widget] input').fill('6');
        assert.equal(await p.locator('[data-fs-output]').textContent(), '144');
      });
    },
  );
  await step(
    'A long web page with inline markup, no false slides, original counter and literal pasted text',
    async () => {
      await load('article.html', resolve('examples/article.html'));
      assert.equal(await el('#railTitle').textContent(), '文档目录');
      assert.equal(await el('#outlineList [data-group]').count(), 3);
      await live.locator('em').dblclick();
      await type('下午三点 <3 & ☀️');
      const output = await download(() => click('#save'), 'article.html');
      assert.match(output.text, /<em>下午三点 &lt;3 &amp; ☀️<\/em>/);
      await external(output.path, async (p) => {
        assert.equal(await p.locator('em').textContent(), '下午三点 <3 & ☀️');
        await p.locator('#record').click();
        await p.locator('#record').click();
        assert.equal(await p.locator('#total').textContent(), '2');
      });
    },
  );
  await step('Trust gate, isolation, custom pages, invalid CSS and mobile layout', async () => {
    const input =
      '<!doctype html><html><body><div id="root"><article class="panel"><h2>A</h2></article><article class="panel"><h2>B</h2></article></div><script>document.querySelector("h2").textContent="script ran"</script></body></html>';
    await openHTML('custom.htm', input);
    assert.equal(await live.locator('h2').first().textContent(), 'A');
    await click('#play');
    await el('dialog[open]').waitFor();
    await byAction('apply').click();
    const preview = page.frameLocator('#show');
    await preview.locator('h2').first().waitFor();
    assert.equal(await preview.locator('h2').first().textContent(), 'script ran');
    assert.equal(await el('#show').getAttribute('sandbox'), 'allow-scripts');
    await click('#exit');
    assert.equal(await live.locator('h2').first().textContent(), 'A');
    await click('#pageset');
    await el('[data-set="mode"]').selectOption('custom');
    await el('[data-set="selector"]').fill('[');
    await byAction('apply').click();
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('选择器无效'));
    await el('[data-set="selector"]').fill('.panel');
    await byAction('apply').click();
    await thumb(1).waitFor();
    await thumb(1).click();
    assert.equal(await live.locator('article').first().isVisible(), false);
    assert.equal(await live.locator('article').last().isVisible(), true);
    await click('#undo');
    assert.equal(await el('#railTitle').textContent(), '文档目录');
    assert.equal(await live.locator('article').first().isVisible(), true);
    assert.equal(await live.locator('article').last().isVisible(), true);
    await click('#redo');
    assert.equal(await el('.thumb').count(), 2);
    await page.setViewportSize({ width: 951, height: 792 });
    assert.ok(await el('#save').isVisible());
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok((await el('#middle').boundingBox()).width >= 370);
    assert.ok(await el('#save').isVisible());
    await page.setViewportSize({ width: 1440, height: 900 });
  });
  await step('Reveal-style sections, notes and inert import with external resources', async () => {
    await openHTML(
      'nested.html',
      '<!doctype html><body><div class="reveal"><div class="slides"><section class="present"><h1>第一</h1></section><section><h2>第二</h2><aside class="notes">Note</aside></section></div></div></body>',
    );
    assert.equal(await el('.thumb').count(), 2);
    await thumb(1).click();
    assert.equal(await el('#speech').inputValue(), 'Note');
    const untrusted =
      '<!doctype html><html><head><link rel="stylesheet" href="https://example.invalid/base.css"></head><body onload="alert(1)"><img src="https://example.invalid/photo.png" onerror="alert(1)"><iframe src="https://example.invalid/"></iframe><p>Hello</p></body></html>';
    await openHTML('inert.html', untrusted);
    await live.locator('p').waitFor();
    assert.equal(await live.locator('iframe,[onload],[onerror],img[src]').count(), 0);
    const saved = await download(() => click('#save'), 'unchanged.html');
    assert.equal(saved.text, untrusted);
  });

  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log('No page errors or unexpected network requests.');
} catch (error) {
  await mkdir('test-results', { recursive: true });
  await page.screenshot({ path: 'test-results/failure.png' });
  console.error('Last status:', await page.locator('#toast').textContent());
  throw error;
} finally {
  await browser.close();
  await rm(temp, { recursive: true, force: true });
}
