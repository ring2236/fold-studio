import { esc } from './model.js';
import icons from 'virtual:icons';
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const pad = (n) => String(n).padStart(2, '0');
export const icon = (name) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
  (icons[name] || '') +
  '</svg>';
export function setup() {
  for (const i of $$('[data-icon]')) i.outerHTML = icon(i.dataset.icon);
  for (const b of $$('button[title]')) if (!b.textContent.trim()) b.setAttribute('aria-label', b.title);
  $('#dismiss').onclick = closeModal;
  $('#modal').addEventListener('close', () => {
    if (!$('#modal').open) $('#modalBody').replaceChildren();
  });
}
export const button = (key, ic, title, on = false, extra = '') =>
  '<button data-do="' +
  key +
  '" class="' +
  (on ? 'active ' : '') +
  extra +
  '" title="' +
  esc(title) +
  '" aria-label="' +
  esc(title) +
  '">' +
  icon(ic) +
  '</button>';
export const row = (action, ic, title, hint = '') =>
  '<button class="menuBtn" data-do="' +
  action +
  '">' +
  icon(ic) +
  '<span><b>' +
  esc(title) +
  '</b><small>' +
  esc(hint) +
  '</small></span></button>';
export const unit = (key, label, value, min, max, step = 1, post = '') =>
  '<label class="unit">' +
  label +
  '<input data-set="' +
  key +
  '" aria-label="' +
  label +
  '" type="number" value="' +
  Math.round(value * 100) / 100 +
  '" min="' +
  min +
  '" max="' +
  max +
  '" step="' +
  step +
  '">' +
  post +
  '</label>';
export function field(key, title, value, max = 256, lines = 1) {
  const attrs = ' data-set="' + key + '" maxlength="' + max + '" aria-label="' + esc(title) + '"';
  return (
    '<label>' +
    esc(title) +
    (lines > 1
      ? '<textarea class="runField" rows="' + lines + '"' + attrs + '>' + esc(value) + '</textarea>'
      : '<input ' + attrs + ' value="' + esc(value) + '">') +
    '</label>'
  );
}
export function selectField(key, title, options, active) {
  return (
    '<select data-set="' +
    key +
    '" aria-label="' +
    esc(title) +
    '">' +
    options
      .map(
        ([v, name]) =>
          '<option value="' +
          esc(v) +
          '"' +
          (String(v) === String(active) ? ' selected' : '') +
          '>' +
          esc(name) +
          '</option>',
      )
      .join('') +
    '</select>'
  );
}
export function finishButtons(label = '应用') {
  return (
    '<div class="row end"><button class="secondary" data-do="cancel">取消</button><button class="primary" data-do="apply">' +
    label +
    '</button></div>'
  );
}
export function closeModal() {
  $('#modal').close();
}
export function dialog(title, content, onAction, width = 460) {
  $('#toast').hidden = true;
  const modal = $('#modal'),
    body = $('#modalBody');
  $('#modalTitle').textContent = title;
  modal.style.width = 'min(' + width + 'px,94vw)';
  body.innerHTML = content;
  body.onclick = async (e) => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    if (b.dataset.do === 'cancel') return closeModal();
    try {
      await onAction?.(b.dataset.do, b);
    } catch (err) {
      notice(err.message, true);
    }
  };
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  return body;
}
export function notice(text, error = false) {
  const toast = $('#toast');
  toast.textContent = text;
  toast.hidden = false;
  const parent = $('#modal').open ? $('#modal') : document.body;
  if (toast.parentElement !== parent) parent.append(toast);
  toast.style.background = error ? '#933b32' : '';
  clearTimeout(notice.timer);
  notice.timer = setTimeout(
    () => {
      toast.hidden = true;
    },
    error ? 4700 : 2800,
  );
}
export function saveAs(name, text, type = 'application/json') {
  const a = document.createElement('a'),
    url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url;
  a.download = name;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 45000);
}
export async function fingerprint(source) {
  const bytes = new TextEncoder().encode(source);
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((i) => i.toString(16).padStart(2, '0')).join('');
  }
  // Draft namespace on non-secure development origins, not an authentication token.
  let hash = 0;
  for (const v of bytes) hash = Math.imul(hash ^ v, 16777619);
  return bytes.length + '-' + (hash >>> 0).toString(36);
}
