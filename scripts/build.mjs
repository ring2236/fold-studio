import { build, transform } from 'esbuild';
import * as iconModule from 'lucide';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const read = (filename) => fs.readFile(filename, 'utf8');
const pkg = JSON.parse(await read('package.json'));
const template = await read('src/shell.html');
const files = (await fs.readdir('src')).filter((f) => f.endsWith('.js')).sort();
const code = template + (await Promise.all(files.map((f) => read('src/' + f)))).join('\n');
const icons = {};
for (const name of new Set([...code.matchAll(/['"]([A-Z][a-zA-Z0-9]+)['"]/g)].map((m) => m[1]))) {
  const paths = iconModule[name];
  if (!Array.isArray(paths)) continue;
  icons[name] = paths
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('');
}
const bundle = await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  loader: { '.html': 'text', '.css': 'text' },
  define: { FOLD_VERSION: JSON.stringify(pkg.version) },
  plugins: [
    {
      name: 'inline-icons',
      setup(b) {
        b.onResolve({ filter: /^virtual:icons$/ }, () => ({ path: 'icons', namespace: 'iconset' }));
        b.onLoad({ filter: /.*/, namespace: 'iconset' }, () => ({
          contents: 'export default ' + JSON.stringify(icons),
        }));
      },
    },
  ],
});
const js = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const styles = (
  await Promise.all(['base', 'inspector', 'studio'].map((n) => read('src/' + n + '.css')))
).join('\n');
const css = (await transform(styles, { loader: 'css', minify: true, target: 'es2022' })).code;
const licenses = await Promise.all(
  ['parse5', 'entities', 'lucide'].map(
    async (p) => p + '\n' + (await read('node_modules/' + p + '/LICENSE')),
  ),
);
const html =
  template.replace('/*APP_CSS*/', () => css).replace('/*APP_JS*/', () => js) +
  '\n<!--\n' +
  licenses.join('\n').replaceAll('--', '—') +
  '\n-->\n';
await fs.mkdir('docs', { recursive: true });
await fs.writeFile('docs/index.html', html);
await fs.writeFile('docs/.nojekyll', '');
await fs.writeFile('THIRD_PARTY_NOTICES.txt', licenses.join('\n'));
await fs.mkdir('dist', { recursive: true });
await fs.writeFile('dist/Fold-Studio.html', html);
const { createHash } = await import('node:crypto');
const digest = createHash('sha256').update(html).digest('hex');
await fs.writeFile('dist/SHA256SUMS', digest + '  Fold-Studio.html\n');
console.log(
  'Fold Studio ' + pkg.version + ' · ' + Math.ceil(Buffer.byteLength(html) / 1024) + ' KiB · docs/index.html',
);
