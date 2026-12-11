'use strict';
// Renders every animal card on one sheet (a visual check, not shipped to phones).
// node tools/animal-sheet.js --lib public/animals.js --css public/style.css --out sheet.png [--big id,id] [--onlybig] [--cols 6] [--locked]
const puppeteer = require('puppeteer-core'); const fs = require('fs'); const path = require('path'); const http = require('http');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
(async () => {
  const lib = require(path.resolve(arg('lib', 'public/animals.js')));
  const css = fs.readFileSync(path.resolve(arg('css', 'public/style.css')), 'utf8');
  const cols = +arg('cols', 6); const big = String(arg('big', '')).split(',').filter(Boolean);
  const order = { common: 0, rare: 1, epic: 2, legendary: 3 };
  const list = lib.ANIMALS.slice().sort((a, b) => order[a.r] - order[b.r]);
  const RN = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };
  const card = (a, o) => {
    o = o || {};
    const inner = lib.cardInner ? lib.cardInner(a.id, { show: !o.locked, big: o.big }) :
      '<div class="acard-in"><span class="rar">' + RN[a.r] + '</span><div class="art">' + lib.draw(a.id, { silhouette: !!o.locked }) + '</div><b class="an">' + (o.locked ? '???' : a.name) + '</b>' + (o.big ? '<span class="aline">' + a.line + '</span>' : '') + '</div>';
    return '<div class="acard r-' + a.r + (o.locked ? ' locked' : '') + (o.big ? ' big' : '') + '">' + inner + '</div>';
  };
  const html = '<!doctype html><meta name=viewport content="width=device-width"><style>' + css + '\nbody{padding:14px;background:#1b1216}.asheet{display:grid;grid-template-columns:repeat(' + cols + ',1fr);gap:10px;width:' + (cols * 150) + 'px}.bigs{display:flex;gap:18px;padding:10px 0;flex-wrap:wrap}.acard *{animation:none!important}</style><body>' +
    (big.length ? '<div class="bigs">' + big.map((id) => card(lib.BY_ID[id], { big: true })).join('') + '</div>' : '') +
    (arg('onlybig', false) ? '' : '<div class="asheet">' + list.map((a) => card(a, { locked: arg('locked', false) && a.r === 'legendary' })).join('') + '</div>');
  // the card art is image files (/animals/<id>.png), so serve public/ and the sheet from a tiny local server
  const pub = path.dirname(path.resolve(arg('lib', 'public/animals.js')));
  const srv = http.createServer((q, r) => {
    if (q.url.startsWith('/__sheet')) { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return r.end(html); }
    const f = path.join(pub, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(pub) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': f.endsWith('.png') ? 'image/png' : 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  }); await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const p = await b.newPage(); await p.setViewport({ width: cols * 150 + 40, height: 800, deviceScaleFactor: +arg('scale', 1.5) });
  await p.goto('http://127.0.0.1:' + srv.address().port + '/__sheet', { waitUntil: 'networkidle0' }); await new Promise((r) => setTimeout(r, 300));
  await p.screenshot({ path: path.resolve(arg('out', 'sheet.png')), fullPage: true }); await b.close(); srv.close();
})();
