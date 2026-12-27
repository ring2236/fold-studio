import { $, $$, dialog, closeModal, notice, icon } from './ui.js';
import { sourceText } from './source.js';
import { esc } from './model.js';

export const hosted = ['https:', 'http:'].includes(location.protocol);
export const inExtension = location.protocol === 'chrome-extension:';
let installEvent;
if (hosted) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    $('#installApp').hidden = true;
  });
}
const webHandles = hosted && typeof window.showOpenFilePicker === 'function';
const types = [
  {
    description: 'HTML 或叠页项目',
    accept: { 'text/html': ['.html', '.htm'], 'application/json': ['.json'] },
  },
];
function savedHandles(list) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('fold-studio-files', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('library');
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error('文件历史暂时不可用'));
    request.onsuccess = () => {
      const db = request.result,
        tx = db.transaction('library', list ? 'readwrite' : 'readonly');
      const store = tx.objectStore('library');
      const op = list ? store.put(list, 'recent') : store.get('recent');
      tx.oncomplete = () => {
        db.close();
        resolve(list || op.result || []);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export class Library {
  constructor(s, actions, read) {
    this.s = s;
    this.a = actions;
    this.read = read;
    this.active = false;
    this.files = [];
    $('#fileArea').onclick = (e) => {
      if (!e.target.closest('#pasteCode')) this.pick();
    };
    $('#pasteCode').onclick = () => this.pasteDialog();
    document.addEventListener('paste', (e) => {
      if (!this.active || $('#modal').open || !e.clipboardData) return;
      const files = e.clipboardData.files;
      if (files.length === 1) {
        e.preventDefault();
        return this.import(files[0]);
      }
      const text = e.clipboardData.getData('text/plain');
      if (!text) return;
      e.preventDefault();
      const source = sourceText(text);
      if (source) this.a.paste(source);
      else this.pasteDialog(text);
    });
    $('#goHome').onclick = () => this.show();
    $('#resume').onclick = () => this.hide();
    $('#installApp').hidden = !hosted || matchMedia('(display-mode: standalone)').matches;
    $('#installApp').onclick = () => this.install();
    $('#extensionDocs').hidden = inExtension;
    $('#recentClear').onclick = async () => {
      try {
        await savedHandles([]);
        await this.renderRecent();
      } catch {
        notice('浏览器无法清除列表。', true);
      }
    };
    for (const b of $$('[data-demo]')) b.onclick = () => actions[b.dataset.demo]();
    document.addEventListener('keydown', (e) => {
      if (!this.active || $('#modal').open) return;
      if (e.key === 'Escape' && s.view) this.hide();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        this.pick();
      }
    });
  }
  pasteDialog(value = '') {
    const modal = dialog(
      '粘贴 HTML 源码',
      '<p>可以直接粘贴 AI 生成的 HTML 代码块。首页也支持按 ⌘ / Ctrl + V 粘贴。</p><textarea id="pastedHTML" spellcheck="false" aria-label="HTML 源码" placeholder="&lt;!doctype html&gt;"></textarea><div class="row end"><button class="secondary" data-do="cancel">取消</button><button class="primary" data-do="open">打开编辑</button></div>',
      () => {
        const raw = sourceText(input.value);
        if (!raw) throw Error('没有找到 HTML 标签。请粘贴网页的源代码。');
        closeModal();
        this.a.paste(raw);
      },
      670,
    );
    const input = $('#pastedHTML', modal);
    input.value = value;
    input.focus();
  }
  async pick() {
    if (webHandles) {
      let handle;
      try {
        [handle] = await window.showOpenFilePicker({ types, multiple: false, id: 'fold-studio-open' });
      } catch (e) {
        if (e.name === 'AbortError') return;
        $('#file').click();
        return;
      }
      return this.reopen(handle);
    }
    $('#file').click();
  }
  async allowLaunch() {
    if (!hosted || !window.launchQueue?.setConsumer) return;
    window.launchQueue.setConsumer(async ({ files }) => {
      if (!files?.length) return;
      await this.reopen(files[0]);
      if (files.length > 1) notice('一次打开一个文件，已载入第一个。');
    });
  }
  async reopen(handle) {
    try {
      if (!handle || handle.kind !== 'file') throw Error();
      if ((await handle.queryPermission({ mode: 'read' })) !== 'granted') {
        if ((await handle.requestPermission({ mode: 'read' })) !== 'granted') {
          notice('未获得读取权限，可以重新选择文件。', true);
          return;
        }
      }
      await this.import(await handle.getFile(), handle);
    } catch {
      notice('无法打开该文件，它可能已移动。请重新选择。', true);
    }
  }
  async import(file, handle) {
    const ok = await this.read(file);
    if (!ok || !webHandles || !handle) return;
    try {
      const old = await savedHandles(),
        items = [{ handle, time: Date.now() }];
      for (const item of old) {
        if (items.length === 5) break;
        if (!(await item.handle.isSameEntry(handle))) items.push(item);
      }
      await savedHandles(items);
    } catch {} // A browser may allow reading the file but disable persistent storage.
  }
  async renderRecent() {
    const section = $('#recent'),
      list = $('#recentList');
    section.hidden = true;
    list.replaceChildren();
    if (!webHandles) return;
    try {
      this.files = await savedHandles();
    } catch {
      return;
    }
    if (!this.files.length) return;
    this.files.forEach(({ handle, time }) => {
      const b = document.createElement('button');
      b.innerHTML =
        icon('FileCode2') +
        '<span>' +
        esc(handle.name) +
        '</span><small>' +
        new Date(time).toLocaleDateString('zh-CN') +
        '</small>' +
        icon('ChevronRight');
      b.onclick = () => this.reopen(handle);
      list.append(b);
    });
    section.hidden = false;
  }
  show(message = '') {
    this.s.finish?.();
    this.s.flush();
    this.active = true;
    $('#home').hidden = false;
    $('#desk').inert = true;
    $('body>header').inert = true;
    $('#resume').hidden = !this.s.view;
    $('#homeNote').hidden = !message;
    $('#homeNote').textContent = message;
    this.renderRecent();
    $('#home').scrollTop = 0;
  }
  hide() {
    this.active = false;
    $('#home').hidden = true;
    $('#desk').inert = false;
    $('body>header').inert = false;
  }
  async install() {
    if (installEvent) {
      const event = installEvent;
      installEvent = null;
      try {
        await event.prompt();
        await event.userChoice;
        return;
      } catch {}
    }
    dialog(
      '把叠页放在手边',
      '<p>直接收藏这个网址，随时可以在线编辑。也可以在桌面 Chrome 或 Edge 的地址栏、浏览器菜单中查找安装应用的选项。</p><p>安装后，在支持的系统上可以用「打开方式」把本地 HTML 交给叠页。浏览器可能再次询问文件读取权限。</p><p>浏览器扩展为可选项，只读入你主动选择的本地 HTML。</p><div class="row end"><a class="link" href="https://github.com/ring2236/fold-studio/blob/main/EXTENSION.md" target="_blank" rel="noreferrer">浏览器扩展说明 ↗</a><button class="primary" data-do="ok">知道了</button></div>',
      closeModal,
    );
  }
}

export function installWebApp() {
  if (!hosted) return;
  const manifest = document.createElement('link');
  manifest.rel = 'manifest';
  manifest.href = './manifest.webmanifest';
  document.head.append(manifest);
  const favicon = document.createElement('link');
  favicon.rel = 'icon';
  favicon.href = './fold-192.png';
  document.head.append(favicon);
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  }
}
