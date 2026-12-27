import { markRedraws, redrawRules, redrawScript } from './redraw.js';
import { parse, parseFragment, serialize } from 'parse5';
import { effectScript, effectCSS, boxMarkup, widgetInner } from './effects.js';

export const esc = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const label = (text, max = 48) => text.replace(/\s+/g, ' ').trim().slice(0, max);
export const blank = () => ({ edits: {}, boxes: {}, notes: {}, order: [], pins: [], options: {} });
export const fonts = [
  'system-ui, "PingFang SC", sans-serif',
  'Georgia, "Songti SC", serif',
  'Arial, sans-serif',
  '"Kaiti SC", KaiTi, serif',
  'Menlo, Consolas, monospace',
];
export const editableAttrs = [
  'alt',
  'title',
  'data-title',
  'data-sec',
  'data-src',
  'aria-label',
  'value',
  'min',
  'max',
  'step',
];
const restricted = new Set(
  'script noscript template iframe embed object style foreignObject math textarea option select head title link base meta audio video canvas'.split(
    ' ',
  ),
);
const voidNames = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
export function parseSource(raw) {
  if (!raw.trim() || raw.includes('\0')) throw Error('请选择非空的 UTF-8 HTML 文件。');
  const tree = parse(raw, { sourceCodeLocationInfo: true }),
    records = {},
    nodes = [],
    byNode = new Map();
  let inBody = false,
    bodyEnd = raw.length,
    headEnd = null,
    scriptCount = 0,
    relative = false,
    external = false;
  let htmlCount = 0,
    vectorCount = 0;
  const inlineScripts = [];
  const indexes = new Map();
  const visit = (node, parent, skip = false) => {
    const tag = node.tagName,
      loc = node.sourceCodeLocation;
    if (tag === 'head') headEnd = loc?.endTag?.startOffset ?? null;
    if (tag === 'body') {
      inBody = true;
      bodyEnd = loc?.endTag?.startOffset ?? raw.length;
    }
    if (tag === 'script' && !node.attrs.some((a) => a.name === 'type' && /json/i.test(a.value)))
      scriptCount++;
    if (tag === 'script' && !node.attrs.some((a) => a.name === 'src'))
      inlineScripts.push((node.childNodes || []).map((n) => n.value || '').join(''));
    const vector = node.namespaceURI === 'http://www.w3.org/2000/svg';
    let id = parent;
    if (
      tag &&
      loc?.startTag &&
      inBody &&
      !skip &&
      !restricted.has(tag) &&
      (!vector || ['svg', 'text', 'tspan'].includes(tag))
    ) {
      id = vector ? 'v' + vectorCount++ : 'e' + htmlCount++;
      const attrs = Object.fromEntries(node.attrs.map((a) => [a.name, a.value]));
      const rec = {
        id,
        tag,
        vector,
        parent,
        attrs,
        start: loc.startTag.startOffset,
        openEnd: loc.startTag.endOffset,
        end: loc.endTag?.endOffset ?? loc.endOffset,
        close: loc.endTag?.startOffset ?? loc.endOffset,
        attrLoc: loc.attrs ?? {},
        runs: [],
        canContain: !!loc.endTag && !voidNames.has(tag),
        children: [],
      };
      if (['td', 'th'].includes(tag) && rec.canContain && !raw.slice(rec.openEnd, rec.close).trim()) {
        rec.runs.push({ key: '0', value: '', start: rec.openEnd, end: rec.close, empty: true });
      }
      if (tag === 'img' && records[parent]?.tag === 'picture') rec.inPicture = true;
      records[id] = rec;
      nodes.push(rec);
      byNode.set(node, id);
      if (parent) records[parent].children.push(id);
      indexes.set(id, 0);
    }
    if (tag) {
      for (const a of node.attrs || []) {
        if (a.name !== 'src' && !(tag === 'link' && a.name === 'href')) continue;
        if (/^(?:https?:)?\/\//i.test(a.value)) external = true;
        else if (a.value && !/^(?:data:|#|blob:)/i.test(a.value)) relative = true;
      }
    }
    if (
      node.nodeName === '#text' &&
      !skip &&
      parent &&
      loc &&
      node.value.trim() &&
      byNode.get(node.parentNode) === parent
    ) {
      const r = records[parent];
      const text = node.value;
      r.runs.push({
        key: String(indexes.get(parent)),
        value: text,
        start: loc.startOffset,
        end: loc.endOffset,
      });
      indexes.set(parent, indexes.get(parent) + 1);
    }
    for (const child of node.childNodes || []) visit(child, id, skip || restricted.has(tag));
    if (tag === 'body') inBody = false;
  };
  visit(tree, null);
  markRedraws(inlineScripts, nodes, records);
  const body = nodes.find((n) => n.tag === 'body');
  if (!nodes.length && !raw.match(/<body\b/i)) {
    // Fragments without an explicit body can still contain useful standalone text.
    if (!/<[a-z!/]/i.test(raw)) throw Error('未找到 HTML 标签。');
  }
  return {
    raw,
    records,
    nodes,
    tree,
    byNode,
    body: body?.id,
    headEnd,
    bodyEnd,
    scriptCount,
    relative,
    external,
  };
}

// The editing document is inert and separate from the source used for export.
export const editPolicy =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data:; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'";
export const previewPolicy = editPolicy + "; script-src 'unsafe-inline' blob: data:; connect-src 'none'";
export function inertHTML(doc) {
  const forbidden = new Set(
    'script template iframe frame frameset object embed portal applet noscript link meta base audio video animate animatemotion animatetransform set discard foreignobject'.split(
      ' ',
    ),
  );
  const clean = (node) => {
    const tag = node.tagName?.toLowerCase();
    if (forbidden.has(tag)) return { nodeName: '#comment', data: 'inert' };
    const copy = { ...node };
    if (node.attrs) {
      copy.attrs = node.attrs.filter((a) => {
        if (
          /^on|^data-fse|^srcdoc$|^srcset$|^autofocus$|^formaction$|^action$|^ping$|^target$|^download$|^contenteditable$|^popover/i.test(
            a.name,
          )
        )
          return false;
        if (a.name === 'href' || a.name === 'src' || a.name === 'poster' || a.name === 'background')
          return /^(?:#|data:image\/(?:png|webp|gif|jpeg|avif|svg\+xml)[;,])/i.test(a.value);
        return true;
      });
      const key = doc.byNode.get(node);
      if (key) copy.attrs.push({ name: 'data-fse', value: key });
    }
    copy.childNodes = (node.childNodes || []).map((child) => {
      const c = clean(child);
      c.parentNode = copy;
      return c;
    });
    return copy;
  };
  const safe = clean(doc.tree);
  const html = safe.childNodes.find((n) => n.tagName === 'html');
  const head = html.childNodes.find((n) => n.tagName === 'head');
  const policy = parseFragment(
    '<meta http-equiv="Content-Security-Policy" content="' +
      editPolicy +
      '"><meta name="referrer" content="no-referrer">',
  );
  for (const meta of policy.childNodes) meta.parentNode = head;
  head.childNodes.unshift(...policy.childNodes);
  return serialize(safe);
}
export function previewHTML(raw) {
  // Place the policy before any user markup, including content in malformed heads.
  const m = raw.match(/^\uFEFF?\s*<!doctype\s+html[^>]*>/i);
  const i = m?.[0].length || 0;
  return (
    raw.slice(0, i) +
    '<meta http-equiv="Content-Security-Policy" content="' +
    previewPolicy +
    '"><meta name="referrer" content="no-referrer">' +
    raw.slice(i)
  );
}
export function styleCSS(o = {}) {
  const a = [];
  const put = (k, v) => a.push(k + ':' + v);
  const px = (v, lo = -20000, hi = 20000) => clamp(Number.isFinite(+v) ? +v : 0, lo, hi) + 'px';
  if (o.size != null) put('font-size', px(o.size, 6, 500));
  if (o.font != null && Number.isInteger(o.font) && fonts[o.font]) put('font-family', fonts[o.font]);
  if (o.weight) put('font-weight', clamp(+o.weight || 400, 100, 950));
  if (o.align && ['left', 'right', 'center', 'justify'].includes(o.align)) put('text-align', o.align);
  if (o.italic != null) put('font-style', o.italic ? 'italic' : 'normal');
  if (o.underline != null) put('text-decoration-line', o.underline ? 'underline' : 'none');
  if (o.color && /^#[\da-f]{6}$/i.test(o.color)) put('color', o.color);
  if (o.bg && /^#[\da-f]{6}$/i.test(o.bg)) put('background-color', o.bg);
  if (o.line != null) put('line-height', clamp(+o.line || 1.5, 0.65, 5));
  if (o.spacing != null) put('letter-spacing', px(o.spacing, -30, 100));
  if (o.x != null || o.y != null) {
    put('translate', px(o.x || 0) + ' ' + px(o.y || 0));
    if (o.inline) put('display', 'inline-block');
  }
  if (o.width != null) {
    put('width', px(o.width, 12));
    put('max-width', 'none');
    put('box-sizing', 'border-box');
    if (o.inline) put('display', 'inline-block');
  }
  if (o.scale != null) {
    put('scale', clamp(+o.scale || 1, 0.05, 8));
    put('transform-origin', 'top left');
    if (o.inline) put('display', 'inline-block');
  }
  if (o.gap != null) put('gap', px(o.gap, 0, 1000));
  if (o.ratio != null) {
    const x = clamp(+o.ratio || 50, 5, 95);
    put('grid-template-columns', 'minmax(0,' + x + 'fr) minmax(0,' + (100 - x) + 'fr)');
  }
  if (o.breaks) put('white-space', 'pre-wrap');
  if (o.anchor) put('position', 'relative');
  return a.length ? a.join(';') + ';' : '';
}
export function editedStyle(r, edit = {}) {
  const base = r.attrs.style || '';
  let css = styleCSS({
    ...edit.style,
    breaks: Object.values(edit.text || {}).some((t) => t.includes('\n')),
  });
  if (r.vector) css = css.replace(/(^|;)color:/, '$1fill:');
  return css ? base + (base.trim() && !base.trim().endsWith(';') ? ';' : '') + css : base;
}
export function effectAttrs(effect) {
  if (!effect || !['reveal', 'cycle', 'hint'].includes(effect.type)) return {};
  return { 'data-fold-fx': effect.type, 'data-fold-value': String(effect.value ?? '').slice(0, 1600) };
}
function patchStart(doc, r, attrs) {
  const raw = doc.raw.slice(r.start, r.openEnd);
  const replacements = [],
    extra = [];
  for (const [key, v] of Object.entries(attrs)) {
    if (
      !editableAttrs.includes(key) &&
      ![
        'style',
        'data-fold-fx',
        'data-fold-value',
        'data-fold-box',
        'data-fold-widget',
        'data-fold-labels',
        'src',
        'data-notes',
      ].includes(key)
    )
      throw Error('不支持的属性');
    const loc = r.attrLoc[key];
    const next = v === null ? '' : key + '="' + esc(v) + '"';
    if (loc) replacements.push([loc.startOffset - r.start, loc.endOffset - r.start, next]);
    else if (v !== null) extra.push(next);
  }
  const at = raw.length - (raw.endsWith('/>') ? 2 : 1);
  if (extra.length) replacements.push([at, at, ' ' + extra.join(' ')]);
  return spliceText(raw, replacements);
}
function spliceText(raw, changes, offset = 0) {
  let result = '',
    cursor = 0;
  for (let [a, b, s] of changes.sort((x, y) => x[0] - y[0] || x[1] - y[1])) {
    a -= offset;
    b -= offset;
    if (a < cursor || b < a || b > raw.length)
      throw Error('HTML 中存在交叉或隐式标签，无法安全写入这次修改。');
    result += raw.slice(cursor, a) + s;
    cursor = b;
  }
  return result + raw.slice(cursor);
}
export function noteInfo(doc, id) {
  const r = doc.records[id];
  if (!r) return null;
  if (Object.hasOwn(r.attrs, 'data-notes')) return { attr: true, value: r.attrs['data-notes'] };
  const aside = r.children
    .map((k) => doc.records[k])
    .find(
      (n) =>
        (n.tag === 'aside' &&
          (Object.hasOwn(n.attrs, 'hidden') ||
            /(^|\s)(notes|speaker-notes)(\s|$)/.test(n.attrs.class || ''))) ||
        Object.hasOwn(n.attrs, 'data-fold-notes'),
    );
  if (!aside) return { value: '' };
  return {
    rec: aside,
    complex: aside.children.length > 0 || !aside.canContain,
    value: aside.runs.map((t) => t.value).join(''),
  };
}
export function validateGroup(doc, ids) {
  if (ids.length < 2) return false;
  const a = ids.map((k) => doc.records[k]);
  return a.every((r, i) => r?.canContain && r.parent === a[0].parent && (!i || a[i - 1].end <= r.start));
}
export function validImage(r, data) {
  return (
    r?.tag === 'img' &&
    !r.inPicture &&
    !Object.hasOwn(r.attrs, 'srcset') &&
    typeof data === 'string' &&
    data.length < 11500000 &&
    /^data:image\/(?:png|jpeg|webp|gif|avif);base64,[a-zA-Z0-9+/]+={0,2}$/.test(data)
  );
}
export function exportSource(doc, model, ids) {
  const patches = [],
    extras = new Map(),
    attrs = new Map();
  const boxes = Object.values(model.boxes);
  const setAttr = (id, k, v) => {
    if (!attrs.has(id)) attrs.set(id, {});
    attrs.get(id)[k] = v;
  };
  const insert = (pos, text) => extras.set(pos, (extras.get(pos) || '') + text);
  let effects = false;
  for (const [id, edit] of Object.entries(model.edits)) {
    const r = doc.records[id];
    if (!r) throw Error('修改引用的元素已不存在');
    if (edit.deleted && r.attrs['data-fold-box'] !== undefined) {
      patches.push([r.start, r.end, '']);
      continue;
    }
    for (const [k, text] of Object.entries(edit.text || {})) {
      const run = r.runs.find((t) => t.key === k);
      if (!run) throw Error('无法定位文字');
      if (text !== run.value) patches.push([run.start, run.end, esc(text)]);
    }
    if (edit.image !== undefined) {
      if (!validImage(r, edit.image)) throw Error('图片格式不符合要求。');
      setAttr(id, 'src', edit.image);
    }
    const style = editedStyle(r, edit);
    if (style !== (r.attrs.style || '')) setAttr(id, 'style', style);
    if (edit.attrs)
      for (const [k, v] of Object.entries(edit.attrs)) {
        if (!editableAttrs.includes(k)) throw Error('不支持此属性');
        if (v !== r.attrs[k]) setAttr(id, k, v);
      }
    if (edit.widget) {
      if (r.attrs['data-fold-box'] !== 'experiment' || !r.canContain) throw Error('无法识别此参数实验。');
      setAttr(id, 'data-fold-widget', JSON.stringify(edit.widget));
      patches.push([r.openEnd, r.close, widgetInner(edit.widget)]);
      effects = true;
    }
    if (Object.hasOwn(edit, 'effect')) {
      const a = effectAttrs(edit.effect);
      effects ||= !!a['data-fold-fx'];
      for (const k of ['data-fold-fx', 'data-fold-value']) setAttr(id, k, a[k] ?? null);
    }
  }
  for (const [id, text] of Object.entries(model.notes)) {
    const info = noteInfo(doc, id);
    if (!info || info.complex) throw Error('此页包含富文本讲稿，请保留原结构。');
    if (text === info.value) continue;
    if (info.attr) setAttr(id, 'data-notes', text);
    else if (info.rec) patches.push([info.rec.openEnd, info.rec.close, esc(text)]);
    else if (doc.records[id].canContain)
      insert(doc.records[id].close, '<aside hidden data-fold-notes>' + esc(text) + '</aside>');
  }
  for (const o of boxes) {
    if (!doc.records[o.page]?.canContain && o.page !== 'body') throw Error('该容器不支持添加内容。');
    insert(o.page === 'body' ? doc.bodyEnd : doc.records[o.page].close, boxMarkup(o));
    effects ||= o.type === 'experiment' || !!o.effect;
  }
  const labels = redrawRules(doc, model);
  for (const [id, rules] of labels)
    setAttr(id, 'data-fold-labels', rules.length ? JSON.stringify(rules) : null);
  if ([...labels.values()].some((r) => r.length) && !doc.raw.includes('data-fold-redraw="1"'))
    insert(doc.bodyEnd, '\n<script data-fold-redraw="1">' + redrawScript + '</scr' + 'ipt>\n');
  for (const [id, v] of attrs) {
    const r = doc.records[id];
    patches.push([r.start, r.openEnd, patchStart(doc, r, v)]);
  }
  if (effects && !doc.raw.includes('data-fold-runtime="1"')) {
    insert(
      doc.bodyEnd,
      '\n<style data-fold-effects>' +
        effectCSS +
        '</style><script data-fold-runtime="1">' +
        effectScript +
        '</scr' +
        'ipt>\n',
    );
  }
  for (const [p, v] of extras) patches.push([p, p, v]);
  if (model.order.length && model.order.some((id, i) => ids[i] !== id)) {
    if (
      !validateGroup(doc, ids) ||
      new Set(model.order).size !== ids.length ||
      model.order.length !== ids.length ||
      model.order.some((id) => !ids.includes(id))
    )
      throw Error('页序无效，请恢复原始顺序。');
    const moved = new Map();
    for (const key of ids) {
      const r = doc.records[key],
        local = [];
      for (let i = patches.length - 1; i >= 0; i--) {
        const [a, b] = patches[i];
        if (a >= r.start && b <= r.end && a < r.end) local.push(...patches.splice(i, 1));
      }
      moved.set(key, spliceText(doc.raw.slice(r.start, r.end), local, r.start));
    }
    ids.forEach((id, i) => {
      const r = doc.records[id];
      patches.push([r.start, r.end, moved.get(model.order[i])]);
    });
  }
  return spliceText(doc.raw, patches);
}
