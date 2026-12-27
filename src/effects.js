import { esc, styleCSS, effectAttrs } from './model.js';
export const effectCSS = `
[data-fold-fx]{cursor:pointer}
[data-fold-fx]:focus-visible{outline:3px solid #8f83fc;outline-offset:5px}
[data-fold-fx].fold-covered{position:relative;color:transparent!important;user-select:none}
[data-fold-fx].fold-covered>*{visibility:hidden}
[data-fold-fx].fold-covered:after{content:attr(data-fold-value) "  ↗";position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:3px 10px;border:1px dashed #7466e2;border-radius:6px;color:#48369d;background:#f0eeff;letter-spacing:normal;font:600 clamp(14px,1.7vw,26px)/1.4 system-ui,sans-serif}
.fold-pop{position:fixed;z-index:2147483647;max-width:min(390px,88vw);white-space:pre-line;font:17px/1.65 system-ui,sans-serif;background:#172239;color:white;box-shadow:0 5px 24px #14172e38;border-radius:10px;padding:15px 20px}
@media print{[data-fold-fx].fold-covered{color:inherit!important}[data-fold-fx].fold-covered:after,.fold-pop{display:none}[data-fold-fx].fold-covered>*{visibility:visible}}
`;
export const widgetStyle =
  'color:#172d38;background:#fbfcfe;border:1px solid #d5dce8;border-radius:16px;padding:22px 26px;box-shadow:0 8px 32px #1e2d521a;box-sizing:border-box;font:20px/1.45 system-ui,sans-serif;text-align:left;';
export const boxBase =
  'position:absolute;display:block;left:0;top:0;z-index:5;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;';
export function amount(n, factor, mode) {
  return Math.round((mode === 'square' ? n * n : mode === 'percent' ? n / 100 : n) * factor * 100) / 100;
}
export function widgetInner(o) {
  const m = amount(o.initial, o.factor, o.mode);
  return (
    '<div style="font-weight:650">' +
    esc(o.title) +
    '</div><div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin:8px 0"><span data-fs-n style="font-size:18px">N = ' +
    o.initial +
    '</span><strong data-fs-output style="color:#5144ca;font:600 30px/1.2 system-ui">' +
    m +
    '</strong></div><input aria-label="N" type="range" step="1" min="0" max="' +
    o.max +
    '" value="' +
    o.initial +
    '" style="width:100%;height:22px;accent-color:#6555df;margin:4px 0;cursor:pointer"><div style="font-size:16px;color:#607481">' +
    (o.mode === 'square' ? 'N²' : o.mode === 'percent' ? 'N / 100' : 'N') +
    ' × ' +
    o.factor +
    '</div>'
  );
}
export function boxMarkup(o) {
  const exp = o.type === 'experiment';
  const fx = Object.entries(effectAttrs(o.effect))
    .map(([k, v]) => ' ' + k + '="' + esc(v) + '"')
    .join('');
  return (
    '<div data-fold-box="' +
    (exp ? 'experiment' : 'text') +
    '"' +
    fx +
    (exp ? ' data-fold-widget="' + esc(JSON.stringify(o.widget)) + '"' : '') +
    ' style="' +
    esc(boxBase + (exp ? widgetStyle : '') + styleCSS(o.style)) +
    '">' +
    (exp ? widgetInner(o.widget) : esc(o.text)) +
    '</div>'
  );
}
// The runtime is bundled into exports only when an interaction is explicitly added.
function install() {
  const root = document;
  for (const el of root.querySelectorAll('[data-fold-widget]')) {
    let config;
    try {
      config = JSON.parse(el.getAttribute('data-fold-widget'));
    } catch {
      continue;
    }
    const control = el.querySelector('input'),
      out = el.querySelector('[data-fs-output]'),
      nLabel = el.querySelector('[data-fs-n]');
    if (!control || !out || !nLabel) continue;
    control.addEventListener('input', () => {
      const n = Number(control.value);
      const v = config.mode === 'square' ? n * n : config.mode === 'percent' ? n / 100 : n;
      out.textContent = String(Math.round(v * config.factor * 100) / 100);
      nLabel.textContent = 'N = ' + n;
    });
    control.addEventListener('keydown', (e) => e.stopPropagation());
  }
  for (const el of root.querySelectorAll('[data-fold-fx]')) {
    const type = el.getAttribute('data-fold-fx'),
      value = el.getAttribute('data-fold-value') || '';
    const lines = value.split('\n').filter(Boolean);
    let index = 0,
      tip = null;
    const orig = el.textContent;
    el.tabIndex = 0;
    if (type === 'reveal') {
      el.classList.add('fold-covered');
      el.setAttribute('aria-expanded', 'false');
      el.setAttribute('aria-label', value);
    }
    function toggle(e) {
      e.stopPropagation();
      e.preventDefault();
      if (type === 'reveal') {
        const hidden = el.classList.toggle('fold-covered');
        el.setAttribute('aria-expanded', String(!hidden));
        if (hidden) el.setAttribute('aria-label', value);
        else el.removeAttribute('aria-label');
      } else if (type === 'cycle' && lines.length) {
        index = (index + 1) % (lines.length + 1);
        el.textContent = index ? lines[index - 1] : orig;
      } else if (type === 'hint') {
        if (tip?.isConnected) {
          tip.remove();
          return;
        }
        root.querySelectorAll('.fold-pop').forEach((t) => t.remove());
        tip = root.createElement('div');
        tip.className = 'fold-pop';
        tip.textContent = value;
        root.body.append(tip);
        const b = el.getBoundingClientRect();
        tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, b.left)) + 'px';
        tip.style.top =
          Math.max(
            8,
            b.bottom + tip.offsetHeight + 14 > innerHeight ? b.top - tip.offsetHeight - 10 : b.bottom + 10,
          ) + 'px';
        root.addEventListener('click', () => tip?.remove(), { once: true });
      }
    }
    el.addEventListener('click', toggle);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') toggle(e);
      else if (e.key === 'Escape') tip?.remove();
    });
  }
}
export const effectScript = ';(' + install.toString() + ')();';
