import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseSource,
  blank,
  exportSource,
  styleCSS,
  previewHTML,
  inertHTML,
  validateGroup,
  noteInfo,
} from '../src/model.js';
import { amount } from '../src/effects.js';
import { makeTasks, applyPatch, validateState, project, decodeProject } from '../src/project.js';

const demo = (name) => readFileSync(new URL('../examples/' + name + '.html', import.meta.url), 'utf8');
const find = (doc, tag) => doc.nodes.find((r) => r.tag === tag);
const byId = (doc, id) => doc.nodes.find((r) => r.attrs.id === id);
const pages = (doc) => doc.nodes.filter((r) => r.tag === 'section').map((r) => r.id);
const script = (raw) => raw.match(/<script[^>]*>[\s\S]*?<\/script>/gi);
test('untouched source is byte-for-byte stable for full pages, fragments, comments and UTF-8 BOM', () => {
  for (const raw of [
    demo('ride'),
    demo('article'),
    '<h1>Hi</h1>',
    '\ufeff<!doctype html>\r\n<html><body><p>跳 &amp; 🎟️</p><!-- x --></body></html>',
  ]) {
    const doc = parseSource(raw);
    assert.equal(exportSource(doc, blank(), []), raw);
  }
});
test('patches only addressed text fragments and preserves inline markup, scripts, entities and offsets', () => {
  const raw =
    '<p id=p>🏔️ A &amp; <em>a</em>后半句 <a href="x">链接</a></p><script>console.log("<em>a</em>")</script>';
  const doc = parseSource(raw),
    model = blank(),
    p = find(doc, 'p');
  assert.deepEqual(
    p.runs.map((t) => t.value),
    ['🏔️ A & ', '后半句 '],
  );
  model.edits[p.id] = { text: { 1: '<b> & " >' } };
  const result = exportSource(doc, model, []);
  assert.equal(result, raw.replace('后半句 ', '&lt;b&gt; &amp; &quot; &gt;'));
});
test('retains style and event attributes and escapes new attribute values', () => {
  const raw = '<body><div style="color:red" data-title="A" onclick="run()">ok</div></body>';
  const doc = parseSource(raw),
    r = find(doc, 'div'),
    m = blank();
  m.edits[r.id] = { style: { size: 33, font: 0 }, attrs: { 'data-title': 'A "B" <x>' } };
  const out = exportSource(doc, m, []);
  assert.match(out, /style="color:red;font-size:33px;font-family:system-ui, &quot;PingFang/);
  assert.match(out, /onclick="run\(\)"/);
  assert.equal(find(parseSource(out), 'div').attrs['data-title'], 'A "B" <x>');
  assert.throws(() => exportSource(doc, { ...m, edits: { [r.id]: { attrs: { onload: 'bad' } } } }, []));
});
test('sorting moves whole sections with their notes and new text boxes', () => {
  const raw = demo('ride'),
    doc = parseSource(raw),
    ids = pages(doc),
    m = blank();
  assert.ok(validateGroup(doc, ids));
  assert.equal(ids.length, 5);
  m.order = [ids[2], ids[1], ids[0], ...ids.slice(3)];
  m.notes[ids[2]] = '新的讲稿 <3';
  m.edits[find(doc, 'h1').id] = { text: { 0: '一小时' } };
  m.boxes.b1 = { type: 'text', page: ids[2], style: { x: 50, y: 60 }, text: 'A < B' };
  const out = exportSource(doc, m, ids),
    after = parseSource(out),
    first = byId(after, 'model');
  assert.equal(pages(after)[0], first.id);
  assert.equal(noteInfo(after, first.id).value, '新的讲稿 <3');
  assert.match(out.slice(first.start, first.end), /A &lt; B/);
  assert.match(out, /一小时<br><em>骑行圈/);
  assert.deepEqual(script(out), script(raw));
  assert.doesNotMatch(out, /data-fse|data-fold-runtime/);
  assert.throws(() => exportSource(doc, { ...m, order: [ids[2], ids[1]] }, ids));
});
test('cannot reorder unrelated or nested elements or silently replace rich speaker notes', () => {
  const doc = parseSource(
    '<body><section><aside class="notes"><b>Hi</b></aside><section>other</section></section></body>',
  );
  const ids = pages(doc);
  assert.equal(validateGroup(doc, ids), false);
  const m = blank();
  m.notes[ids[0]] = 'text';
  assert.throws(() => exportSource(doc, m, ids), /富文本/);
});
test('can attach a note in an existing attribute or insert missing notes', () => {
  const doc = parseSource('<body><section data-notes="hello">a</section><section>b</section></body>');
  const ids = pages(doc),
    m = blank();
  m.notes[ids[0]] = 'speaker';
  m.notes[ids[1]] = 'note 2';
  const result = exportSource(doc, m, ids);
  assert.ok(result.includes('data-notes="speaker"'));
  assert.ok(result.includes('b<aside hidden data-fold-notes>note 2</aside>'));
});
test('inert copy strips active nodes, source links, remote media and handlers, retaining source untouched', () => {
  const raw =
    '<!doctype html><head><base href="https://example.invalid/"><link rel="stylesheet" href="a.css"><meta http-equiv="refresh" content="1"><script>alert(1)</script></head><body onload="test()"><p onclick="x()">Hi</p><img src="external.png" onerror="test()"><iframe srcdoc="hello"></iframe><a href="javascript:bad()">a</a></body>';
  const doc = parseSource(raw),
    safe = inertHTML(doc);
  assert.doesNotMatch(
    safe,
    /<script|onclick|onload|onerror|<iframe|srcdoc=|javascript:|external\.png|<link|<base|refresh/i,
  );
  assert.match(safe, /Content-Security-Policy/);
  assert.match(safe, /data-fse="e/);
  assert.equal(exportSource(doc, blank(), []), raw);
  const preview = previewHTML(raw);
  assert.ok(preview.indexOf('Content-Security-Policy') < preview.indexOf('script>'));
});
test('only explicit interactions add the runtime and never duplicate it on re-open', () => {
  const doc = parseSource(demo('article')),
    m = blank();
  m.edits[find(doc, 'h1').id] = { effect: { type: 'reveal', value: '试试 <1>' } };
  m.boxes.b4 = {
    type: 'experiment',
    page: doc.body,
    style: { width: 350, x: 22, y: 11 },
    widget: { title: 'Calculate', max: 100, initial: 2, mode: 'square', factor: 2 },
  };
  const out = exportSource(doc, m, []);
  assert.ok(out.includes('data-fold-runtime="1"'));
  assert.ok(out.includes('data-fold-value="试试 &lt;1&gt;"'));
  const next = parseSource(out),
    other = blank();
  other.edits[find(next, 'em').id] = { effect: { type: 'hint', value: 'more' } };
  assert.equal(exportSource(next, other, []).match(/data-fold-runtime="1"/g).length, 1);
  assert.equal(amount(3, 2, 'square'), 18);
  assert.equal(amount(30, 180, 'percent'), 54);
  assert.equal(amount(3, 2, 'linear'), 6);
});
function fixture() {
  const doc = parseSource(demo('article')),
    m = blank(),
    id = find(doc, 'h1').id;
  m.pins.push({
    id: 'p123',
    targets: [id],
    page: doc.body,
    x: 5,
    y: 9,
    w: 36,
    h: 20,
    closed: false,
    request: '缩短标题',
    keep: '保留语气',
  });
  const patch = {
    format: 'fold/patch@1',
    revision: 'rev1',
    changes: [{ task: 'p123', target: id, text: { 0: '绿意' }, style: { color: '#007755', size: 34 } }],
  };
  return { m, doc, id, patch };
}
test('AI tasks contain just selected nodes and the patch is a separate immutable, reviewable result', () => {
  const { m, doc, id, patch } = fixture();
  const task = makeTasks(doc, m, 'rev1');
  assert.equal(task.targets.length, 1);
  assert.equal(task.targets[0].id, id);
  assert.doesNotMatch(JSON.stringify(task), /第一天|<script|count\+\+|记录一次/);
  const { next, diff } = applyPatch(doc, m, [], 'rev1', patch);
  assert.equal(diff.length, 3);
  assert.deepEqual(m.edits, {});
  const out = exportSource(doc, next, []);
  assert.ok(out.includes('绿意'));
  assert.doesNotMatch(out, /缩短标题|p123/);
  assert.deepEqual(script(out), script(doc.raw));
});
test('rejects invalid AI responses, stale revisions, foreign objects, raw CSS and extra keys', () => {
  const { m, doc, id, patch } = fixture();
  const check = (change) =>
    applyPatch(doc, m, [], 'rev1', { ...patch, changes: [{ ...patch.changes[0], ...change }] });
  assert.throws(() => applyPatch(doc, m, [], 'different', patch));
  for (const change of [
    { target: find(doc, 'p').id },
    { task: 'p999' },
    { style: { position: 'fixed' } },
    { style: { size: 4000 } },
    { style: { color: 'red;display:none' } },
    { text: { 1: 'bad' } },
    { effect: { type: 'js', value: 'x' } },
    { attrs: { href: 'http' } },
    JSON.parse('{"__proto__":{"x":1}}'),
  ]) {
    assert.throws(() => check(change));
  }
  assert.equal(m.edits[id], undefined);
  assert.doesNotMatch(styleCSS({ color: 'red;display:none', align: '<>', font: 'abc' }), /red|none|abc|<>/);
});
test('JSON project round trip includes editable state, rejects malformed fields and widget markup', () => {
  const { doc, m, id } = fixture();
  const obj = JSON.parse(JSON.stringify(project(doc, m, 'sample.html')));
  assert.deepEqual(validateState(doc, decodeProject(obj).state), m);
  assert.throws(() =>
    validateState(doc, {
      ...m,
      boxes: {
        b10: {
          page: doc.body,
          type: 'experiment',
          style: {},
          widget: { title: 'test', mode: 'linear', max: '">', initial: 2, factor: 2 },
        },
      },
    }),
  );
  assert.throws(() => validateState(doc, { ...m, edits: { [id]: { attrs: { onclick: 'fn()' } } } }));
  assert.throws(() => validateState(doc, { ...m, pins: [{ ...m.pins[0], targets: ['__proto__'] }] }));
});
