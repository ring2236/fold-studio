import { $, $$, icon, pad } from './ui.js';
import { esc, label, clamp } from './model.js';
import { keyOf } from './layout.js';
import { narrow } from './session.js';

const asText = (el) =>
  label(
    Array.from(el.childNodes)
      .map((n) => n.textContent)
      .join(' '),
    130,
  );
const sections = 'section,article,[role=region]';
const headings = 'h1,h2,h3,h4';
const content = 'h1,h2,h3,h4,h5,h6,summary,table,img,svg';
const usable = (el) => !el.closest('nav,footer,dialog,template,[hidden],aside.notes,[data-fold-notes]');

export function documentGroups(d) {
  const items = $$(content, d).filter(usable);
  const structure = $$(sections, d).filter(
    (el) => usable(el) && keyOf(el) && el.querySelector(headings) && !el.closest('details'),
  );
  // Skip wrappers that merely enclose a sequence of real chapters.
  const members = new Set(structure);
  const levels = new Map();
  for (const el of structure) {
    let parent = el.parentElement;
    while (parent && !members.has(parent)) parent = parent.parentElement;
    if (!levels.has(parent)) levels.set(parent, []);
    levels.get(parent).push(el);
  }
  const roots = [...levels.values()].find((group) => group.length >= 2) || [];
  let groups = [];
  if (roots.length >= 2) {
    groups = roots.map((root) => ({ root, title: root.querySelector(headings), children: [] }));
  } else {
    for (const level of ['h1', 'h2', 'h3']) {
      const titles = items.filter((el) => el.matches(level) && keyOf(el) && !el.closest('details'));
      if (titles.length >= 2) {
        groups = titles.map((title) => ({ root: title, title, children: [] }));
        break;
      }
    }
  }
  if (!groups.length && items.length) {
    const title = items.find((el) => el.matches(headings));
    if (title) groups = [{ root: title, title, children: [] }];
  }
  if (!groups.length) {
    const objects = items.filter(
      (el) => keyOf(el) && el.matches('table,summary,img,svg') && !el.parentElement?.closest('svg,table'),
    );
    groups = objects.map((el) => ({ root: el, title: el, children: [] }));
  }
  if (!groups.length) return [];
  let n = 0;
  for (const el of items) {
    if (el === groups[n + 1]?.title) {
      n++;
      continue;
    }
    if (el === groups[n].title || !keyOf(el)) continue;
    if (el.compareDocumentPosition(groups[0].title) & 4) continue;
    groups[n].children.push(el);
  }
  return groups;
}
function entryName(el) {
  if (el.matches('table')) {
    const title =
      el.caption?.textContent ||
      Array.from(el.rows[0]?.cells || [])
        .map((cell) => cell.textContent.trim())
        .join(' · ');
    return label(title || '表格', 88);
  }
  if (el.matches('img,svg'))
    return label(
      el.getAttribute('alt') || el.getAttribute('aria-label') || (el.matches('img') ? '图片' : '矢量图'),
      88,
    );
  return asText(el);
}
const kind = (el) =>
  el.matches('summary')
    ? 'ChevronsUpDown'
    : el.matches('table')
      ? 'Table2'
      : el.matches('img,svg')
        ? 'Image'
        : 'Heading';
export function expandParents(el) {
  let changed = false;
  for (let p = el?.parentElement; p; p = p.parentElement)
    if (p.matches('details:not([open])')) {
      p.open = true;
      changed = true;
    }
  return changed;
}

// The outline is a view over one continuous source document. It never turns sections into slides.
export class Outline {
  constructor(s, actions) {
    this.s = s;
    this.a = actions;
    this.root = $('#outline');
    this.index = -1;
    this.groups = [];
    this.list = $('#outlineList');
    this.input = $('#findText');
    this.expanded = new Set();
    this.root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const { group, child, toggle } = b.dataset;
      if (group != null) this.go(+group);
      if (child) this.jump(child, true);
      if (toggle != null) {
        const idx = +toggle;
        if (this.expanded.has(idx)) this.expanded.delete(idx);
        else this.expanded.add(idx);
        this.draw();
      }
    });
    this.input.oninput = () => this.draw();
    this.input.onkeydown = (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        this.input.value = '';
        this.input.blur();
        this.draw();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.list.querySelector('[data-child]')?.click();
      }
    };
    $('#toTop').onclick = () => this.top();
    $('#foldAll').onclick = () => this.fold();
    $('#viewport').addEventListener(
      'scroll',
      () => {
        if (!this.enabled || this.pending) return;
        this.pending = requestAnimationFrame(() => {
          this.pending = 0;
          this.sync();
        });
      },
      { passive: true },
    );
  }
  reset() {
    const s = this.s;
    this.index = -1;
    this.expanded.clear();
    this.input.value = '';
    this.groups = s.ids.length ? [] : documentGroups(s.d);
    this.folds = $$('details', s.d).filter(usable);
    this.enabled =
      !s.ids.length && (this.groups.length > 1 || this.folds.length > 0 || s.doc.nodes.length > 35);
    $('#readingWidth').hidden = !this.enabled;
    $('#readingWidth').value = s.readWidth || '';
    this.root.hidden = !this.enabled;
    $('#thumbs').hidden = this.enabled;
    $('#desk').classList.toggle('reading', this.enabled);
    $('#prev').title = this.enabled ? '上一节' : '上一页';
    $('#next').title = this.enabled ? '下一节' : '下一页';
    $('#prev').setAttribute('aria-label', $('#prev').title);
    $('#next').setAttribute('aria-label', $('#next').title);
    if (!this.enabled) return;
    $('#railTitle').textContent = '文档目录';
    $('#total').textContent = this.groups.length || '1';
    this.list.scrollTop = 0;
    this.draw();
    this.sync();
  }
  focus() {
    $('#desk').classList.remove('noRail');
    if (narrow()) $('#desk').classList.add('noSide');
    this.input.focus();
    this.input.select();
  }
  draw() {
    if (!this.enabled) return;
    const s = this.s,
      term = this.input.value.trim().toLocaleLowerCase();
    this.syncFolds();
    if (term) {
      let total = 0,
        html = '';
      const nodes = [...s.view.nodes.entries()];
      for (const [id, el] of nodes) {
        if (!el.isConnected || !usable(el) || s.model.edits[id]?.deleted) continue;
        const runs = s.view.runs.get(id) || [];
        const text = el.matches('img')
          ? el.getAttribute('alt') || ''
          : runs.map((t) => t.nodeValue).join(' ');
        const at = text.toLocaleLowerCase().indexOf(term);
        if (at < 0) continue;
        total++;
        if (total > 120) continue;
        const excerpt =
          esc(text.slice(Math.max(0, at - 16), at)) +
          '<mark>' +
          esc(text.slice(at, at + term.length)) +
          '</mark>' +
          esc(text.slice(at + term.length, at + term.length + 36));
        html +=
          '<button class="findHit" data-child="' +
          id +
          '"><small>' +
          esc(el.tagName.toLowerCase()) +
          (el.closest('details:not([open])') ? ' · 折叠区' : '') +
          '</small><span>' +
          excerpt +
          '</span></button>';
      }
      this.list.innerHTML =
        '<small class="matches">' +
        total +
        ' 处匹配' +
        (total > 120 ? ' · 显示前 120 处' : '') +
        '</small>' +
        html;
      return;
    }
    const pos = this.list.scrollTop;
    this.list.innerHTML = this.groups
      .map((g, i) => {
        const original = entryName(g.title);
        const numbered = original.match(/^(\d{1,3})[、.．）\s]+\s*(.+)$/);
        const title = (numbered && +numbered[1] === i + 1 ? numbered[2] : original) || '章节 ' + (i + 1);
        const open = this.expanded.has(i),
          show = g.children.length > 0;
        const children = open
          ? g.children
              .map(
                (el) =>
                  '<button data-child="' +
                  keyOf(el) +
                  '" title="' +
                  esc(entryName(el)) +
                  '">' +
                  icon(kind(el)) +
                  '<span>' +
                  esc(entryName(el)) +
                  '</span></button>',
              )
              .join('')
          : '';
        return (
          '<div class="outlineRow"><div class="chapter"><button data-group="' +
          i +
          '" title="' +
          esc(title) +
          '"><span>' +
          pad(i + 1) +
          '</span><b>' +
          esc(title) +
          '</b></button>' +
          (show
            ? '<button data-toggle="' +
              i +
              '" aria-expanded="' +
              open +
              '" title="' +
              (open ? '收起' : '展开') +
              '小节">' +
              icon(open ? 'ChevronDown' : 'ChevronRight') +
              '</button>'
            : '') +
          '</div><div class="subentries">' +
          children +
          '</div></div>'
        );
      })
      .join('');
    this.list.scrollTop = pos;
    this.sync();
  }
  syncFolds() {
    const b = $('#foldAll');
    b.hidden = !this.folds.length;
    if (b.hidden) return;
    const close = this.folds.every((el) => el.open);
    b.innerHTML =
      icon(close ? 'ChevronsDownUp' : 'ChevronsUpDown') +
      '<span>' +
      (close ? '收起折叠区' : '展开折叠区') +
      '</span><small>' +
      this.folds.length +
      '</small>';
    b.title = '只在编辑画布中' + (close ? '收起' : '展开') + '，导出时保留原始状态';
  }
  sync() {
    if (!this.enabled) return;
    const v = $('#viewport'),
      top = v.getBoundingClientRect().top;
    const delta = $('#paper').getBoundingClientRect().top - top;
    const prev = this.index;
    let at = -1;
    for (const [i, g] of this.groups.entries()) {
      if (g.root.getBoundingClientRect().top * this.s.scale + delta <= Math.min(v.clientHeight * 0.28, 130))
        at = i;
    }
    if (v.scrollHeight > v.clientHeight && v.scrollHeight - v.clientHeight - v.scrollTop <= 2)
      at = this.groups.length - 1;
    this.index = at;
    for (const b of $$('[data-group]', this.list)) {
      const active = +b.dataset.group === at;
      b.parentElement.classList.toggle('current', active);
      if (active) b.setAttribute('aria-current', 'location');
      else b.removeAttribute('aria-current');
      if (active && prev !== at && !this.list.matches(':hover')) {
        const r = b.getBoundingClientRect(),
          bounds = this.list.getBoundingClientRect();
        if (r.top < bounds.top) this.list.scrollTop += r.top - bounds.top;
        else if (r.bottom > bounds.bottom) this.list.scrollTop += r.bottom - bounds.bottom;
      }
    }
    $('#toTop').classList.toggle('active', at < 0);
    this.status();
  }
  status() {
    if (!this.enabled) return;
    const n = this.groups.length;
    $('#prev').disabled = this.index < 0;
    $('#next').disabled = this.index >= n - 1;
    $('#pageNum').textContent = this.index < 0 ? '页首' : pad(this.index + 1) + ' / ' + pad(n);
  }
  fold() {
    const open = !this.folds.every((el) => el.open);
    this.s.finish?.();
    const point = this.anchor();
    for (const el of this.folds) el.open = open;
    this.s.size();
    this.restorePoint(point);
    this.syncFolds();
    if (!this.s.element?.getClientRects().length) this.a.select(null);
  }
  anchor() {
    const el = this.groups[this.index]?.root;
    return el ? { el, top: el.getBoundingClientRect().top * this.s.scale - $('#viewport').scrollTop } : null;
  }
  restorePoint(point) {
    if (point?.el.isConnected)
      $('#viewport').scrollTop = point.el.getBoundingClientRect().top * this.s.scale - point.top;
    this.sync();
  }
  top() {
    this.s.finish?.();
    this.a.select(null);
    $('#viewport').scrollTo(0, 0);
    this.sync();
    if (narrow()) $('#desk').classList.add('noRail');
  }
  go(i) {
    if (i < 0) return this.top();
    const group = this.groups[i];
    if (group) this.jump(keyOf(group.root));
  }
  jump(id, select = false) {
    const s = this.s,
      el = s.view.node(id);
    if (!el) return;
    s.finish?.();
    if (expandParents(el)) s.size();
    if (el.matches('summary')) {
      el.parentElement.open = true;
      s.size();
    }
    if (narrow()) $('#desk').classList.add('noRail');
    this.a.select(select ? id : null);
    scrollToNode(s, el, select ? 90 : 20);
    this.syncFolds();
    this.sync();
  }
}
export function scrollToNode(s, el, padding = 60) {
  const v = $('#viewport'),
    paper = $('#paper'),
    b = el.getBoundingClientRect();
  const top =
    v.scrollTop + paper.getBoundingClientRect().top - v.getBoundingClientRect().top + b.top * s.scale;
  v.scrollTop = Math.max(0, top - padding);
  if (paper.clientWidth > v.clientWidth) {
    v.scrollLeft = clamp(
      (b.left + b.width / 2) * s.scale - v.clientWidth / 2,
      0,
      v.scrollWidth - v.clientWidth,
    );
  }
}
