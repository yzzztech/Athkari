const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const cached = [...read('sw.js').match(/const ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);

test('كل ملف في كاش الـ SW موجود — ملف مفقود يُفشل التثبيت كله', () => {
  for (const f of cached) if (f !== './') assert.ok(fs.existsSync(path.join(root, f)), f);
});

test('كل ما تطلبه الصفحة مخزّن للعمل بلا إنترنت', () => {
  const local = [...read('index.html').matchAll(/(?:src|href)="((?:js|css|assets)\/[^"]+)"/g)].map(m => m[1]);
  const fonts = [...read('css/fonts.css').matchAll(/url\(\.\.\/([^)]+)\)/g)].map(m => m[1]);
  const icons = JSON.parse(read('manifest.json')).icons.map(i => i.src);
  for (const f of [...local, ...fonts, ...icons]) assert.ok(cached.includes(f), `${f} ليس في كاش sw.js`);
});

test('رقم الإصدار واحد في كل مكان', () => {
  const v = JSON.parse(read('package.json')).version;
  assert.ok(read('sw.js').includes(`'athkari-v${v}'`));
  assert.ok(read('js/app.js').includes(`أذكاري ${v.split('.').slice(0, 2).join('.')}</span>`));
});
