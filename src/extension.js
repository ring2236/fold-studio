// These two entry points run only in the packaged extension, never on the hosted site.
export async function receiveFile(library, openSource) {
  const token = location.hash.slice(1);
  history.replaceState(null, '', location.pathname);
  if (!token) return library.show();
  if (token === 'choose')
    return library.show(
      '请先打开本地 .html 或 .htm，再点扩展图标。若文件权限未开启，也可以直接在下方选取文件。',
    );
  if (token !== 'unavailable') {
    try {
      const file = await chrome.runtime.sendMessage({ type: 'fold:take', token });
      if (typeof file?.raw === 'string' && typeof file.name === 'string') {
        library.show();
        await openSource(file.raw, file.name);
        return;
      }
    } catch {}
  }
  library.show('无法自动读取该文件。请在下方重新选择 UTF-8 编码的本地 HTML。');
}

export function extensionPreview(frame, html, rendered) {
  const token = crypto.randomUUID();
  let channel;
  const dispose = () => {
    window.removeEventListener('message', ready);
    channel?.close();
  };
  function ready(event) {
    if (
      event.source !== frame.contentWindow ||
      event.origin !== 'null' ||
      event.data?.type !== 'fold:preview' ||
      event.data.token !== token ||
      !event.ports[0]
    )
      return;
    dispose();
    channel = event.ports[0];
    channel.onmessage = () => {
      channel.close();
      rendered();
    };
    channel.postMessage(html);
  }
  window.addEventListener('message', ready);
  frame.src = chrome.runtime.getURL('preview.html') + '?launch=' + token;
  return dispose;
}
