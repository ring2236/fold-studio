import { zipSync } from 'fflate';
import { build, transform } from 'esbuild';
import * as iconModule from 'lucide';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const read = (filename) => fs.readFile(filename, 'utf8');
const pkg = JSON.parse(await read('package.json'));
const home = await read('src/home.html');
const template = (await read('src/shell.html')).replace('<!--HOME-->', () => home);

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
  await Promise.all(['base', 'inspector', 'studio', 'home'].map((n) => read('src/' + n + '.css')))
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

console.log(
  'Fold Studio ' + pkg.version + ' · ' + Math.ceil(Buffer.byteLength(html) / 1024) + ' KiB · docs/index.html',
);
const webManifest = await read('src/manifest.webmanifest');
const worker = await read('src/sw.js');
const webAssets = ['fold-192.png', 'fold-512.png'];
const webDigest = createHash('sha256').update(html).update(webManifest).update(worker);
for (const icon of webAssets) {
  const bytes = await fs.readFile('assets/icons/' + icon);
  webDigest.update(bytes);
  await fs.writeFile('docs/' + icon, bytes);
}
await fs.writeFile('docs/manifest.webmanifest', webManifest);
await fs.writeFile('docs/sw.js', worker.replace('__FOLD_DIGEST__', webDigest.digest('hex').slice(0, 18)));

// Build the extension from the same editor, keeping executable code outside the privileged HTML.
const manifest = JSON.parse(await read('extension/manifest.json'));
manifest.version = pkg.version;
const page = template
  .replace('/*APP_CSS*/', () => css)
  .replace(/<script>\s*\/\*APP_JS\*\/\s*<\/script>/, '<script src="editor.js"></script>');
if (!page.includes('<script src="editor.js">') || page.includes('/*APP_JS*/'))
  throw Error('Extension entry point missing');
const unpacked = {
  'manifest.json': Buffer.from(JSON.stringify(manifest, null, 2) + '\n'),
  'editor.html': Buffer.from(page),
  'editor.js': bundle.outputFiles[0].contents,
  'preview.html': await fs.readFile('extension/preview.html'),
  'worker.js': await fs.readFile('extension/worker.js'),
  'THIRD_PARTY_NOTICES.txt': Buffer.from(licenses.join('\n')),
};
for (const size of Object.keys(manifest.icons)) {
  const file = manifest.icons[size];
  unpacked[file] = await fs.readFile('assets/icons/' + file);
}
await fs.mkdir('dist/extension', { recursive: true });
for (const [name, bytes] of Object.entries(unpacked)) await fs.writeFile('dist/extension/' + name, bytes);
const zip = zipSync(unpacked, { level: 9, mtime: new Date(2020, 0, 1) });
const zipName = 'Fold-Studio-Extension.zip';
await fs.writeFile('dist/' + zipName, zip);
const zipDigest = createHash('sha256').update(zip).digest('hex');
await fs.writeFile('dist/SHA256SUMS', digest + '  Fold-Studio.html\n' + zipDigest + '  ' + zipName + '\n');
console.log('MV3 · ' + Math.ceil(zip.length / 1024) + ' KiB · dist/' + zipName);
