import { $, dialog, notice, icon } from './ui.js';

export function showImage(s) {
  const el = s.element;
  if (!el?.matches('img') || !el.getAttribute('src')?.startsWith('data:image/')) {
    notice('静态画布只预览嵌入文件的图片。');
    return;
  }
  const modal = dialog(
    '查看图片',
    '<div class="row photoTools"><button class="soft" data-do="fit">适应窗口</button><button class="soft" data-do="actual">原始大小</button><button class="soft" data-do="plus">' +
      icon('ZoomIn') +
      '放大</button><small class="push"></small></div><div class="photoView"><img alt=""></div>',
    (k) => {
      image.style.width =
        k === 'actual'
          ? el.naturalWidth + 'px'
          : k === 'plus'
            ? Math.min(10000, image.clientWidth * 1.25) + 'px'
            : '100%';
    },
    1260,
  );
  const image = $('img', modal);
  image.src = el.getAttribute('src');
  image.alt = el.alt;
  $('small', modal).textContent = el.naturalWidth + ' × ' + el.naturalHeight;
}
export function replaceImage(s) {
  const id = s.selected,
    serial = s.busy;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/jpeg,image/png,image/webp,image/gif,image/avif';
  input.onchange = async () => {
    try {
      const file = input.files[0];
      if (!file) return;
      if (
        !['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type) ||
        file.size > 8 * 1024 * 1024
      )
        throw Error('请选择 8 MB 以内的 PNG、JPEG、WebP、GIF 或 AVIF 图片。');
      const url = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(Error('读取图片失败。'));
        reader.readAsDataURL(file);
      });
      const probe = new Image();
      probe.src = url;
      await probe.decode();
      if (s.busy !== serial) return;
      s.change(() => {
        s.edit(id).image = url;
      });
      await s.view
        .node(id)
        ?.decode()
        .catch(() => {});
      if (s.busy === serial) {
        s.size();
        s.onReadWidth?.();
        notice('已替换并内嵌图片，保留原元素和按钮。');
      }
    } catch (e) {
      notice(e.message, true);
    }
  };
  input.click();
}
