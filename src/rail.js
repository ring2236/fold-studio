import { $, $$, icon, pad } from './ui.js';
import { clamp, label } from './model.js';
import { titleFor } from './layout.js';
import { inertFrame, loadFrame, setSize, View } from './view.js';

export class Rail {
  constructor(session, go, move) {
    this.s = session;
    this.go = go;
    this.move = move;
    this.el = $('#thumbs');
    this.cards = new Map();
    this.el.addEventListener('pointerdown', (e) => this.down(e));
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('.thumb');
      if (!b) return;
      if (this.suppress && e.detail) {
        this.suppress = false;
        return;
      }
      go(b.dataset.id);
    });
    this.el.addEventListener('keydown', (e) => {
      const key = e.target.closest('.thumb')?.dataset.id;
      if (!key || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const list = session.list(),
        idx = clamp(list.indexOf(key) + (e.key === 'ArrowUp' ? -1 : 1), 0, list.length - 1);
      if (e.altKey) move(key, idx);
      else go(list[idx]);
      this.cards.get(e.altKey ? key : list[idx])?.button.focus();
    });
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const card = this.cards.get(e.target.dataset.id);
          if (!card || card.button !== e.target) continue;
          if (e.isIntersecting) this.mount(card);
          else if (this.cards.size > 12) this.unmount(card);
        }
      },
      { root: this.el, rootMargin: '220px 0px' },
    );
    new ResizeObserver(() => this.resize()).observe(this.el);
  }
  reset() {
    this.observer.disconnect();
    this.cards.clear();
    this.el.replaceChildren();
    this.s.outline.reset();
    if (this.s.outline.enabled) return;
    const s = this.s;
    $('#total').textContent = s.list().length;
    $('#railTitle').textContent = s.ids.length ? '幻灯片' : '网页';
    for (const id of s.list()) {
      const button = document.createElement('button');
      button.className = 'thumb';
      button.dataset.id = id;
      button.innerHTML =
        '<span class="num"></span><span class="mini"></span>' +
        (s.ids.length ? '<span class="grip">' + icon('GripVertical') + '</span>' : '');
      const card = { button, id, mini: $('.mini', button), num: $('.num', button) };
      this.cards.set(id, card);
      this.el.append(button);
      this.observer.observe(button);
    }
    this.update();
  }
  async mount(card) {
    if (card.frame) return;
    const s = this.s;
    const frame = inertFrame('缩略图');
    card.frame = frame;
    frame.setAttribute('aria-hidden', 'true');
    card.mini.append(frame);
    this.size(card);
    try {
      const d = await loadFrame(frame, s.staticHTML);
      if (!frame.isConnected || card.frame !== frame) return;
      card.view = new View(s.doc, d);
      this.paint(card);
    } catch {
      this.unmount(card);
    }
  }
  unmount(card) {
    card.frame?.remove();
    card.frame = null;
    card.view = null;
  }
  size(card) {
    const s = this.s,
      h = s.ids.length ? s.h : Math.max(720, s.w * 0.69);
    card.mini.style.aspectRatio = s.w + '/' + h;
    if (!card.frame) return;
    setSize(card.frame, s.w, h);
    card.frame.style.transform = 'scale(' + card.mini.getBoundingClientRect().width / s.w + ')';
  }
  resize() {
    for (const card of this.cards.values()) this.size(card);
  }
  paint(card) {
    const s = this.s;
    if (card.view) card.view.apply(s.model, s.ids, card.id, s.displayClass);
  }
  update(repaint = true) {
    if (this.s.outline.enabled) {
      if (repaint) this.s.outline.draw();
      return;
    }
    const s = this.s,
      list = s.list();
    const dirty = new Set();
    for (const id of Object.keys(s.model.edits)) dirty.add(s.pageFor(id));
    for (const o of Object.values(s.model.boxes)) dirty.add(o.page);
    for (const id of Object.keys(s.model.notes)) dirty.add(id);
    list.forEach((id, i) => {
      const c = this.cards.get(id);
      if (!c) return;
      const b = c.button;
      if (this.el.children[i] !== b) {
        // Plain insertBefore unloads nested iframe documents. Keep the frame alive when possible.
        const before = this.el.children[i] || null;
        if (this.el.moveBefore) this.el.moveBefore(b, before);
        else {
          const mounted = !!c.frame;
          this.unmount(c);
          this.el.insertBefore(b, before);
          if (mounted) this.mount(c);
        }
      }
      b.classList.toggle('current', id === s.current);
      b.setAttribute('aria-current', id === s.current ? 'page' : 'false');
      b.classList.toggle('changed', dirty.has(id) || (!!s.model.order.length && s.ids[i] !== id));
      const pins = s.model.pins.filter((p) => !p.closed && p.page === id).length;
      if (pins) b.dataset.pins = pins;
      else delete b.dataset.pins;
      c.num.textContent = pad(i + 1);
      b.title = pad(i + 1) + '  ' + titleFor(s.d, id, i) + (s.ids.length ? ' · 拖动或按 Alt + ↑ ↓ 排序' : '');
      b.setAttribute('aria-label', b.title);
      this.size(c);
      if (repaint) this.paint(c);
    });
  }
  reveal() {
    this.cards.get(this.s.current)?.button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  down(e) {
    const b = e.target.closest('.thumb');
    if (!b || e.button !== 0 || !this.s.ids.length || this.dragging) return;
    if (e.pointerType === 'touch' && !e.target.closest('.num,.grip')) return;
    this.suppress = false;
    this.dragging = true;
    const id = b.dataset.id,
      pointer = e.pointerId,
      from = this.s.list().indexOf(id);
    const root = this.el;
    let ghost,
      line,
      x = e.clientX,
      y = e.clientY,
      idx = from,
      raf;
    b.setPointerCapture(pointer);
    const position = () => {
      const area = root.getBoundingClientRect();
      if (!line) return;
      const items = $$('.thumb', root);
      let slot = 0;
      while (slot < items.length) {
        const r = items[slot].getBoundingClientRect();
        if (y < r.top + r.height / 2) break;
        slot++;
      }
      idx = slot > from ? slot - 1 : slot;
      const r = items[Math.min(slot, items.length - 1)].getBoundingClientRect();
      const drop = slot === items.length ? r.bottom : r.top;
      Object.assign(line.style, {
        left: area.left + 8 + 'px',
        width: area.width - 16 + 'px',
        height: '3px',
        top: clamp(drop, area.top, area.bottom - 3) + 'px',
      });
      Object.assign(ghost.style, {
        left: clamp(x + 12, 5, innerWidth - 156) + 'px',
        top: clamp(y + 12, 5, innerHeight - 62) + 'px',
      });
      ghost.textContent =
        pad(from + 1) + ' → ' + pad(idx + 1) + '  ' + label(titleFor(this.s.d, id, from), 9);
    };
    const tick = () => {
      const rect = root.getBoundingClientRect();
      const dy = y < rect.top + 32 ? -9 : y > rect.bottom - 32 ? 9 : 0;
      if (dy) {
        root.scrollTop += dy;
        position();
      }
      raf = requestAnimationFrame(tick);
    };
    const move = (ev) => {
      if (ev.pointerId !== pointer) return;
      x = ev.clientX;
      y = ev.clientY;
      if (!ghost) {
        if (Math.hypot(x - e.clientX, y - e.clientY) < 5) return;
        ghost = document.createElement('div');
        line = document.createElement('div');
        ghost.className = 'sortGhost';
        line.className = 'dropLine';
        document.body.append(ghost, line);
        document.body.classList.add('sorting');
        b.classList.add('moving');
        this.suppress = true;
        tick();
      }
      position();
    };
    const key = (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        end(ev);
      }
    };
    const end = (ev) => {
      if (ev.pointerId != null && ev.pointerId !== pointer) return;
      this.dragging = false;
      b.removeEventListener('pointermove', move);
      b.removeEventListener('pointerup', end);
      b.removeEventListener('lostpointercapture', end);
      b.removeEventListener('pointercancel', end);
      window.removeEventListener('keydown', key, true);
      cancelAnimationFrame(raf);
      if (b.hasPointerCapture(pointer)) b.releasePointerCapture(pointer);
      b.classList.remove('moving');
      document.body.classList.remove('sorting');
      if (!ghost) return;
      ghost.remove();
      line.remove();
      if (ev.type === 'pointerup' && idx !== from) this.move(id, idx);
    };
    b.addEventListener('pointermove', move);
    b.addEventListener('pointerup', end);
    b.addEventListener('lostpointercapture', end);
    b.addEventListener('pointercancel', end);
    window.addEventListener('keydown', key, true);
  }
}
