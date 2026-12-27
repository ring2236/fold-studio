import { validateGroup, clamp, label } from './model.js';
export const keyOf = (el) => el?.getAttribute('data-fse');
export const profiles = [
  '.reveal .slides > section',
  '.slides > .slide',
  '.deck > .slide',
  '[data-slide]',
  '.slide',
  'section[data-title]',
  'section[data-page]',
  '[role="group"][aria-roledescription="slide"]',
  'section',
  '.page',
];
export function detect(doc, d, selector = '') {
  if (selector === 'document') return [];
  for (const pattern of selector ? [selector] : profiles) {
    let matches;
    try {
      matches = Array.from(d.querySelectorAll(pattern)).filter(
        (el) => keyOf(el) && !el.closest('template,nav,aside,footer'),
      );
    } catch {
      throw Error('CSS 选择器无效');
    }
    const groups = new Map();
    for (const el of matches) {
      const parent = el.parentElement;
      if (!groups.has(parent)) groups.set(parent, []);
      groups.get(parent).push(el);
    }
    const best = [...groups.values()].sort((a, b) => b.length - a.length)[0];
    if (!best || best.length < 2) continue;
    if (
      !selector &&
      ['section', '.page'].includes(pattern) &&
      !best.some(
        (e) =>
          e.matches('.current,.active,.present,[hidden],[data-slide],[aria-hidden]') ||
          d.defaultView.getComputedStyle(e).display === 'none' ||
          e.parentElement.matches('.slides,.deck,#slides,#deck,#stage,[data-deck]'),
      )
    )
      continue;
    if (selector && (groups.size !== 1 || best.length !== matches.length))
      throw Error('只支持同一父节点下的平级页面。');
    const ids = best.map(keyOf);
    if (validateGroup(doc, ids)) return ids;
  }
  if (selector) throw Error('未找到至少两个有完整结束标签的同级页面。');
  return [];
}
export function inferSize(doc, d, ids) {
  const fallback = ids.length ? [1440, 810] : [1280, 900];
  if (!ids.length) return fallback;
  const body = d.body,
    first = d.querySelector('[data-fse="' + ids[0] + '"]');
  const widthAttr = Number(body.dataset.slideWidth),
    heightAttr = Number(body.dataset.slideHeight);
  const valid = (x, y) => x >= 300 && x <= 5000 && y >= 220 && y <= 5000;
  if (valid(widthAttr, heightAttr)) return [widthAttr, heightAttr];
  const selected =
    ids
      .map((id) => d.querySelector('[data-fse="' + id + '"]'))
      .find((e) => e.getBoundingClientRect().width) || first;
  for (const el of [first.parentElement, selected]) {
    if (el.matches('html,body')) continue;
    const style = d.defaultView.getComputedStyle(el);
    const x = Math.round(parseFloat(style.width)),
      y = Math.round(parseFloat(style.height));
    if (
      valid(x, y) &&
      x / y > 0.5 &&
      x / y < 3.1 &&
      !(el === selected && ids.length > 1 && first.parentElement.offsetHeight > y * 1.6 && y < 460)
    )
      return [x, y];
  }
  return fallback;
}
export function prepareCanvas(d, ids, current, displayClass, settings = {}) {
  const style = d.defaultView;
  const slides = ids.map((id) => d.querySelector('[data-fse="' + id + '"]'));
  for (let i = 0; i < ids.length; i++) {
    const el = slides[i],
      act = ids[i] === current;
    if (displayClass) el.classList.toggle(displayClass, act);
    if (settings.activate && /^[\w-]+$/.test(settings.activate)) el.classList.toggle(settings.activate, act);
    if (act) {
      el.hidden = false;
      el.removeAttribute('inert');
      el.setAttribute('aria-hidden', 'false');
      if (el.style.display === 'none') el.style.removeProperty('display');
      if (style.getComputedStyle(el).display === 'none')
        el.style.setProperty('display', settings.display || 'block', 'important');
      if (settings.display) el.style.setProperty('display', settings.display, 'important');
      el.style.setProperty('visibility', 'visible', 'important');
      el.style.setProperty('opacity', '1', 'important');
      if (style.getComputedStyle(el).transform !== 'none')
        el.style.setProperty('transform', 'none', 'important');
      const pa = el.parentElement;
      if (pa.matches('#stage,.stage,.deck,.slides')) {
        pa.style.setProperty('--scale', '1');
        if (slides.some((s) => s.hasAttribute('data-dark')))
          pa.classList.toggle('dark', el.hasAttribute('data-dark'));
        if (pa.classList.contains('cover') || slides.some((s) => s.matches('.cover,[data-cover]')))
          pa.classList.toggle('cover', i === 0 || el.matches('.cover,[data-cover]'));
      }
    } else el.style.setProperty('display', 'none', 'important');
  }
}
export function guessClass(d, ids) {
  const slides = ids.map((id) => d.querySelector('[data-fse="' + id + '"]'));
  return (
    ['active', 'present', 'current', 'is-active', 'visible', 'show', 'on'].find((c) =>
      slides.some((s) => s.classList.contains(c)),
    ) || ''
  );
}
export function titleFor(d, id, idx) {
  const el = id === 'body' ? d.body : d.querySelector('[data-fse="' + id + '"]');
  return label(
    el?.querySelector('h1,h2,h3')?.textContent ||
      el?.getAttribute('data-title') ||
      el?.id ||
      '页面 ' + (idx + 1),
    52,
  );
}
export function nodeStyle(el) {
  return el.ownerDocument.defaultView.getComputedStyle(el);
}
export function rect(el) {
  if (!el) return null;
  const b = el.getBoundingClientRect();
  if (el.matches('h1,h2,h3,h4,p,li,blockquote,figcaption') && el.textContent.trim() && !el.style.width) {
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(el);
    const q = range.getBoundingClientRect();
    if (q.width && q.height && q.width < b.width) return q;
  }
  return b;
}
export function pxColor(value) {
  return (
    '#' +
    (value.match(/\d+/g) || [0, 0, 0])
      .slice(0, 3)
      .map((n) => clamp(+n, 0, 255).toString(16).padStart(2, '0'))
      .join('')
  );
}
