import { esc, label } from './model.js';
import { detect, guessClass, inferSize, rect } from './layout.js';
import { View, loadFrame, inertFrame, setSize } from './view.js';
import {
  $,
  dialog,
  closeModal,
  finishButtons,
  row,
  selectField,
  field,
  unit,
  icon,
  notice,
  pad,
} from './ui.js';

export function menu(s, a) {
  dialog(
    '文件与示例',
    row('open', 'FolderOpen', '打开本地文件', '选择 HTML 或 .fold.json 项目') +
      row('home', 'House', '首页与最近文件', '切换文档或返回起始页') +
      row('project', 'FileDown', '另存可编辑项目', '保留源文件、排版、批注和文档设置') +
      row('save', 'Download', '导出 HTML', '下载可直接打开的网页副本') +
      row('copySource', 'Copy', '复制 HTML 源码', '把编辑后的网页粘贴到其他工具') +
      '<h4>内置示例</h4>' +
      row('report', 'ChartColumn', '潮汐观察站', '长报告 · 目录、折叠区和动态图表') +
      row('ride', 'Presentation', '十分钟骑行圈', '5 页幻灯片 · 参数滑块和页面导航') +
      row('article', 'FileText', '窗边植物笔记', '长网页 · 行内富文本和计数按钮') +
      '<h4>本机存储</h4>' +
      row('clearDraft', 'Trash2', '清除此文件的草稿', '不删除当前画布和已下载的文件'),
    (key) => {
      closeModal();
      return a[key]();
    },
    430,
  );
}
export function help() {
  const keys = [
    ['双击文字 / Enter', '编辑文字或完成编辑'],
    ['Shift + Enter', '文字换行'],
    ['Esc', '取消文字编辑或退出圈选'],
    ['⌘ / Ctrl + F', '查找长文内容，含折叠区'],
    ['Tab / Shift + Tab', '在可编辑的单元格间切换'],
    ['T / C', '新建文本框 / 圈选批注'],
    ['↑ ↓ ← →', '移动对象，按 Shift 步进 10 px'],
    ['Alt + ↑ ↓', '移动左栏中聚焦的页面'],
    ['⌘ / Ctrl + Z', '撤销，按住 Shift 重做'],
    ['⌘ / Ctrl + S', '导出 HTML，按住 Shift 另存项目'],
  ];
  dialog(
    '使用叠页 Fold Studio　v' + FOLD_VERSION,
    '<p>打开或拖入 UTF-8 编码的独立 HTML。选择文字或容器，拖动排版，双击修改文字。左右侧栏可收起。如果分页有误，点击左栏齿轮设置。</p>' +
      '<h4>长文与图表</h4><p>左侧按章节定位，搜索可展开折叠区。双击表格文字、SVG 标签或内嵌图片。图表中的计算结果请在预览里核对。底部可切换阅读宽度，预览会尽量回到当前阅读位置。</p>' +
      '<h4>本地文件与隐私</h4><p>文件只在浏览器内处理。本机草稿按源文件内容保存，换设备请另存项目。打开文件旁的下拉菜单可以清除本机草稿。</p>' +
      '<h4>什么时候会运行脚本？</h4><p>编辑画布暂停脚本。仅预览可信 HTML。隔离预览会执行内联脚本，外部请求、弹窗、存储和部分浏览器 API 可能受限。独立导出文件保留原脚本及资源路径。</p>' +
      '<p>适用于静态结构的文档和同级幻灯片。框架渲染、画布和脚本生成的内容不能直接编辑。重新排序不改写脚本里的硬编码页码。演示前请实际打开导出文件复核。</p>' +
      '<h4>快捷键</h4>' +
      keys
        .map(([key, name]) => '<div class="line"><span>' + name + '</span><kbd>' + key + '</kbd></div>')
        .join('') +
      '<p><a href="https://github.com/ring2236/fold-studio" target="_blank" rel="noopener noreferrer">GitHub · 源码、使用指南与反馈</a></p>',
    null,
    560,
  );
}
async function fresh(s) {
  const frame = inertFrame('检查画布');
  frame.className = 'standby';
  setSize(frame, 1440, 810);
  $('#paper').append(frame);
  try {
    const d = await loadFrame(frame, s.staticHTML);
    return { frame, d };
  } catch (err) {
    frame.remove();
    throw err;
  }
}
export function settings(s) {
  const o = s.model.options,
    mode = o.selector === 'document' ? 'document' : o.selector ? 'custom' : '';
  const body = dialog(
    '文档类型与画布',
    '<div class="group"><h3>如何划分页面</h3>' +
      selectField(
        'mode',
        '文档类型',
        [
          ['', '自动识别'],
          ['document', '长网页'],
          ['custom', '幻灯片 · 指定 CSS 选择器'],
        ],
        mode,
      ) +
      '<div id="customSettings" class="group">' +
      field('selector', '页面选择器', mode === 'custom' ? o.selector : '.slide', 300) +
      '<small>例如 .deck > section。至少两个同级元素，须有完整结束标签。</small></div>' +
      '<h3>静态编辑时显示当前页</h3>' +
      field('activate', '激活类名（选填，不含点）', o.activate || '', 64) +
      selectField(
        'display',
        '当前页布局',
        [
          ['', '使用原布局'],
          ['block', '块布局 · block'],
          ['flex', '弹性布局 · flex'],
          ['grid', '网格布局 · grid'],
        ],
        o.display || '',
      ) +
      '<div class="row"><h3>画布尺寸</h3><button class="link push" data-do="auto">自动尺寸</button></div><div class="pair">' +
      unit('width', '宽度', s.w, 300, 5000, 1, 'px') +
      unit('height', '高度', o.height || s.height, 220, 5000, 1, 'px') +
      '</div></div>' +
      '<p>这里只改变编辑器的视图，长网页自动向下延伸。切换分页方式会恢复原始页序，文字和布局修改会保留。</p>' +
      finishButtons('更新画布'),
    async (key) => {
      const el = (k) => $('[data-set="' + k + '"]', body);
      if (key === 'auto') {
        el('width').value = '';
        el('height').value = '';
        return;
      }
      const type = el('mode').value;
      const selector = type === 'custom' ? el('selector').value.trim() : type;
      if (type === 'custom' && (!selector || selector === 'document')) throw Error('请填写页面选择器。');
      const activate = el('activate').value.trim();
      if (!/^[\w-]*$/.test(activate)) throw Error('类名仅支持字母、数字、下划线和短横线。');
      const opts = { selector, activate, display: el('display').value };
      for (const k of ['width', 'height']) {
        const input = el(k);
        if (input.value !== '' && !input.checkValidity()) throw Error('请使用范围内的整数尺寸。');
        if (input.value !== '' && (o[k] || +input.value !== (k === 'width' ? s.w : s.height)))
          opts[k] = +input.value;
      }
      const { frame, d } = await fresh(s);
      try {
        const ids = detect(s.doc, d, selector),
          displayClass = guessClass(d, ids);
        const [w, h] = inferSize(s.doc, d, ids);
        if (!$('#modal').open) return;
        const reset = s.ids.join(',') !== ids.join(',');
        s.before();
        s.model.options = opts;
        if (reset) {
          s.model.order = [];
          s.current = ids[0] || s.root;
        }
        s.width = w;
        s.height = h;
        s.displayClass = displayClass;
        s.ids = ids;
        s.zoom = 0;
        s.mark = null;
        s.selected = null;
        closeModal();
        s.refreshOptions();
        s.changed({ scroll: true });
        notice(ids.length ? '已识别 ' + ids.length + ' 页' : '已切换为长网页');
      } finally {
        frame.remove();
      }
    },
    490,
  );
  const modeSelect = $('[data-set="mode"]', body);
  const toggle = () => {
    $('#customSettings').hidden = modeSelect.value !== 'custom';
  };
  modeSelect.onchange = toggle;
  toggle();
}

export async function preflight(s, a) {
  s.finish?.();
  const pageList = s.list(),
    issues = [];
  const warn = (page, id, desc) => issues.push({ page, id, desc });
  const progress = dialog('检查页面', '<p id="reviewStatus">正在核对 HTML、页面边界和交互设置…</p>');
  let frame;
  try {
    s.html();
    const probe = await fresh(s);
    frame = probe.frame;
    const d = probe.d;
    setSize(frame, s.w, s.h);
    const view = new View(s.doc, d);
    if (s.doc.relative || s.doc.external)
      warn(null, null, '引用其他文件或外部网址，独立导出不会打包这些资源。');
    if (s.ids.length && s.model.order.length && s.doc.scriptCount)
      warn(null, null, '页面顺序已变，请预览并检查写在脚本里的页码和跳转。');
    if (s.doc.nodes.length < 3 && s.doc.scriptCount)
      warn(null, null, '静态元素很少，页面内容可能主要由脚本生成。');
    const seen = new Set();
    for (const id of pageList) {
      if (!$('#reviewStatus', progress)) return;
      view.apply(s.model, s.ids, id, s.displayClass);
      const root = view.node(id);
      if (!root) continue;
      for (const [key, el] of view.nodes) {
        if (seen.has(key) || s.ids.includes(key) || el === d.body || s.model.edits[key]?.deleted) continue;
        if (!s.doc.records[key]?.runs.length && !s.model.boxes[key] && !el.matches('img,input,button'))
          continue;
        const b = rect(el);
        if (!b?.width || !b?.height || d.defaultView.getComputedStyle(el).visibility === 'hidden') continue;
        seen.add(key);
        const sample = label(el.textContent || el.tagName, 30);
        if (b.left < -3 || b.top < -3 || b.right > s.w + 3 || b.bottom > s.h + 3)
          warn(id, key, '可能超出画布 · ' + sample);
        else if (
          el.scrollWidth > el.clientWidth + 5 &&
          el.clientWidth &&
          d.defaultView.getComputedStyle(el).overflowX === 'hidden'
        )
          warn(id, key, '可能被裁切 · ' + sample);
        if (el.matches('img') && !el.hasAttribute('alt')) warn(id, key, '图片缺少替代文字');
      }
      if (pageList.indexOf(id) % 8 === 7) await new Promise((r) => requestAnimationFrame(r));
    }
    if (!$('#reviewStatus', progress)) return;
    dialog(
      '页面检查',
      '<div id="checkStats"><div>检查页面<b>' +
        pageList.length +
        '</b></div><div>需复核<b>' +
        issues.length +
        '</b></div><div>待办批注<b>' +
        s.model.pins.filter((p) => !p.closed).length +
        '</b></div></div>' +
        '<div id="findings">' +
        (issues.length
          ? issues
              .map(
                ({ page, desc }, i) =>
                  '<button data-do="' +
                  i +
                  '"><span class="pill">' +
                  (page ? '页 ' + pad(pageList.indexOf(page) + 1) : '文档') +
                  '</span><span>' +
                  esc(desc) +
                  '</span>' +
                  (page ? icon('ChevronRight') : '') +
                  '</button>',
              )
              .join('')
          : '<p class="good">' + icon('CircleCheck') + ' 未发现明显的页面越界或裁切。</p>') +
        '</div>' +
        '<p>基于静态画布和当前尺寸的初步检查。动态状态、外部资源和脚本导航请在预览及导出文件中复核。</p>' +
        finishButtons('预览交互'),
      (k) => {
        if (k === 'apply') {
          closeModal();
          a.play();
          return;
        }
        const issue = issues[+k];
        if (!issue?.page) return;
        closeModal();
        a.go(issue.page);
        a.select(issue.id);
        a.tab('format');
      },
      540,
    );
  } catch (err) {
    notice(err.message, true);
    progress.textContent = err.message;
  } finally {
    frame?.remove();
  }
}
