import { clamp } from './model.js';
import { scrollToNode } from './outline.js';
import { nodeStyle, rect } from './layout.js';
import { pickRun, startText, stateForNode, measure, position } from './view.js';
import { narrow, uid } from './session.js';
import { $, notice } from './ui.js';

export class Gestures {
  constructor(s, actions) {
    this.s = s;
    this.a = actions;
    window.addEventListener('keydown', (e) => this.keys(e));
  }
  attach() {
    const s = this.s,
      d = s.d,
      view = s.view;
    d.addEventListener('keydown', (e) => this.keys(e));
    d.addEventListener('pointerdown', (e) => this.down(e));
    d.addEventListener('pointermove', (e) => {
      if (this.current || s.finish || e.pointerType === 'touch') return;
      const id = view.key(e.target);
      view.outline(id && id !== s.selected ? view.node(id) : null, true);
    });
    d.addEventListener('pointerleave', () => {
      view.hover.hidden = true;
    });
    d.addEventListener('dblclick', (e) => {
      if (e.target.closest('[contenteditable],.fs-label')) return;
      e.preventDefault();
      const id = view.key(e.target);
      if (id) {
        this.a.select(id);
        if (s.element?.matches('img')) this.a.photo();
        else this.edit(e);
      }
    });
    d.addEventListener(
      'click',
      (e) => {
        if (e.target.closest('[contenteditable],.fs-label')) return;
        e.preventDefault();
        if (this.dragged) {
          this.dragged = false;
          return;
        }
        const summary = e.target.closest('summary');
        if (summary && e.detail <= 1 && summary.parentElement.matches('details')) {
          const section = summary.parentElement;
          section.open = !section.open;
          s.size();
          s.outline.syncFolds();
          return;
        }
        const link = e.target.closest('a[href^="#"]');
        if (link && !s.ids.length && e.detail === 1) {
          let target;
          try {
            target = d.getElementById(decodeURIComponent(link.getAttribute('href').slice(1)));
          } catch {}
          if (target?.dataset.fse) s.outline.jump(target.dataset.fse, true);
        }
      },
      true,
    );
    d.addEventListener('submit', (e) => e.preventDefault(), true);
    d.addEventListener('dragstart', (e) => e.preventDefault());
    d.addEventListener('drop', (e) => this.a.drop(e));
    d.addEventListener('dragover', (e) => e.preventDefault());
    d.addEventListener(
      'scroll',
      () => {
        view.outline(s.element);
        view.hover.hidden = true;
      },
      true,
    );
    d.addEventListener('input', (e) => {
      if (e.target.matches('input[type=range],input[type=number]')) {
        const value = e.target.getAttribute('value');
        if (value !== null) e.target.value = value;
      }
    });
  }
  edit(point) {
    const s = this.s,
      id = s.selected;
    if (!id || s.finish) return;
    const run = pickRun(s.d, s.view, id, point);
    if (run === null) {
      this.a.tab(s.model.boxes[id]?.type === 'experiment' ? 'lab' : 'format');
      notice('这个元素没有直接文字。可以双击其中的文字，或在右侧修改属性。');
      return;
    }
    s.finish = startText(
      s.d,
      s.view,
      id,
      run,
      (v) => {
        s.before();
        s.setText(id, String(run), v);
        s.changed();
      },
      () => {
        s.finish = null;
        s.view.outline(s.element);
        this.a.status();
      },
    );
    this.a.status();
  }
  down(e) {
    const s = this.s;
    if (e.button !== 0 || e.target.closest('[contenteditable],.fs-label') || this.current) return;
    this.dragged = false;
    const handle = e.target.closest('.fs-handle')?.dataset.resize;
    const id = handle ? s.selected : s.view.key(e.target);
    s.finish?.();
    if (narrow()) $('#desk').classList.add('noSide', 'noRail');
    this.a.select(id);
    if (!s.element) return;
    e.preventDefault();
    const el = s.element;
    s.frame.contentWindow.focus();
    s.view.hover.hidden = true;
    const { style } = stateForNode(s.doc, s.model, id, el);
    const b = rect(el),
      initial = measure(el);
    const data = {
      id,
      el,
      handle,
      b,
      initial,
      origin: { ...style },
      moved: false,
      pointer: e.pointerId,
      target: e.target,
      startX: e.clientX,
      startY: e.clientY,
    };
    this.current = data;
    const move = (ev) => this.move(ev);
    const end = (ev) => {
      if (ev.pointerId !== data.pointer) return;
      data.target.removeEventListener('pointermove', move);
      for (const k of ['pointerup', 'lostpointercapture', 'pointercancel'])
        data.target.removeEventListener(k, end);
      if (data.target.hasPointerCapture(data.pointer)) data.target.releasePointerCapture(data.pointer);
      this.current = null;
      s.view.gx.hidden = true;
      s.view.gy.hidden = true;
      if (data.moved) {
        this.dragged = true;
        s.changed();
      }
    };
    data.target.setPointerCapture(e.pointerId);
    data.target.addEventListener('pointermove', move);
    for (const k of ['pointerup', 'lostpointercapture', 'pointercancel'])
      data.target.addEventListener(k, end);
  }
  move(e) {
    const s = this.s,
      t = this.current;
    if (!t || e.pointerId !== t.pointer) return;
    let dx = e.clientX - t.startX,
      dy = e.clientY - t.startY;
    if (!t.moved) {
      if (Math.hypot(dx, dy) * s.scale < 3) return;
      t.moved = true;
      s.before();
    }
    const { b, origin } = t;
    let update;
    if (t.handle === 'width') {
      update = { width: clamp(Math.round(t.initial.width + dx / (origin.scale || 1)), 12, 20000) };
    } else if (t.handle === 'scale') {
      const scale =
        (origin.scale || 1) *
        (1 + (dx * b.width + dy * b.height) / Math.max(1, b.width * b.width + b.height * b.height));
      update = { scale: clamp(Math.round(scale * 100) / 100, 0.05, 8) };
    } else {
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      s.view.gx.hidden = true;
      s.view.gy.hidden = true;
      if (!e.altKey) {
        const threshold = 4 / s.scale,
          cx = s.w / 2 - (b.left + dx + b.width / 2),
          cy = s.h / 2 - (b.top + dy + b.height / 2);
        if (Math.abs(cx) < threshold) {
          dx += cx;
          s.view.gx.hidden = false;
          position(s.view.gx, s.w / 2, 0, 1 / s.scale, s.h);
        }
        if (Math.abs(cy) < threshold) {
          dy += cy;
          s.view.gy.hidden = false;
          position(s.view.gy, 0, s.h / 2, s.w, 1 / s.scale);
        }
      }
      update = {
        x: clamp(Math.round((origin.x || 0) + dx), -20000, 20000),
        y: clamp(Math.round((origin.y || 0) + dy), -20000, 20000),
      };
    }
    s.style(t.id, update);
    if (s.model.boxes[t.id]) s.view.applyBox(t.id, s.model.boxes[t.id]);
    else {
      s.view.applied.add(t.id);
      s.view.applyOne(t.id, s.model);
    }
    s.view.outline(t.el);
  }
  keys(e) {
    const s = this.s,
      a = this.a;
    if (
      e.isComposing ||
      e.keyCode === 229 ||
      !s.view ||
      !$('#home').hidden ||
      $('#modal').open ||
      e.defaultPrevented
    )
      return;
    if (!$('#playback').hidden) {
      if (e.key === 'Escape') a.exit();
      return;
    }
    const key = e.key.toLowerCase(),
      cmd = e.ctrlKey || e.metaKey;
    const run = (fn) => {
      e.preventDefault();
      fn();
    };
    if (cmd && key === 'f' && s.outline.enabled) return run(() => s.outline.focus());
    if (key === 'tab' && s.finish && s.element?.closest('td,th')) {
      const current = s.element.closest('td,th'),
        table = current.closest('table');
      if (table) {
        const targets = [];
        for (const row of table.rows)
          for (const cell of row.cells) {
            if (!cell.getClientRects().length) continue;
            const target = [cell, ...cell.querySelectorAll('[data-fse]')].find(
              (el) =>
                el.closest('td,th') === cell &&
                s.view.runs.get(el.dataset.fse)?.length &&
                el.getClientRects().length &&
                !el.closest('svg,button,select,textarea'),
            );
            if (target) targets.push({ cell, target });
          }
        const idx = targets.findIndex((item) => item.cell === current);
        const next = idx >= 0 && targets[idx + (e.shiftKey ? -1 : 1)]?.target;
        return run(() => {
          s.finish?.();
          if (!next) return;
          this.a.select(next.dataset.fse);
          if (!s.ids.length) scrollToNode(s, next, Math.min(150, $('#viewport').clientHeight / 3));
          this.edit();
        });
      }
    }
    if (cmd && key === 's') return run(e.shiftKey ? a.project : a.save);
    if (cmd && key === 'o') return run(a.open);
    if (e.target.isContentEditable || e.target.matches?.('input,textarea,select,[contenteditable]')) return;
    if (cmd && key === 'z') return run(() => s.restore(e.shiftKey ? 1 : -1));
    if (cmd && key === 'y') return run(() => s.restore(1));
    if (cmd && key === 'd' && s.selected) return run(() => this.duplicate());
    if (cmd || e.altKey) return;
    if (key === 'escape')
      return run(() => {
        a.cancel();
        a.select(null);
      });
    if (key === 'c') return run(a.comment);
    if (key === 't') return run(() => this.insert('text'));
    if ((key === 'delete' || key === 'backspace') && s.selected) return run(() => this.remove());
    if (e.target.matches?.('button') && ['enter', ' '].includes(key)) return;
    if (key === 'enter' && s.selected) return run(() => this.edit());
    const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
    if (s.selected && arrows[key]) {
      return run(() => {
        const [dx, dy] = arrows[key],
          step = e.shiftKey ? 10 : 1;
        const style = stateForNode(s.doc, s.model, s.selected, s.element).style;
        s.change(
          () =>
            s.style(s.selected, {
              x: clamp((style.x || 0) + dx * step, -20000, 20000),
              y: clamp((style.y || 0) + dy * step, -20000, 20000),
            }),
          'nudge' + s.selected,
        );
      });
    }
    if (!s.ids.length) return;
    if (['arrowleft', 'arrowup', 'pageup'].includes(key)) return run(() => a.go(s.previous(-1)));
    if (['arrowright', 'arrowdown', 'pagedown'].includes(key)) return run(() => a.go(s.previous(1)));
    if (key === 'home') return run(() => a.go(s.list()[0]));
    if (key === 'end') return run(() => a.go(s.list().at(-1)));
  }
  insert(type, copy = null) {
    const s = this.s;
    s.finish?.();
    const id = uid('b'),
      page = s.current,
      parent = s.view.node(page),
      b = parent.getBoundingClientRect();
    if (!s.doc.records[page]?.canContain && page !== 'body') {
      notice('此容器缺少结束标签，不能安全插入内容。', true);
      return;
    }
    const x = clamp(Math.round((b.width - 380) / 2), 12, 20000);
    const visibleOffset = $('#viewport').scrollTop / s.scale;
    const y = clamp(Math.round((s.ids.length ? (b.height || s.h) / 2 : visibleOffset + 220) - 65), 15, 20000);
    const base = { x, y, width: Math.min(380, Math.max(120, Math.round(b.width - 40))) };
    const box =
      copy ||
      (type === 'text'
        ? { type, text: '双击编辑文字', style: { ...base, size: 34, weight: 600, line: 1.3 } }
        : {
            type,
            widget: { title: '拖动滑块，观察结果', initial: 5, max: 20, factor: 2, mode: 'square' },
            style: base,
          });
    box.page = page;
    if (nodeStyle(parent).position === 'static' && page !== 'body') box.anchor = true;
    s.change(
      (m) => {
        if (box.anchor) {
          s.style(page, { anchor: true });
          delete box.anchor;
        }
        m.boxes[id] = box;
        s.selected = id;
        s.mark = null;
        s.tab = type === 'text' ? 'format' : 'lab';
      },
      '',
      { reset: true },
    );
    if (!narrow()) this.a.tab(s.tab);
    if (type === 'text' && !copy) this.edit();
    else notice(type === 'text' ? '已复制成文本框' : '已插入参数实验，可拖动排版');
  }
  duplicate() {
    const s = this.s,
      id = s.selected;
    if (!s.element) return;
    const item = s.model.boxes[id],
      b = rect(s.element);
    if (item) {
      const copy = structuredClone(item);
      copy.style.x = clamp(copy.style.x + 22, -20000, 20000);
      copy.style.y = clamp(copy.style.y + 22, -20000, 20000);
      this.insert(copy.type, copy);
    } else {
      const text = s.element.innerText?.trim();
      if (!text) {
        notice('选中有文字的对象即可复制。');
        return;
      }
      const style = nodeStyle(s.element),
        parent = s.view.node(s.current).getBoundingClientRect();
      this.insert('text', {
        type: 'text',
        text,
        style: {
          x: Math.round(b.left - parent.left + 18),
          y: Math.round(b.top - parent.top + 18),
          width: clamp(Math.ceil(b.width) + 10, 60, 20000),
          size: clamp(parseFloat(style.fontSize) || 28, 6, 500),
          weight: clamp(parseInt(style.fontWeight) || 400, 100, 950),
        },
      });
    }
  }
  remove() {
    const s = this.s,
      id = s.selected;
    if (!s.model.boxes[id] && s.doc.records[id]?.attrs['data-fold-box'] === undefined) {
      notice('保留原始元素。双击可清空文字，新增的文本框和组件可以删除。');
      return;
    }
    s.change((m) => {
      if (m.boxes[id]) {
        const page = m.boxes[id].page;
        delete m.boxes[id];
        if (m.edits[page]?.style?.anchor && !Object.values(m.boxes).some((b) => b.page === page)) {
          delete m.edits[page].style.anchor;
          if (!Object.keys(m.edits[page].style).length) delete m.edits[page].style;
          if (!Object.keys(m.edits[page]).length) delete m.edits[page];
        }
      } else m.edits[id] = { deleted: true };
      m.pins = m.pins
        .map((p) => ({ ...p, targets: p.targets.filter((t) => t !== id) }))
        .filter((p) => p.targets.length);
      s.selected = null;
      s.mark = null;
    });
  }
}
