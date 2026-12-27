import { $, $$ } from './ui.js';
import { clamp } from './model.js';

const markers = 'h1,h2,h3,h4,h5,summary,table,img,svg,figure,[id]';
export function readingPoint(s) {
  if (s.ids.length) return null;
  const viewport = $('#viewport'),
    paper = $('#paper');
  const y = (viewport.getBoundingClientRect().top - paper.getBoundingClientRect().top) / s.scale;
  const candidates = $$(markers, s.d).filter(
    (x) => x.matches('h1,h2,h3,h4,h5,summary,table,img,svg,figure') || x.id,
  );
  let anchor = null,
    best = Infinity;
  for (const el of candidates) {
    if (el.closest('dialog,[hidden],head') || !el.getClientRects().length) continue;
    const b = el.getBoundingClientRect();
    if (Math.abs(b.top - y) < best) {
      best = Math.abs(b.top - y);
      anchor = {
        id: el.id,
        tag: el.tagName.toLowerCase(),
        nth: Array.from(s.d.getElementsByTagName(el.localName)).indexOf(el),
        offset: ((b.top - y) * s.scale) / viewport.clientHeight,
      };
    }
  }
  const fold = $$('details', s.d).map((el) => el.open);
  return {
    anchor,
    fold,
    progress: clamp(viewport.scrollTop / Math.max(1, viewport.scrollHeight - viewport.clientHeight), 0, 1),
  };
}
// Only the preview receives this transient reading position. No editor messages carry document content.
function resumeReading(data) {
  window.addEventListener(
    'load',
    () => {
      document.querySelectorAll('details').forEach((el, i) => {
        if (i < data.fold.length) el.open = data.fold[i];
      });
      const a = data.anchor;
      requestAnimationFrame(() => {
        if (!data.progress) return;
        const el =
          a && ((a.id && document.getElementById(a.id)) || document.getElementsByTagName(a.tag)[a.nth]);
        const top =
          el && el.getClientRects().length
            ? scrollY +
              el.getBoundingClientRect().top -
              (a.offset < 0 ? a.offset : Math.max(0.12, a.offset)) * innerHeight
            : (document.documentElement.scrollHeight - innerHeight) * data.progress;
        scrollTo({ top: Math.max(0, top), behavior: 'instant' });
      });
    },
    { once: true },
  );
}
export function previewAt(html, point) {
  if (!point) return html;
  const code =
    ';(' + resumeReading.toString() + ')(' + JSON.stringify(point).replaceAll('<', '\\u003c') + ');';
  return html.replace(
    '<meta name="referrer" content="no-referrer">',
    (tag) => tag + '<script data-reading-position>' + code + '</scr' + 'ipt>',
  );
}

export function setupReading(s, actions) {
  const control = $('#readingWidth');
  control.onchange = () => {
    const point = s.outline.anchor();
    s.readWidth = +control.value || 0;
    s.zoom = 0;
    s.size();
    s.outline.restorePoint(point);
    actions.status();
    s.onReadWidth?.();
  };
}
export function readWidth(s) {
  if (s.ids.length) return s.w;
  if (!s.outline.enabled) return s.model.options.width || s.width;
  const fitted = Math.round(clamp($('#viewport').clientWidth + 60, 640, 1340));
  return s.readWidth || s.model.options.width || fitted;
}
