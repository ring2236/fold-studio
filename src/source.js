// Accept one complete Markdown fence from a chat, preserving raw HTML verbatim otherwise.
export function sourceText(text) {
  const fence = text
    .trim()
    .match(/^(\x60{3,}|~{3,})[ \t]*(?:html?|xml)?[ \t]*\r?\n([\s\S]*?)\r?\n\1[ \t]*$/i);
  const raw = fence ? fence[2] : text;
  if (!/<(?:!doctype\s+html\b|[a-z][a-z\d:_-]*(?=[\s/>]))/i.test(raw) || raw.includes('\0')) return null;
  return raw;
}
