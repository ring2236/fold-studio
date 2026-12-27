import { chromium } from 'playwright';
import { Layers2 } from 'lucide';
import { mkdir } from 'node:fs/promises';
const paths = Layers2.map(
  ([name, props]) =>
    '<' +
    name +
    ' ' +
    Object.entries(props)
      .map(([k, v]) => k + '="' + v + '"')
      .join(' ') +
    '/>',
).join('');
const b = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined, headless: true });
try {
  const p = await b.newPage();
  await mkdir('assets/icons', { recursive: true });
  for (const size of [16, 32, 48, 128, 192, 512]) {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(
      '<style>html,body{margin:0}main{width:100vw;height:100vh;border-radius:22%;display:grid;place-items:center;background:linear-gradient(140deg,#8477fd,#4737c9)}svg{width:72%;height:72%}</style><main><svg viewBox="0 0 24 24" stroke-width="' +
        (size <= 32 ? 2.35 : 1.85) +
        '" fill="none" stroke="white" stroke-linejoin="round" stroke-linecap="round">' +
        paths +
        '</svg></main>',
    );
    await p.screenshot({ path: 'assets/icons/fold-' + size + '.png', omitBackground: true });
  }
} finally {
  await b.close();
}
