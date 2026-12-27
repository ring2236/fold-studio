import { receiveFile, extensionPreview } from './extension.js';
import { Library, hosted, inExtension, installWebApp } from './library.js';
import report from '../examples/report.html';
import { showImage, replaceImage } from './media.js';
import sample from '../examples/ride.html';
import article from '../examples/article.html';
import { noteInfo, previewHTML, clamp } from './model.js';
import { decodeProject, project } from './project.js';
import { Session, narrow } from './session.js';
import { readingPoint, previewAt, setupReading } from './reading.js';
import { Outline } from './outline.js';
import { Rail } from './rail.js';
import { Inspector } from './inspector.js';
import { Annotations } from './ai.js';
import { Gestures } from './gestures.js';
import { help, menu, settings, preflight } from './dialogs.js';
import { $, setup, saveAs, dialog, closeModal, notice, pad, finishButtons } from './ui.js';

setup();
const s = new Session();
const actions = {
  go,
  select,
  status,
  play,
  exit,
  save,
  drop,
  report: () => openSource(report, '潮汐观察站.html', true),
  home: () => library.show(),
  paste: (raw) => openSource(raw, '粘贴的网页.html'),
  copySource: async () => {
    s.finish?.();
    const html = s.html();
    try {
      await navigator.clipboard.writeText(html);
      notice('已复制编辑后的 HTML 源码。');
    } catch {
      const modal = dialog(
        '复制 HTML 源码',
        '<p>浏览器无法自动复制。请按 ⌘ / Ctrl + C 复制选中的代码。</p><textarea id="pastedHTML" aria-label="HTML 源码" readonly></textarea><div class="row end"><button class="primary" data-do="done">完成</button></div>',
        closeModal,
        670,
      );
      const input = $('#pastedHTML', modal);
      input.value = html;
      input.focus();
      input.select();
    }
  },
  article: () => openSource(article, '窗边植物笔记.html', true),
  ride: () => openSource(sample, '十分钟骑行圈.html', true),
  project: saveProject,
  open: () => library.pick(),
  clearDraft,
  review: () => preflight(s, actions),
  settings: () => settings(s),
  photo: () => showImage(s),
  replaceImage: () => replaceImage(s),
  text: () => gestures.insert('text'),
  widget: () => gestures.insert('experiment'),
  target: () => ai.begin(true),
  comment: () => ai.begin(),
  cancel: () => {
    ai.stop();
    inspector.render();
  },
  tab: (k) => inspector.tab(k),
  lab: () => inspector.tab('lab'),
  up: parent,
  prevSlide: () => s.reorder(s.current, s.list().indexOf(s.current) - 1),
  nextSlide: () => s.reorder(s.current, s.list().indexOf(s.current) + 1),
  jump: (id) => {
    const page = s.pageFor(id);
    if (s.list().includes(page)) go(page);
    select(id);
    if (s.element && !s.ids.length) s.outline.jump(id, true);
    else s.element?.scrollIntoView({ block: 'nearest' });
  },
};
const library = new Library(s, actions, readFile);
s.outline = new Outline(s, actions);
setupReading(s, actions);
s.onReadWidth = () => inspector.render();
const rail = new Rail(s, go, (id, to) => s.reorder(id, to));
const ai = new Annotations(s, actions),
  inspector = new Inspector(s, actions, ai),
  gestures = new Gestures(s, actions);

s.onLoad = () => {
  library.hide();
  gestures.attach();
  const localView = s.view;
  s.d.addEventListener(
    'load',
    (e) => {
      if (s.view === localView && e.target.matches?.('img')) requestAnimationFrame(() => s.size());
    },
    true,
  );
  rail.reset();
  if (narrow()) $('#desk').classList.add('noRail', 'noSide');
  s.showNotes = !!s.ids.length && !narrow();
  render({ reset: true, scroll: true });
  syncNotes();
  Promise.all([...s.d.images].map((img) => img.decode?.().catch(() => {}))).then(() => s.size());
  if (s.doc.external || s.doc.relative) notice('已保留资源路径。静态画布不加载外部文件。');
};
s.onSize = () => {
  ai.draw();
  s.outline.sync();
};
s.resetRail = () => rail.reset();
s.render = render;
s.offerDraft = (draft) => {
  const serial = s.busy;
  dialog(
    '发现本机草稿',
    '<p>上次保存时间为 ' +
      new Date(draft.time).toLocaleString('zh-CN') +
      '。是否恢复此文件的排版、批注和讲稿？</p>' +
      '<div class="row end"><button class="secondary" data-do="cancel">使用原文件</button><button class="primary" data-do="restore">恢复草稿</button></div>',
    async () => {
      if (serial !== s.busy) return;
      await s.prepare(s.doc.raw, s.name, s.example, draft.state);
      closeModal();
      $('#saved').textContent = '已恢复草稿';
    },
  );
};

function status() {
  const ids = s.list(),
    i = ids.indexOf(s.current);
  $('#pageNum').textContent = pad(i + 1) + ' / ' + pad(ids.length);
  $('#prev').disabled = !s.previous(-1);
  $('#next').disabled = !s.previous(1);
  $('#undo').disabled = !s.history.length;
  $('#redo').disabled = !s.future.length;
  $('#dup').disabled = !s.selected;
  $('#remove').disabled = !(
    s.model.boxes[s.selected] || s.doc.records[s.selected]?.attrs['data-fold-box'] !== undefined
  );
  $('#up').disabled = !s.view.key(s.element?.parentElement);
  $('#info').textContent = s.finish
    ? 'Enter 完成 · Esc 取消'
    : s.mark?.active
      ? '在页面上圈选对象'
      : s.element
        ? '方向键微调 · Shift 加速'
        : '双击改字 · 拖动排版';
  $('#notesBtn').classList.toggle('active', s.showNotes);
  $('#notesBtn').hidden = !s.ids.length;
  s.outline.status();
}
function syncNotes() {
  const info = noteInfo(s.doc, s.current),
    field = $('#speech');
  $('#notes').hidden = !s.showNotes || !s.ids.length;
  field.disabled = !info || info.complex;
  if (document.activeElement !== field) field.value = s.model.notes[s.current] ?? info?.value ?? '';
  $('#noteState').textContent = info?.complex ? '含富文本，保留原结构' : field.value.length + ' 字';
}
function render({ keepProps = false, reset = false, scroll = false } = {}) {
  s.view.apply(s.model, s.ids, s.current, s.displayClass);
  if (!s.element?.isConnected) s.selected = null;
  s.size();
  status();
  syncNotes();
  rail.update();
  if (scroll) {
    rail.reveal();
    if (s.outline.enabled && s.element) s.outline.jump(s.selected, true);
  }
  if (!keepProps) inspector.render(reset);
  ai.draw();
}
function go(id) {
  if (!id || !s.list().includes(id)) return;
  s.finish?.();
  s.current = id;
  s.selected = null;
  s.mark = null;
  s.group = '';
  s.view.apply(s.model, s.ids, s.current, s.displayClass);
  s.view.outline(null);
  s.view.hover.hidden = true;
  if (s.ids.length) $('#viewport').scrollTo(0, 0);
  rail.update(false);
  rail.reveal();
  status();
  syncNotes();
  inspector.render(true);
  ai.draw();
  if (narrow()) $('#desk').classList.add('noRail');
}
function select(id) {
  s.selected = id || null;
  s.view.outline(s.element);
  s.view.hover.hidden = true;
  if (s.selected && s.tab === 'page') s.tab = 'format';
  if (s.selected && s.tab === 'ai' && !s.mark) s.tab = 'format';
  status();
  inspector.render(true);
  ai.draw();
}
function parent() {
  if (!s.element) return;
  const id = s.view.key(s.element.parentElement);
  if (id) select(id);
}
function save() {
  try {
    s.finish?.();
    saveAs(s.base + '-edited.html', s.html(), 'text/html;charset=utf-8');
    notice('已导出 HTML 副本。原文件未覆盖。');
  } catch (e) {
    notice(e.message, true);
  }
}
function saveProject() {
  try {
    s.finish?.();
    s.html();
    s.flush();
    saveAs(s.base + '.fold.json', JSON.stringify(project(s.doc, s.model, s.name)));
    s.unsaved = false;
    s.dirtyDraft = false;
    notice('已另存项目，包含原始 HTML 和批注。');
  } catch (e) {
    notice(e.message, true);
  }
}
function clearDraft() {
  dialog(
    '清除这个文件的本机草稿？',
    '<p>当前画布和已下载的文件会保留。再次编辑后会生成新草稿。</p>' + finishButtons('清除本机草稿'),
    () => {
      clearTimeout(s.timer);
      localStorage.removeItem(s.key);
      s.dirtyDraft = false;
      s.unsaved = s.isDirty;
      $('#saved').textContent = '已清除草稿';
      closeModal();
      notice('已清除这个文件的本机草稿');
    },
  );
}
function play() {
  try {
    s.finish?.();
    const raw = s.html();
    const run = () => {
      closeModal();
      const html = previewAt(previewHTML(raw), readingPoint(s));
      const frame = $('#show'),
        playback = $('#playback');
      playback.setAttribute('aria-busy', 'true');
      playback.hidden = false;
      // Let the child commit its reading position before exposing the first clickable frame.
      let paint, disconnect;
      const ready = () => {
        paint = requestAnimationFrame(() => {
          paint = requestAnimationFrame(() => {
            playback.removeAttribute('aria-busy');
            frame.focus({ preventScroll: true });
            frame.contentWindow?.focus();
          });
        });
      };
      s.endPreview = () => {
        cancelAnimationFrame(paint);
        disconnect?.();
        playback.removeAttribute('aria-busy');
      };
      if (inExtension) {
        disconnect = extensionPreview(frame, html, ready);
        return;
      }
      frame.onload = () => {
        frame.onload = null;
        ready();
      };
      s.previewURL = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      frame.src = s.previewURL;
    };
    if (s.example || s.trusted === s.sha) run();
    else
      dialog(
        '预览会运行文件里的脚本',
        '<p>请仅预览来源可信的 HTML。隔离窗口允许运行内联脚本，外部依赖、浏览器存储、弹窗等功能可能受限。点击右上角可返回编辑。</p>' +
          finishButtons('信任此文件并预览'),
        () => {
          s.trusted = s.sha;
          run();
        },
      );
  } catch (e) {
    notice(e.message, true);
  }
}
function exit() {
  s.endPreview?.();
  s.endPreview = null;
  $('#show').onload = null;
  $('#show').removeAttribute('src');
  if (s.previewURL) URL.revokeObjectURL(s.previewURL);
  s.previewURL = null;
  $('#playback').hidden = true;
  $('#live').focus({ preventScroll: true });
}
async function openSource(raw, name, example = false, state = null) {
  try {
    s.finish?.();
    s.flush();
    const load = () => s.prepare(raw, name, example, state);
    if (s.unsaved) {
      dialog(
        '当前更改还没有保存',
        '<p>浏览器没有存下当前草稿。可以先另存项目，再打开新文件。</p><div class="row end"><button data-do="cancel">取消</button><button data-do="skip" class="secondary">放弃并打开</button><button data-do="save" class="primary">另存项目</button></div>',
        async (k) => {
          closeModal();
          if (k === 'save') {
            saveProject();
            return;
          }
          await load();
        },
      );
      return;
    }
    await load();
    return true;
  } catch (err) {
    notice(err.message, true);
  }
}
async function readFile(file) {
  if (!file) return;
  try {
    if (!/\.(html?|json)$/i.test(file.name)) throw Error('请选择 .html、.htm 或 .fold.json 文件。');
    const bytes = await file.arrayBuffer();
    let raw;
    try {
      raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      throw Error('该文件不是有效的 UTF-8 文本。请先转换编码。');
    }
    if (/\.json$/i.test(file.name)) {
      const saved = decodeProject(JSON.parse(raw.replace(/^\uFEFF/, '')));
      return openSource(saved.source, saved.name, false, saved.state);
    }
    return openSource(raw, file.name);
  } catch (err) {
    notice(err.message, true);
  }
}
function drop(e) {
  e.preventDefault();
  $('#drop').hidden = true;
  const files = e.dataTransfer?.files;
  if (!files?.length) return;
  if (files.length > 1) {
    notice('请一次打开一个 HTML 或项目文件。');
    return;
  }
  const file = files[0];
  const item = e.dataTransfer.items?.[0];
  if (hosted && typeof item?.getAsFileSystemHandle === 'function') {
    item
      .getAsFileSystemHandle()
      .catch(() => null)
      .then((handle) => library.import(file, handle));
  } else readFile(file);
}
function setZoom(v) {
  const vport = $('#viewport');
  const old = s.scale,
    top = vport.scrollTop;
  s.zoom = v ? clamp(v, 0.1, 1.8) : 0;
  s.size();
  if (!s.ids.length) vport.scrollTop = (top / old) * s.scale;
}
const clicks = {
  open: actions.open,
  railOpen: actions.open,
  examples: () => menu(s, actions),
  undo: () => s.restore(-1),
  redo: () => s.restore(1),
  help,
  save,
  review: actions.review,
  play,
  exit,
  pageset: actions.settings,
  prev: () => (s.outline.enabled ? s.outline.go(s.outline.index - 1) : go(s.previous(-1))),
  next: () => (s.outline.enabled ? s.outline.go(s.outline.index + 1) : go(s.previous(1))),
  minus: () => setZoom(s.scale - 0.1),
  plus: () => setZoom(s.scale + 0.1),
  fit: () => setZoom(0),
  toggleRail: () => {
    if (narrow()) $('#desk').classList.add('noSide');
    $('#desk').classList.toggle('noRail');
  },
  toggleSide: () => {
    if (narrow()) $('#desk').classList.add('noRail');
    $('#desk').classList.toggle('noSide');
  },
  closeSide: () => $('#desk').classList.add('noSide'),
  notesBtn: () => {
    s.showNotes = !s.showNotes;
    syncNotes();
    status();
  },
  expand: () => $('#notes').classList.toggle('large'),
  pick: () => {
    ai.stop();
    inspector.tab('format');
  },
  insert: actions.text,
  dup: () => gestures.duplicate(),
  remove: () => gestures.remove(),
  up: parent,
  labEntry: actions.lab,
  comment: () => (s.mark?.active ? actions.cancel() : actions.comment()),
};
for (const [id, fn] of Object.entries(clicks))
  $('#' + id).onclick = () => {
    if (s.view || id === 'open') fn();
  };
$('#file').onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  readFile(file);
};
$('#zoom').oninput = (e) => setZoom(+e.target.value / 100);
$('#speech').oninput = (e) => {
  const v = e.target.value;
  s.change(
    (m) => {
      m.notes[s.current] = v;
    },
    'notes:' + s.current,
    { keepProps: true },
  );
};
let dragTimer;
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  if (!e.dataTransfer?.types.includes('Files')) return;
  $('#drop').hidden = false;
  clearTimeout(dragTimer);
  dragTimer = setTimeout(() => ($('#drop').hidden = true), 250);
});
window.addEventListener('drop', drop);
window.addEventListener('pagehide', () => {
  s.finish?.();
  s.flush();
});
window.addEventListener('beforeunload', (e) => {
  s.finish?.();
  s.flush();
  if (s.unsaved) {
    e.preventDefault();
    e.returnValue = true;
  }
});
new ResizeObserver(() => s.size()).observe($('#viewport'));
matchMedia('(max-width:690px)').addEventListener('change', (e) => {
  $('#desk').classList.toggle('noSide', e.matches);
  $('#desk').classList.toggle('noRail', e.matches);
});
const params = new URLSearchParams(location.search);
const demo = params.get('demo');
installWebApp();
library.allowLaunch();
if (inExtension) {
  receiveFile(library, openSource);
} else if (['article', 'report', 'ride'].includes(demo)) actions[demo]();
else if (hosted || params.has('open')) library.show();
else actions.ride();
