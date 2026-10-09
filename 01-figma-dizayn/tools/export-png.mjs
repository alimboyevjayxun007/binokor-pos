/**
 * BINOKOR — maketlarni PNG ga eksport qilish vositasi.
 *
 * `frames/*.html` fayllarini 1440px kenglikda render qilib, `export/` ichiga
 * PNG sifatida saqlaydi. Natijalar Figma'ga qo'lda tashlash yoki hisobotga
 * qo'yish uchun ishlatiladi.
 *
 * Ishlatish:
 *   node tools/export-png.mjs             # barcha freymlar
 *   node tools/export-png.mjs 03 08       # faqat raqami mos kelganlari
 */
import { createServer } from 'node:http';
import { readFile, readdir, mkdir, stat } from 'node:fs/promises';
import { extname, join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FRAMES_DIR = join(ROOT, 'frames');
const EXPORT_DIR = join(ROOT, 'export');
const CHROME = '/usr/bin/google-chrome';
const WIDTH = 1440;
// Bir vaqtda bir nechta eksport ishlasa portlar to'qnashmasligi uchun.
const PORT = Number(process.env.PORT ?? 8911);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

/** Freymlarni to'g'ri nisbiy yo'llar bilan berish uchun kichik statik server. */
function startServer() {
  const server = createServer(async (req, res) => {
    try {
      const path = join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (!path.startsWith(ROOT)) {
        res.writeHead(403).end('Taqiqlangan');
        return;
      }
      const body = await readFile(path);
      res.writeHead(200, { 'Content-Type': MIME[extname(path)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end('Topilmadi');
    }
  });
  return new Promise((resolve) => server.listen(PORT, '127.0.0.1', () => resolve(server)));
}

const filters = process.argv.slice(2);
const matches = (name) => filters.length === 0 || filters.some((f) => name.includes(f));

const server = await startServer();
await mkdir(EXPORT_DIR, { recursive: true });

const files = (await readdir(FRAMES_DIR))
  .filter((f) => f.endsWith('.html') && !f.startsWith('_'))
  .filter(matches)
  .sort();

if (files.length === 0) {
  console.error('Mos keladigan freym topilmadi.');
  server.close();
  process.exit(1);
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'shell',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=2', '--font-render-hinting=none'],
});

const results = [];
for (const file of files) {
  const page = await browser.newPage();
  await page.setViewport({ width: WIDTH, height: 1024, deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${PORT}/frames/${file}`, { waitUntil: 'networkidle0', timeout: 30_000 });
  // Google Fonts yuklanib bo'lishini kutamiz, aks holda matn fallback shriftda chiqadi.
  await page.evaluate(() => document.fonts.ready);

  const out = join(EXPORT_DIR, basename(file, '.html') + '.png');
  await page.screenshot({ path: out, fullPage: true });
  const { height } = await page.evaluate(() => ({ height: document.documentElement.scrollHeight }));
  const { size } = await stat(out);
  results.push({ file, height, kb: Math.round(size / 1024) });
  await page.close();
}

await browser.close();
server.close();

console.log(`\n  ${results.length} ta freym eksport qilindi → export/\n`);
console.log('  ' + 'FREYM'.padEnd(34) + 'BALANDLIK'.padEnd(12) + 'HAJM');
console.log('  ' + '─'.repeat(56));
for (const r of results) {
  console.log('  ' + r.file.padEnd(34) + `${r.height}px`.padEnd(12) + `${r.kb} KB`);
}
console.log('');
