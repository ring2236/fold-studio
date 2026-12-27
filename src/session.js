import { blank, exportSource, parseSource, inertHTML, clamp } from './model.js';
import { readWidth } from './reading.js';
import { detect, guessClass, inferSize, keyOf } from './layout.js';
import { inertFrame, loadFrame, setSize, View, nodePage, initialLayout } from './view.js';
import { validateState, projectFormat } from './project.js';
import { $, fingerprint, notice } from './ui.js';

export const uid = (prefix) =>
  prefix + Array.from(crypto.getRandomValues(new Uint32Array(2)), (v) => v.toString(36)).join('');
export const stem = (name) =>
  name
    .replace(/\.fold\.json$|\.html?$/i, '')
    .replace(/[\u0000-\u001f\\/:*?"<>|]/g, '-')
    .slice(0, 140) || 'document';
export const narrow = () => matchMedia('(max-width:690px)').matches;

export class Session {
  constructor() {
    this.busy = 0;
    this.current = null;
    this.selected = null;
    this.tab = 'format';
    this.view = null;
    this.model = blank();
    this.scale = 1;
    this.zoom = 0;
    this.mark = null;
    this.history = [];
    this.future = [];
    this.ids = [];
    this.showNotes = true;
    this.modelRevision = 0;
    this.isDirty = false;
    this.unsaved = false;
  }
  get root() {
    return this.doc.body || 'body';
  }
  get element() {
    return this.selected && this.view?.node(this.selected);
  }
  list() {
    return this.ids.length ? (this.model.order.length ? this.model.order : this.ids) : [this.root];
  }
  pageFor(id) {
    return nodePage(this.view.node(id), this.ids, this.root);
  }
  pageTitle() {
    return this.ids.length ? '第 ' + (this.list().indexOf(this.current) + 1) + ' 页' : '网页';
  }
  previous(delta) {
    return this.list()[this.list().indexOf(this.current) + delta];
  }
  html() {
    return exportSource(this.doc, this.model, this.ids);
  }
  async revision() {
    return fingerprint(this.sha + '\n' + JSON.stringify(this.model));
  }
  get base() {
    return stem(this.name);
  }
  async prepare(raw, name, example = false, state = null) {
    this.finish?.();
    const serial = ++this.busy;
    const doc = parseSource(raw);
    const sha = await fingerprint(raw);
    const staticHTML = inertHTML(doc);
    const key = 'fold-draft:1:' + sha;
    const frame = inertFrame('静态编辑画布');
    frame.className = 'standby';
    setSize(frame, 1440, 810);
    $('#paper').append(frame);
    try {
      const d = await loadFrame(frame, staticHTML);
      if (serial !== this.busy) {
        frame.remove();
        return;
      }
      const view = new View(doc, d, true);
      const model = state ? validateState(doc, state) : blank();
      const ids = detect(doc, d, model.options.selector);
      const displayClass = guessClass(d, ids);
      const [width, height] = inferSize(doc, d, ids);
      if (
        model.order.length &&
        (ids.length !== model.order.length || model.order.some((id) => !ids.includes(id)))
      )
        throw Error('此项目的分页信息与 HTML 不匹配。');
      if (state) exportSource(doc, model, ids);
      this.flush();
      $('#live').remove();
      frame.id = 'live';
      frame.className = '';
      frame.tabIndex = 0;
      Object.assign(this, {
        doc,
        d,
        sha,
        key,
        view,
        model,
        ids,
        displayClass,
        staticHTML,
        frame,
        name,
        example,
        selected: null,
        current: null,
        history: [],
        future: [],
        zoom: 0,
        mark: null,
        finish: null,
        tab: 'format',
        group: '',
        width,
        readWidth: 0,
        height,
        dirtyDraft: false,
        isDirty: false,
        unsaved: false,
      });
      this.current = this.list()[0];
      this.modelRevision++;
      this.configure();
      $('#name').textContent = this.name;
      $('#name').title = this.name;
      $('#badge').textContent = example ? '示例' : state ? '项目' : ids.length ? '演示' : '网页';
      $('#saved').textContent = state ? '已打开项目' : '本地编辑';
      document.title = this.name + ' · 叠页 Fold Studio';
      $('#viewport').scrollTo(0, 0);
      this.onLoad();
      if (!state) {
        let draft;
        try {
          draft = JSON.parse(localStorage.getItem(key));
          if (draft?.format !== projectFormat) draft = null;
        } catch {}
        if (draft && JSON.stringify(draft.state) !== JSON.stringify(blank())) this.offerDraft(draft);
      }
    } catch (e) {
      if (frame.id !== 'live') frame.remove();
      throw e;
    }
  }
  configure() {
    const opts = this.model.options;
    this.w = opts.width || this.width;
    this.h = opts.height || this.height;
    setSize(this.frame, this.w, this.h);
    this.view.apply(this.model, this.ids, this.current, this.displayClass);
    this.size();
  }
  size() {
    if (!this.view) return;
    const view = $('#viewport'),
      p = parseFloat(getComputedStyle($('#pad')).paddingTop) * 2;
    if (!this.ids.length) {
      const w = readWidth(this);
      if (this.w !== w) {
        this.w = w;
        this.frame.style.width = w + 'px';
      }
      const base = this.model.options.height || this.height;
      this.frame.style.height = base + 'px';
      this.h = Math.max(base, this.d.documentElement.scrollHeight, this.d.body.scrollHeight);
      this.frame.style.height = this.h + 'px';
    }
    const available = (view.clientWidth - p - 2) / this.w;
    const fit = Math.min(available, this.ids.length ? (view.clientHeight - p - 2) / this.h : 1.15);
    this.scale = clamp(this.zoom || fit, 0.05, 2);
    $('#paper').style.width = Math.floor(this.w * this.scale) + 'px';
    $('#paper').style.height = Math.floor(this.h * this.scale) + 'px';
    this.frame.style.transform = 'scale(' + this.scale + ')';
    this.view.resize(this.scale);
    this.view.outline(this.element);
    this.view.hover.hidden = true;
    $('#zoom').value = Math.round(this.scale * 100);
    $('#scaleValue').textContent = Math.round(this.scale * 100) + '%';
    this.onSize?.();
  }
  snapshot() {
    return {
      model: structuredClone(this.model),
      current: this.current,
      selected: this.selected,
      width: this.width,
      height: this.height,
      displayClass: this.displayClass,
      ids: this.ids,
    };
  }
  before(group = '') {
    const now = performance.now();
    if (!(group && this.group === group && now - this.last < 950)) {
      this.history.push(this.snapshot());
      if (this.history.length > 80) this.history.shift();
    }
    this.future = [];
    this.last = now;
    this.group = group;
  }
  change(fn, group = '', options = {}) {
    this.before(group);
    fn(this.model);
    this.changed(options);
  }
  changed(options = {}) {
    this.isDirty = true;
    this.dirtyDraft = true;
    this.unsaved = true;
    this.modelRevision++;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 370);
    $('#saved').textContent = '保存中…';
    this.render(options);
  }
  restore(delta) {
    this.finish?.();
    const list = delta < 0 ? this.history : this.future,
      other = delta < 0 ? this.future : this.history;
    if (!list.length) return;
    const old = this.model.options;
    other.push(this.snapshot());
    Object.assign(this, list.pop());
    this.group = '';
    this.mark = null;
    if (JSON.stringify(old) !== JSON.stringify(this.model.options)) {
      this.refreshOptions();
    }
    this.changed({ scroll: true });
  }
  refreshOptions() {
    this.readWidth = 0;
    this.view.restoreLayout();
    if (!this.list().includes(this.current)) this.current = this.list()[0];
    this.selected = null;
    this.configure();
    this.resetRail();
  }
  flush() {
    clearTimeout(this.timer);
    if (!this.dirtyDraft) return;
    try {
      const data = { format: projectFormat, state: this.model, time: Date.now() };
      localStorage.setItem(this.key, JSON.stringify(data));
      this.unsaved = false;
      this.dirtyDraft = false;
      $('#saved').textContent = '草稿已存本机';
    } catch {
      $('#saved').textContent = '请另存项目';
      if (!this.warned) {
        this.warned = true;
        notice('浏览器无法保存本地草稿，请及时在文件菜单中另存项目。', true);
      }
    }
  }
  edit(id) {
    return this.model.boxes[id] || (this.model.edits[id] ??= {});
  }
  setText(id, key, value) {
    if (this.model.boxes[id]) this.model.boxes[id].text = value;
    else (this.edit(id).text ??= {})[key] = value;
  }
  style(id, patch) {
    const o = (this.edit(id).style ??= {});
    if (patch.x != null || patch.y != null) {
      const base = initialLayout(this.view.node(id));
      if (base.x != null && o.x == null) o.x = base.x;
      if (base.y != null && o.y == null) o.y = base.y;
    }
    if (
      (patch.x != null || patch.y != null || patch.width != null || patch.scale != null) &&
      this.d.defaultView.getComputedStyle(this.view.node(id)).display === 'inline'
    )
      o.inline = true;
    Object.assign(o, patch);
  }
  reorder(id, to) {
    this.finish?.();
    const items = this.list().slice(),
      from = items.indexOf(id);
    if (!this.ids.length || from === to || from < 0 || to < 0 || to >= items.length) return;
    items.splice(from, 1);
    items.splice(to, 0, id);
    this.change(
      (m) => {
        m.order = items.every((k, i) => k === this.ids[i]) ? [] : items;
        this.current = id;
        this.selected = null;
        this.mark = null;
      },
      '',
      { scroll: true },
    );
    notice('第 ' + (from + 1) + ' 页已移到第 ' + (to + 1) + ' 页 · 可撤销');
  }
}
