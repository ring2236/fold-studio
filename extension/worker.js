// One user action, one local source, one new editor tab. No persistent transfer storage.
const editor = chrome.runtime.getURL('editor.html');
const pending = new Map();
function localFile(tab) {
  if (!tab?.active || !tab.url) return null;
  try {
    if (!/^file:\/\/\/(?![\/\\])/i.test(tab.url)) return null;
    const url = new URL(tab.url);
    if (/%(?:2f|5c|00)/i.test(url.pathname)) return null;
    if (url.protocol !== 'file:' || url.hostname || /^\/{2}/.test(url.pathname)) return null;
    const name = decodeURIComponent(url.pathname.split('/').at(-1));
    if (!/\.html?$/i.test(name) || /[\\/\0]/.test(name)) return null;
    url.hash = '';
    url.search = '';
    return { name, url: url.href };
  } catch {
    return null;
  }
}
async function openActive(tab) {
  const file = localFile(tab);
  if (!file || !(await chrome.extension.isAllowedFileSchemeAccess())) {
    return chrome.tabs.create({ url: editor + '#choose' });
  }
  let raw;
  try {
    const response = await fetch(file.url, { cache: 'no-store', credentials: 'omit', redirect: 'error' });
    if (!response.ok) throw Error();
    raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await response.arrayBuffer());
  } catch {
    return chrome.tabs.create({ url: editor + '#unavailable' });
  }
  const token = crypto.randomUUID();
  const opening = chrome.tabs.create({ url: editor + '#' + token });
  const record = { opening, raw, name: file.name };
  pending.set(token, record);
  setTimeout(() => pending.delete(token), 30000);
  try {
    return await opening;
  } catch (err) {
    pending.delete(token);
    throw err;
  }
}
chrome.action.onClicked.addListener(openActive);
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    message?.type !== 'fold:take' ||
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    sender.url?.split('#')[0] !== editor ||
    sender.tab?.id == null
  )
    return;
  const entry = pending.get(message.token);
  if (!entry) return;
  entry.opening
    .then((tab) => {
      if (tab.id !== sender.tab.id || !pending.delete(message.token)) {
        respond(null);
        return;
      }
      respond({ raw: entry.raw, name: entry.name });
    })
    .catch(() => respond(null));
  return true;
});
