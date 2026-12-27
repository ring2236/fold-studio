import { editedStyle, effectAttrs, styleCSS, editableAttrs } from './model.js';
import { boxBase, widgetStyle, widgetInner } from './effects.js';
import { getEffect, getWidget } from './project.js';
import { keyOf, nodeStyle, prepareCanvas, rect } from './layout.js';
import editorCSS from './edit.css';

export function loadFrame(frame, html) {
  return new Promise((resolve, reject) => {
    frame.onload = () => {
      try {
        const d = frame.contentDocument;
        if (!d?.body) throw Error('此页面无法在静态画布中打开。');
        resolve(d);
      } catch (err) {
        reject(err);
      }
    };
    frame.srcdoc = html;
  });
}
export function inertFrame(title) {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.referrerPolicy = 'no-referrer';
  frame.title = title;
  frame.tabIndex = -1;
  return frame;
}
export function setSize(frame, w, h) {
  frame.style.width = w + 'px';
  frame.style.height = h + 'px';
}
export function position(el, x, y, w, h) {
  Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
}
export function nodePage(el, ids, root) {
  while (el) {
    const key = keyOf(el);
    if (ids.includes(key)) return key;
    el = el.parentElement;
  }
  return root;
}
export class View {
  constructor(doc, d, editor = false) {
    this.doc = doc;
    this.d = d;
    this.nodes = new Map();
    this.runs = new Map();
    this.extras = new Map();
    this.layout = [];
    this.applied = new Set();
    this.order = [];
    this.ids = [];
    this.editor = editor;
    for (const el of d.querySelectorAll('[data-fse]')) {
      const id = keyOf(el);
      if (!doc.records[id]) continue;
      this.nodes.set(id, el);
      const children = [...el.childNodes].filter((t) => t.nodeType === 3 && t.nodeValue.trim());
      if (doc.records[id].runs[0]?.empty) {
        const placeholder = d.createTextNode('');
        el.replaceChildren(placeholder);
        children.push(placeholder);
      }
      this.runs.set(id, children);
    }
    if (!doc.body) this.nodes.set('body', d.body);
    const style = d.createElement('style');
    style.textContent = editor
      ? editorCSS
      : '*{animation:none!important;transition:none!important;scroll-behavior:auto!important}';
    d.head.append(style);
    for (const el of d.querySelectorAll('input,select,textarea,button,a')) el.tabIndex = -1;
    if (editor) {
      const create = (cls) => {
        const el = d.createElement('div');
        el.className = cls;
        el.hidden = true;
        d.documentElement.append(el);
        return el;
      };
      this.hover = create('fs-over');
      this.selected = create('fs-selected');
      this.gx = create('fs-guide');
      this.gy = create('fs-guide');
      for (const [type, x, y, cursor] of [
        ['width', 100, 50, 'ew-resize'],
        ['scale', 100, 100, 'nwse-resize'],
      ]) {
        const handle = d.createElement('div');
        handle.dataset.resize = type;
        handle.className = 'fs-handle';
        handle.style.cssText =
          'cursor:' + cursor + '!important;left:' + x + '%!important;top:' + y + '%!important;';
        this.selected.append(handle);
      }
    }
  }
  node(id) {
    return this.nodes.get(id);
  }
  run(id, k) {
    return this.runs.get(id)?.[+k];
  }
  key(el) {
    const entry = el?.closest('[data-fold-box][data-fse]') || el?.closest('[data-fse]');
    const id = keyOf(entry);
    if (!id || entry === this.d.body || this.ids.includes(id) || !this.nodes.has(id)) return null;
    return id;
  }
  setOrder(ids, order) {
    const next = order.length ? order : ids;
    if (ids.join(',') !== this.ids.join(',')) {
      if (this.ids.length && this.ids.join(',') !== this.order.join(',')) this.move(this.ids);
      this.ids = ids;
      this.order = ids;
    }
    if (next.join(',') !== this.order.join(',')) this.move(next);
  }
  move(next) {
    const positions = this.order.map((id) => {
      const mark = this.d.createComment('page');
      this.node(id).replaceWith(mark);
      return mark;
    });
    next.forEach((id, i) => positions[i].replaceWith(this.node(id)));
    this.order = next;
  }
  applyOne(id, model) {
    const el = this.node(id),
      r = this.doc.records[id],
      edit = model.edits[id] || {};
    if (!el || !r) return;
    const raw = editedStyle(r, edit);
    if (raw) el.setAttribute('style', raw);
    else el.removeAttribute('style');
    if (edit.deleted) el.style.setProperty('display', 'none', 'important');
    for (const k of editableAttrs) {
      const v = edit.attrs?.[k] ?? r.attrs[k];
      if (v != null) el.setAttribute(k, v);
      else el.removeAttribute(k);
    }
    if (r.tag === 'img') {
      const url =
        edit.image ??
        (/^(?:#|data:image\/(?:png|webp|gif|jpeg|avif|svg\+xml)[;,])/i.test(r.attrs.src || '')
          ? r.attrs.src
          : null);
      if (url !== el.getAttribute('src')) {
        if (url === null) el.removeAttribute('src');
        else el.setAttribute('src', url);
      }
    }
    if (el.tagName === 'INPUT' && edit.attrs?.value != null) el.value = edit.attrs.value;
    for (const t of r.runs) {
      const text = this.run(id, t.key);
      if (text) text.nodeValue = edit.text?.[t.key] ?? t.value;
    }
    if (edit.widget) {
      const json = JSON.stringify(edit.widget);
      if (el.dataset.foldWidget !== json) {
        el.dataset.foldWidget = json;
        el.innerHTML = widgetInner(edit.widget);
      }
    } else if (
      r.attrs['data-fold-box'] === 'experiment' &&
      el.dataset.foldWidget !== r.attrs['data-fold-widget']
    ) {
      const w = getWidget(r);
      if (w) {
        el.dataset.foldWidget = r.attrs['data-fold-widget'];
        el.innerHTML = widgetInner(w);
      }
    }
    setEffect(el, getEffect(r, edit));
  }
  applyBox(id, box) {
    let el = this.extras.get(id);
    if (!el) {
      el = this.d.createElement('div');
      el.setAttribute('data-fse', id);
      this.extras.set(id, el);
      this.nodes.set(id, el);
    }
    const parent = this.node(box.page);
    if (!parent) return;
    if (el.parentNode !== parent) parent.append(el);
    el.setAttribute('data-fold-box', box.type);
    el.style.cssText = boxBase + (box.type === 'experiment' ? widgetStyle : '') + styleCSS(box.style);
    setEffect(el, box.effect);
    if (box.type === 'text') {
      if (!el.firstChild) {
        el.append(this.d.createTextNode(''));
        this.runs.set(id, [el.firstChild]);
      }
      this.run(id, 0).nodeValue = box.text;
    } else {
      const json = JSON.stringify(box.widget);
      if (el.dataset.foldWidget !== json) {
        el.dataset.foldWidget = json;
        el.innerHTML = widgetInner(box.widget);
      }
    }
  }
  restoreLayout() {
    for (const [el, attrs] of this.layout) {
      for (const [key, value] of attrs)
        if (value === null) el.removeAttribute(key);
        else el.setAttribute(key, value);
    }
    this.layout = [];
  }
  rememberLayout(ids) {
    const roots = new Set(ids.map((id) => this.node(id)));
    for (const el of [...roots]) roots.add(el.parentElement);
    this.layout = [...roots].map((el) => [
      el,
      ['style', 'class', 'hidden', 'inert', 'aria-hidden'].map((k) => [k, el.getAttribute(k)]),
    ]);
  }
  apply(model, ids, current, displayClass) {
    this.restoreLayout();
    this.setOrder(ids, model.order);
    for (const id of new Set([...this.applied, ...Object.keys(model.edits)])) this.applyOne(id, model);
    this.applied = new Set(Object.keys(model.edits));
    for (const [id, el] of this.extras)
      if (!model.boxes[id]) {
        el.remove();
        this.nodes.delete(id);
        this.extras.delete(id);
        this.runs.delete(id);
      }
    for (const [id, box] of Object.entries(model.boxes)) this.applyBox(id, box);
    this.rememberLayout(ids);
    prepareCanvas(this.d, ids, current, displayClass, model.options);
  }
  outline(el, over = false) {
    const overlay = over ? this.hover : this.selected;
    if (!overlay) return;
    const b = rect(el);
    overlay.hidden = !(b && (b.width || b.height));
    if (overlay.hidden) return;
    const gap = 3 / this.scale;
    position(overlay, b.left - gap, b.top - gap, b.width + 2 * gap, b.height + 2 * gap);
  }
  resize(scale) {
    this.scale = scale;
    const root = this.d.documentElement;
    root.style.setProperty('--fs-b', 1.6 / scale + 'px');
    root.style.setProperty('--fs-h', 9 / scale + 'px');
    root.style.setProperty('--fs-thin', 1 / scale + 'px');
  }
}
function setEffect(el, fx) {
  const attrs = effectAttrs(fx);
  for (const key of ['data-fold-fx', 'data-fold-value']) {
    if (attrs[key] != null) el.setAttribute(key, attrs[key]);
    else el.removeAttribute(key);
  }
}
export function initialLayout(el) {
  const layout = {};
  if (!el) return layout;
  const [x, y] = el.style.translate.trim().split(/\s+/);
  if (/^-?[\d.]+px$/.test(x) && (!y || /^-?[\d.]+px$/.test(y))) {
    layout.x = parseFloat(x);
    layout.y = parseFloat(y) || 0;
  }
  if (el.style.scale && Number.isFinite(+el.style.scale)) layout.scale = +el.style.scale;
  return layout;
}
export function stateForNode(doc, model, id, el) {
  const box = model.boxes[id],
    r = doc.records[id],
    edit = box || model.edits[id];
  return {
    box,
    r,
    edit,
    widget: getWidget(r, edit),
    style: { ...initialLayout(el), ...edit?.style },
    effect: getEffect(r, edit),
    runs: box
      ? box.type === 'experiment'
        ? []
        : [{ key: '0', value: box.text }]
      : (r?.runs || []).map((t) => ({ key: t.key, value: edit?.text?.[t.key] ?? t.value })),
  };
}
export function pickRun(d, view, id, point) {
  const nodes = view.runs.get(id);
  if (!nodes?.length) return null;
  let hit;
  if (point) {
    if (d.caretPositionFromPoint) hit = d.caretPositionFromPoint(point.clientX, point.clientY)?.offsetNode;
    else hit = d.caretRangeFromPoint?.(point.clientX, point.clientY)?.startContainer;
  }
  const i = nodes.indexOf(hit);
  return i >= 0 ? i : 0;
}
export function startText(d, view, id, key, commit, after) {
  const text = view.run(id, key);
  if (!text?.isConnected) return;
  if (view.doc.records[id]?.vector) return editLabel(d, view, id, text, commit, after);
  const span = d.createElement('span'),
    original = text.nodeValue;
  span.setAttribute('contenteditable', 'plaintext-only');
  span.setAttribute('spellcheck', 'false');
  span.style.cssText =
    'font:inherit;line-height:inherit;letter-spacing:inherit;color:inherit;background:none;display:inline;margin:0;padding:0;min-width:1ch;';
  if (!original) span.style.display = 'inline-block';
  span.textContent = original;
  text.replaceWith(span);
  view.selected.classList.add('fs-input');
  view.hover.hidden = true;
  let done = false;
  const finish = (cancel = false) => {
    if (done) return;
    done = true;
    const value = cancel ? original : (span.innerText ?? span.textContent).replace(/\r\n?/g, '\n');
    span.replaceWith(text);
    view.selected.classList.remove('fs-input');
    if (value !== original) commit(value);
    after();
  };
  span.addEventListener('blur', () => finish());
  span.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
      e.preventDefault();
      finish(e.key === 'Escape');
    }
  });
  span.addEventListener('paste', (e) => {
    e.preventDefault();
    d.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
  });
  span.addEventListener('input', () => view.outline(view.node(id)));
  span.focus({ preventScroll: true });
  const range = d.createRange();
  range.selectNodeContents(span);
  const sel = d.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  return finish;
}
export function measure(el) {
  const css = nodeStyle(el),
    size = parseFloat(css.fontSize) || 16;
  return {
    css,
    size,
    line: parseFloat(css.lineHeight) / size || 1.2,
    spacing: parseFloat(css.letterSpacing) || 0,
    width: el.offsetWidth || rect(el).width,
  };
}

function editLabel(d, view, id, text, commit, after) {
  const input = d.createElement('input'),
    b = view.node(id).getBoundingClientRect();
  const scale = view.scale,
    w = Math.min(d.documentElement.clientWidth - 12, Math.max(210 / scale, b.width + 35 / scale));
  input.className = 'fs-label';
  input.setAttribute('aria-label', '图表文字');
  input.style.cssText =
    'position:fixed!important;top:' +
    Math.max(0, b.top - 5) +
    'px!important;left:' +
    Math.min(Math.max(4, b.left - 5), d.documentElement.clientWidth - w - 6) +
    'px!important;width:' +
    w +
    'px!important;height:' +
    34 / scale +
    'px!important;font-size:' +
    15 / scale +
    'px!important';
  input.value = text.nodeValue;
  d.documentElement.append(input);
  let done = false;
  const finish = (cancel = false) => {
    if (done) return;
    done = true;
    const value = input.value;
    input.remove();
    if (!cancel && value !== text.nodeValue) commit(value);
    after();
  };
  input.addEventListener('blur', () => finish());
  input.addEventListener('keydown', (e) => {
    if (!e.isComposing && ['Escape', 'Enter'].includes(e.key)) {
      e.preventDefault();
      finish(e.key === 'Escape');
    }
  });
  input.focus({ preventScroll: true });
  input.select();
  return finish;
}
