import { keepLabel } from './redraw.js';
import { esc, clamp, label, editableAttrs } from './model.js';
import { titleFor, pxColor } from './layout.js';
import { allowAttribute, canAttach } from './project.js';
import { measure, stateForNode } from './view.js';
import { amount } from './effects.js';
import { narrow } from './session.js';
import { $, $$, icon, pad, button, unit, field, selectField } from './ui.js';

const group = (heading, body, extra = '') =>
  '<div class="group ' + extra + '">' + (heading ? '<h3>' + heading + '</h3>' : '') + body + '</div>';
const action = (key, name, ic, cls = 'soft') =>
  '<button class="' + cls + '" data-do="' + key + '">' + icon(ic) + name + '</button>';
const colorValues = [
  '#142f37',
  '#282c37',
  '#727784',
  '#ffffff',
  '#e85453',
  '#d58c1e',
  '#108366',
  '#2e75cb',
  '#5746d6',
];
const attrTitles = {
  'data-title': '页面标题',
  'data-sec': '讲解时长（秒）',
  'data-src': '来源说明',
  'aria-label': '无障碍名称',
  title: '提示文字',
  alt: '替代文字',
  value: '初始值',
  min: '最小值',
  max: '最大值',
  step: '步长',
};
function palette(key, value) {
  return (
    '<div class="palette">' +
    colorValues
      .map(
        (v) =>
          '<button type="button" title="' +
          v +
          '" data-do="color:' +
          key +
          ':' +
          v +
          '" class="' +
          (v === value ? 'chosen' : '') +
          '" style="background:' +
          v +
          '"></button>',
      )
      .join('') +
    '<label title="自定义颜色"><input data-set="style:' +
    key +
    '" type="color" aria-label="自定义颜色" value="' +
    value +
    '"></label></div>'
  );
}
export function settingsSummary(s) {
  return (
    '<p id="docMeta">' +
    (s.ids.length ? s.list().length + ' 张幻灯片' : '长网页') +
    '　·　' +
    s.w +
    ' × ' +
    s.h +
    ' px<br>' +
    s.doc.nodes.length +
    ' 个元素　·　' +
    s.doc.scriptCount +
    ' 段脚本</p>' +
    (s.doc.scriptCount && !s.doc.nodes.some((r) => r.runs.length)
      ? '<p class="warn">没有检测到静态文字。此网页可能需要执行脚本才能显示内容。</p>'
      : '') +
    (s.doc.relative || s.doc.external
      ? '<p class="warn">检测到外部或相对路径资源。编辑和预览时会阻止加载，导出时保留原路径。</p>'
      : '')
  );
}
function attrsPanel(s, id, page = false) {
  const r = s.doc.records[id];
  if (!r) return '';
  const fields = editableAttrs
    .filter(
      (k) =>
        allowAttribute(r, k) &&
        (Object.hasOwn(r.attrs, k) || ['alt', 'min', 'max', 'step', 'value'].includes(k)),
    )
    .map((k) =>
      field(
        (page ? 'page:' : 'attr:') + k,
        attrTitles[k],
        s.model.edits[id]?.attrs?.[k] ?? r.attrs[k] ?? '',
        4000,
      ),
    );
  return fields.length ? group('元素属性', fields.join('')) : '';
}
function pagePanel(s) {
  const idx = s.list().indexOf(s.current);
  const heading = s.ids.length ? esc(titleFor(s.d, s.current, idx)) : '文档画布';
  return (
    group(
      icon('PanelsTopLeft') + s.pageTitle(),
      '<div class="excerpt">' +
        heading +
        '</div>' +
        settingsSummary(s) +
        action('settings', '文档类型与尺寸', 'Settings2', 'secondary') +
        (s.ids.length
          ? '<div class="pair">' +
            action('prevSlide', '上移', 'ArrowUp') +
            action('nextSlide', '下移', 'ArrowDown') +
            '</div><p>拖动左栏缩略图排序，或在缩略图上按 Alt + ↑ ↓。</p>'
          : ''),
    ) +
    attrsPanel(s, s.current, true) +
    group(
      '文件',
      action('project', '另存可编辑项目', 'FileDown') +
        action('review', '检查页面', 'ListChecks') +
        '<p>项目含原文、排版和批注。导出的 HTML 不含编辑器和 AI 批注。</p>',
    ) +
    group(
      '交互预览',
      '<p>画布显示静态 HTML。原脚本在预览中运行，动态生成的内容不能直接编辑。</p>' +
        action('play', '预览当前版本', 'Play'),
    )
  );
}
function idlePanel(s) {
  return (
    group(
      '开始编辑',
      '<div class="how"><span>' +
        icon('MousePointer2') +
        '</span><div><b>单击选择，拖动排版</b><p>拖右侧调宽度，拖右下角等比缩放。</p></div></div>' +
        '<div class="how"><span>' +
        icon('TextCursorInput') +
        '</span><div><b>双击文字直接修改</b><p>按 Enter 完成，Shift + Enter 换行。</p></div></div>' +
        '<div class="how"><span>' +
        icon('MessageSquarePlus') +
        '</span><div><b>圈选内容交给 AI</b><p>标记想改的地方，导出任务，审阅后再应用改动。</p></div></div>',
    ) +
    group(
      '添加内容',
      action('text', '插入文本框', 'Type') + action('widget', '插入参数实验', 'SlidersHorizontal'),
    ) +
    group(
      '当前文档',
      settingsSummary(s) +
        action('settings', '文档类型与尺寸', 'Settings2', 'secondary') +
        '<p>静态编辑时脚本暂停。点击顶部「预览」测试交互。</p>',
    ) +
    (s.example ? group('', action('open', '打开自己的 HTML', 'FolderOpen', 'primary')) : '')
  );
}
function formatPanel(s) {
  if (!s.element) return idlePanel(s);
  const el = s.element,
    { r, box, runs, style } = stateForNode(s.doc, s.model, s.selected, s.element);
  const { css, size, line, spacing, width } = measure(el);
  const name = box
    ? box.type === 'text'
      ? '文本框'
      : '参数实验'
    : r.tag.toUpperCase() + (r.attrs.id ? ' #' + label(r.attrs.id, 20) : '');
  const textFields = runs
    .map((t, i) =>
      field(
        'text:' + t.key,
        runs.length === 1 ? '文字' : '文字片段 ' + (i + 1),
        t.value,
        Math.max(50000, t.value.length + 500),
        Math.min(6, Math.max(2, Math.ceil(t.value.length / 17))),
      ),
    )
    .join('');
  const controls = group(
    icon('Scan') +
      '<span class="selLabel">' +
      esc(name) +
      '</span>' +
      button('up', 'Layers', '选上一级', false, 'push') +
      button('reset', 'RotateCcw', '还原这个元素'),
    textFields || '<p>拖动调整整体位置，或直接选中需要编辑的文字。</p>',
  );
  let context = '';
  if (r?.tag === 'img') {
    context = group(
      icon('Image') + '内嵌图片',
      '<p>' +
        (el.naturalWidth ? el.naturalWidth + ' × ' + el.naturalHeight + ' px' : '原图未在画布中加载') +
        '</p>' +
        action('photo', '查看大图', 'ZoomIn', 'secondary') +
        (el.closest('picture') || r.attrs.srcset !== undefined
          ? '<p>响应式图片可能引用多个文件，保留其资源配置。</p>'
          : action('replaceImage', '替换图片', 'ImagePlus')),
    );
  } else if (el.closest('td,th') && !r?.vector) {
    const cell = el.closest('td,th');
    context = group(
      icon('Table2') +
        '表格 · 第 ' +
        (cell.parentElement.rowIndex + 1) +
        ' 行，第 ' +
        (cell.cellIndex + 1) +
        ' 列',
      '<p>双击编辑。按 Tab 跳到下一个可编辑的单元格，Shift + Tab 返回上一格。</p>',
    );
  } else if (r?.tag === 'svg') {
    context = group(
      icon('ChartNoAxesColumn') + '矢量图',
      '<p>双击图表里的文字可直接改标签。点击预览查看图表切换。</p>' + action('play', '预览这一带', 'Play'),
    );
  }
  if (r?.redraw && runs.length) {
    const distinct = r.runs.some((t) => t.unique);
    context += group(
      '脚本会重绘这块内容',
      distinct
        ? '<label class="syncText"><input type="checkbox" data-set="sync" ' +
            (keepLabel(r, s.model.edits[s.selected]) ? 'checked' : '') +
            '>重绘后保留文字</label><p>仅替换原容器里唯一、完全匹配的原文。纯数值默认跟随脚本计算。改文字不会改变数据或图形，请预览核对。</p>'
        : '<p class="warn">原文在重绘区域重复出现，运行脚本后可能恢复。请在预览中核对。</p>',
    );
  }
  const font = selectField(
    'style:font',
    '字体',
    [
      ['', '保留原字体'],
      [0, '系统黑体'],
      [1, '宋体 / Georgia'],
      [2, 'Arial'],
      [3, '楷体'],
      [4, '等宽字体'],
    ],
    style.font ?? '',
  );
  const chars = group(
    '文字样式',
    font +
      '<div class="pair">' +
      unit('style:size', '字号', size, 6, 500, 1, 'px') +
      '<div class="toggle">' +
      button('bold', 'Bold', '粗体', parseInt(css.fontWeight) >= 600) +
      button('italic', 'Italic', '斜体', css.fontStyle === 'italic') +
      button('underline', 'Underline', '下划线', css.textDecorationLine.includes('underline')) +
      '</div></div>' +
      '<div class="toggle">' +
      [
        ['left', 'AlignLeft', '左对齐'],
        ['center', 'AlignCenter', '居中'],
        ['right', 'AlignRight', '右对齐'],
        ['justify', 'AlignJustify', '两端对齐'],
      ]
        .map(([key, ic, title]) =>
          button(
            'align:' + key,
            ic,
            title,
            css.textAlign === key || (key === 'left' && css.textAlign === 'start'),
          ),
        )
        .join('') +
      '</div>' +
      '<div class="pair">' +
      unit('style:line', '行距', line, 0.65, 5, 0.05) +
      unit('style:spacing', '字距', spacing, -30, 100, 0.5) +
      '</div>' +
      palette('color', pxColor(r?.vector ? css.fill : css.color)),
  );
  const grid = css.display.includes('grid'),
    cols = css.gridTemplateColumns.split(/\s+/).map(parseFloat);
  const layout = group(
    '位置与排版' + button('resetLayout', 'RotateCcw', '还原位置和尺寸', false, 'push'),
    '<div class="pair">' +
      unit('style:x', 'X', style.x ?? 0, -20000, 20000) +
      unit('style:y', 'Y', style.y ?? 0, -20000, 20000) +
      '</div>' +
      '<div class="pair">' +
      unit('style:width', '宽度', width, 12, 20000) +
      unit('scale', '缩放', (style.scale ?? 1) * 100, 5, 800, 1, '%') +
      '</div>' +
      (grid || css.display.includes('flex')
        ? unit('style:gap', '间隔', parseFloat(css.columnGap) || 0, 0, 1000, 1, 'px')
        : '') +
      (grid && cols.length === 2 && cols[0] + cols[1] > 0
        ? unit('style:ratio', '左栏占比', (cols[0] * 100) / (cols[0] + cols[1]), 5, 95, 1, '%')
        : '') +
      '<small>背景色</small>' +
      palette('bg', pxColor(css.backgroundColor)),
  );
  return (
    controls +
    context +
    (runs.length || (el.textContent.trim() && !box) ? chars : '') +
    layout +
    attrsPanel(s, s.selected) +
    group(
      '',
      action('lab', '设置点击交互', 'Waypoints') + action('target', '对选中内容批注', 'MessageSquarePlus'),
    )
  );
}
function labPanel(s) {
  let content = '';
  if (s.element) {
    const id = s.selected,
      { box, r, effect, runs, widget } = stateForNode(s.doc, s.model, id);
    if (widget) {
      const w = widget;
      content = group(
        icon('SlidersHorizontal') + '参数实验',
        field('widget:title', '问题或标题', w.title, 120) +
          selectField(
            'widget:mode',
            '公式',
            [
              ['linear', '线性　N × 系数'],
              ['square', '平方　N² × 系数'],
              ['percent', '比例　N / 100 × 系数'],
            ],
            w.mode,
          ) +
          '<div class="pair">' +
          unit('widget:initial', '初值', w.initial, 0, w.max) +
          unit('widget:max', '上限', w.max, 1, 10000) +
          '</div>' +
          unit('widget:factor', '系数', w.factor, -1000000, 1000000, 0.1) +
          '<div class="valueBox"><span>结果</span><strong>' +
          amount(w.initial, w.factor, w.mode) +
          '</strong></div>' +
          action('play', '预览并拖动滑块', 'Play', 'secondary'),
      );
    } else if (box || canAttach(r)) {
      const type = effect?.type || '';
      const options = [
        ['', '不添加交互'],
        ['reveal', '点击揭晓答案'],
        ['hint', '点击弹出解释'],
      ];
      if (box || (!r.children.length && runs.length === 1)) options.push(['cycle', '点击轮换文本']);
      content = group(
        icon('MousePointerClick') + '点击交互',
        '<div class="excerpt">' +
          esc(label(s.element.textContent, 76) || '选中区域') +
          '</div>' +
          selectField('effect', '点击交互', options, type) +
          (type
            ? field(
                'fxValue',
                type === 'cycle' ? '候选内容，每行一条' : type === 'hint' ? '解释文字' : '揭晓前的提示',
                effect.value,
                1600,
                4,
              ) +
              '<p>在预览或导出的 HTML 中点击试用。' +
              (type === 'cycle' ? '轮换一周后回到原文。' : '') +
              '</p>' +
              action('play', '预览交互', 'Play', 'secondary')
            : '<p>选择一种交互，在画布中保留原文。</p>'),
      );
    } else
      content = group(
        '保留原有控件',
        '<p>链接、按钮和表单控件由原页面管理。可以选中普通文字或文本框添加交互。</p>' + attrsPanel(s, id),
      );
  } else
    content = group(
      icon('Waypoints') + '让内容可以操作',
      '<p>选择一段文字，添加点击揭晓、弹出解释或多种表述轮换。也可以插入能拖动滑块的参数实验。</p>',
    );
  const items = [];
  for (const [id, el] of s.view.nodes) {
    if (
      !el?.isConnected ||
      s.model.edits[id]?.deleted ||
      !el.matches('[data-fold-fx],[data-fold-widget],input[type=range],button,details')
    )
      continue;
    if (el.closest('[data-fold-widget]') && !el.hasAttribute('data-fold-widget')) continue;
    const page = s.pageFor(id),
      index = s.list().indexOf(page);
    const title = label(el.getAttribute('aria-label') || el.textContent || el.id || el.tagName, 16);
    items.push(
      '<button data-do="jump:' +
        id +
        '" class="entry"><span class="pagen">' +
        (index < 0 ? '共用' : pad(index + 1)) +
        '</span><span>' +
        esc(title || '控件') +
        '</span>' +
        icon('ChevronRight') +
        '</button>',
    );
  }
  return (
    content +
    group(
      '参数实验',
      action('widget', '添加滑块与计算结果', 'SlidersHorizontal', 'primary') +
        '<p>不需要服务器。参数和计算逻辑跟随 HTML 一起导出。</p>',
    ) +
    group('交互对象　' + items.length, items.join('') || '<p>暂未识别到静态控件。</p>', 'labIndex') +
    group(
      '脚本',
      '<p>源文件包含 ' + s.doc.scriptCount + ' 段脚本。预览时在隔离窗口运行内联脚本，导出时保留原代码。</p>',
    )
  );
}

export class Inspector {
  constructor(s, actions, ai) {
    this.s = s;
    this.actions = actions;
    this.ai = ai;
    this.root = $('#props');
    for (const b of $$('[data-tab]')) b.onclick = () => this.tab(b.dataset.tab);
    this.root.addEventListener('input', (e) => this.input(e.target, false));
    this.root.addEventListener('change', (e) => this.input(e.target, true));
    this.root.addEventListener('click', (e) => {
      const key = e.target.closest('button[data-do]')?.dataset.do;
      if (key) this.click(key);
    });
  }
  tab(key) {
    const s = this.s;
    if (!s.view) return;
    s.finish?.();
    s.tab = key;
    if (key !== 'ai') this.ai.stop();
    $('#desk').classList.remove('noSide');
    if (narrow()) $('#desk').classList.add('noRail');
    this.render(true);
  }
  render(reset = false) {
    const s = this.s,
      t = s.tab;
    for (const b of $$('[data-tab]')) {
      b.classList.toggle('active', b.dataset.tab === t);
      b.setAttribute('aria-pressed', b.dataset.tab === t);
    }
    $('#desk').classList.toggle('workPanel', t === 'ai' || t === 'lab');
    const pos = this.root.scrollTop;
    this.root.innerHTML =
      t === 'ai' ? this.ai.panel() : t === 'lab' ? labPanel(s) : t === 'page' ? pagePanel(s) : formatPanel(s);
    this.root.scrollTop = reset ? 0 : pos;
    if (t === 'page') {
      $('[data-do="prevSlide"]', this.root)?.toggleAttribute('disabled', !s.previous(-1));
      $('[data-do="nextSlide"]', this.root)?.toggleAttribute('disabled', !s.previous(1));
    }
  }
  input(el, commit) {
    if (!el.dataset.set) return;
    const s = this.s,
      id = s.selected;
    const [op, k] = el.dataset.set.split(':');
    if (op === 'ai') {
      this.ai.input(k, el.value);
      return;
    }
    const live = el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && el.type !== 'number');
    if (!live && !commit) return;
    if (live && commit && el.type !== 'color') return;
    if (!id && op !== 'page') return;
    let v = el.value;
    if (el.type === 'number') {
      if (v === '' || !Number.isFinite(+v)) {
        this.render();
        return;
      }
      v = clamp(+v, +el.min, +el.max);
      if (op === 'widget' && k !== 'factor') v = Math.round(v);
    }
    const group = (op === 'page' ? s.current : id) + ':' + el.dataset.set;
    if (
      (op === 'page' || op === 'attr') &&
      ['min', 'max', 'step', 'value'].includes(k) &&
      !Number.isFinite(Number(v))
    )
      return;
    const updates = () => {
      if (op === 'sync') s.edit(id).sync = el.checked;
      else if (op === 'text') s.setText(id, k, v);
      else if (op === 'style') {
        if (k === 'font' && !v) {
          if (s.edit(id).style) delete s.edit(id).style.font;
        } else s.style(id, { [k]: k === 'font' ? Number(v) : v });
      } else if (op === 'scale') s.style(id, { scale: v / 100 });
      else if (op === 'attr' || op === 'page') {
        (s.edit(op === 'page' ? s.current : id).attrs ??= {})[k] = v;
      } else if (op === 'effect') {
        const defaults = { hint: '补充说明', reveal: '点击查看答案', cycle: '另一种表述' };
        s.edit(id).effect = v ? { type: v, value: defaults[v] } : null;
      } else if (op === 'fxValue') {
        const fx = stateForNode(s.doc, s.model, id).effect;
        s.edit(id).effect = { type: fx.type, value: v };
      } else if (op === 'widget') {
        const w = (s.edit(id).widget ??= structuredClone(stateForNode(s.doc, s.model, id).widget));
        w[k] = v;
        w.initial = Math.min(w.initial, w.max);
      }
    };
    s.change(updates, group, { keepProps: live && !commit });
  }
  click(cmd) {
    const s = this.s,
      id = s.selected,
      [k, v, arg] = cmd.split(':');
    if (this.actions[k]) return this.actions[k](v, arg);
    if (s.tab === 'ai') return this.ai.click(k, v);
    if (!id) return;
    const { css } = measure(s.element);
    const styles = {
      bold: { weight: parseInt(css.fontWeight) >= 600 ? 400 : 700 },
      italic: { italic: css.fontStyle !== 'italic' },
      underline: { underline: !css.textDecorationLine.includes('underline') },
      color: { [v]: arg },
      align: { align: v },
    };
    if (styles[k]) return s.change(() => s.style(id, styles[k]));
    if (k === 'reset' || k === 'resetLayout') {
      s.change((m) => {
        const box = m.boxes[id];
        if (k === 'reset' && !box) {
          delete m.edits[id];
          return;
        }
        const style = s.edit(id).style || {};
        for (const prop of ['x', 'y', 'width', 'scale', 'inline', 'gap', 'ratio']) delete style[prop];
        if (box) Object.assign(style, { x: 60, y: 70, width: box.type === 'text' ? 360 : 380 });
      });
    }
  }
}
