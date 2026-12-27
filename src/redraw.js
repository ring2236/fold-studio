// Only literal, DOM-id based assignments are recognized. Source scripts are never evaluated here.
export function markRedraws(scripts, nodes, records) {
  const names = new Set();
  const assignment =
    /(?:\$\s*\(|(?:document\s*\.\s*)?(?:getElementById|querySelector)\s*\()\s*['"](#?[\w:.-]+)['"]\s*\)\s*\.\s*(?:innerHTML|textContent|innerText)\s*=(?!=)/g;
  for (const code of scripts)
    for (const match of code.matchAll(assignment)) names.add(match[1].replace(/^#/, ''));
  const roots = new Map();
  for (const n of nodes) {
    const own = n.attrs.id && (names.has(n.attrs.id) || n.attrs['data-fold-labels']);
    const owner = own ? n.id : records[n.parent]?.redraw;
    if (!owner) continue;
    n.redraw = owner;
    if (!roots.has(owner)) roots.set(owner, new Map());
    for (const t of n.runs) {
      const key = JSON.stringify([n.tag, t.value]);
      const seen = roots.get(owner);
      if (seen.has(key)) {
        seen.get(key).unique = false;
        t.unique = false;
      } else {
        seen.set(key, t);
        t.unique = true;
      }
    }
  }
}
function previousLabels(r) {
  try {
    const labels = JSON.parse(r.attrs['data-fold-labels'] || '[]');
    return labels.filter(
      (rule) => Array.isArray(rule) && rule.length === 3 && rule.every((v) => typeof v === 'string'),
    );
  } catch {
    return [];
  }
}
// Treat standalone readings as data. Applying a text override to another point with the same number
// would misrepresent the calculation, so numerical overrides require an explicit opt-in.
export function keepLabel(record, edit) {
  if (edit?.sync != null) return edit.sync;
  return !record.runs.some((t) => t.unique && /^[+\-−]?(?:\d[\d., ]*|\.\d+)\s*[%‰]?$/.test(t.value.trim()));
}
export function redrawRules(doc, model) {
  const groups = new Map(),
    original = new Map();
  for (const [id, edit] of Object.entries(model.edits)) {
    const r = doc.records[id];
    if (!r?.redraw || edit.deleted) continue;
    for (const run of r.runs) {
      if (!run.unique) continue;
      const next = edit.text?.[run.key];
      if (next == null || next === run.value) continue;
      if (!groups.has(r.redraw)) {
        const previous = previousLabels(doc.records[r.redraw]);
        original.set(r.redraw, previous);
        groups.set(r.redraw, previous.slice());
      }
      const rules = groups.get(r.redraw);
      const old = original.get(r.redraw).find(([tag, , after]) => tag === r.tag && after === run.value);
      const before = old ? old[1] : run.value;
      if (old) rules.splice(rules.indexOf(old), 1);
      if (keepLabel(r, edit) && before !== next) rules.push([r.tag, before, next]);
    }
  }
  return groups;
}
// Reapply only unambiguous exact matches inside the original container. Avoid HTML sinks.
function installRedraws() {
  for (const root of document.querySelectorAll('[data-fold-labels]')) {
    let rules;
    try {
      rules = JSON.parse(root.getAttribute('data-fold-labels'));
    } catch {
      continue;
    }
    if (
      !Array.isArray(rules) ||
      !rules.every(
        (rule) => Array.isArray(rule) && rule.length === 3 && rule.every((v) => typeof v === 'string'),
      )
    )
      continue;
    const touched = new WeakMap();
    const observer = new MutationObserver(update);
    function update() {
      observer.disconnect();
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const index = new Map();
      let node;
      while ((node = walker.nextNode())) {
        const el = node.parentElement;
        if (!el || el.closest('script,style,textarea,noscript,template')) continue;
        const key = JSON.stringify([el.localName, node.data]);
        index.set(key, index.has(key) ? null : node);
      }
      for (const [tag, before, after] of rules) {
        const text = index.get(JSON.stringify([tag, before]));
        if (!text || touched.get(text) === text.data || after === before) continue;
        text.data = after;
        touched.set(text, after);
      }
      observer.observe(root, { subtree: true, childList: true, characterData: true });
    }
    update();
  }
}
export const redrawScript = ';(' + installRedraws.toString() + ')();';
