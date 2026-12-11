'use strict';
// Draws the built-in sticker pack as small SVG files in public/stickers (run: node tools/make-stickers.js).
const fs = require('fs'); const path = require('path');
const OUT = path.join(__dirname, '..', 'public', 'stickers');
const INK = '#4a2b36';
const PEACH = '#ffb8a8', LAV = '#cdb8ff', MINT = '#a8e8c8';
const HEART = (x, y, s, fill = '#ff5f7e', cls = '') => `<path class="${cls}" transform="translate(${x} ${y}) scale(${s})" d="M0 6 C-10 -6 -22 4 -12 14 L0 26 L12 14 C22 4 10 -6 0 6Z" fill="${fill}" stroke="${INK}" stroke-width="${3 / s}" stroke-linejoin="round"/>`;
function blob(cx, cy, r, fill, o = {}) {
  const eyeY = cy - r * 0.12, ex = r * 0.34;
  const eyes = o.eyes || 'dot';
  let e = '';
  for (const sx of [-1, 1]) {
    const x = cx + sx * ex;
    if (eyes === 'dot') e += `<ellipse cx="${x}" cy="${eyeY}" rx="${r * 0.08}" ry="${r * 0.11}" fill="${INK}"/><circle cx="${x + r * 0.03}" cy="${eyeY - r * 0.04}" r="${r * 0.03}" fill="#fff"/>`;
    else if (eyes === 'happy') e += `<path d="M${x - r * 0.1} ${eyeY + r * 0.03} Q${x} ${eyeY - r * 0.12} ${x + r * 0.1} ${eyeY + r * 0.03}" fill="none" stroke="${INK}" stroke-width="${r * 0.06}" stroke-linecap="round"/>`;
    else if (eyes === 'closed') e += `<path d="M${x - r * 0.1} ${eyeY} Q${x} ${eyeY + r * 0.1} ${x + r * 0.1} ${eyeY}" fill="none" stroke="${INK}" stroke-width="${r * 0.06}" stroke-linecap="round"/>`;
    else if (eyes === 'heart') e += HEART(x, eyeY - r * 0.12, r * 0.0085, '#ff3d6a');
    else if (eyes === 'sad') e += `<ellipse cx="${x}" cy="${eyeY}" rx="${r * 0.08}" ry="${r * 0.11}" fill="${INK}"/><path d="M${x - sx * r * 0.14} ${eyeY - r * 0.2} L${x + sx * r * 0.08} ${eyeY - r * 0.16}" stroke="${INK}" stroke-width="${r * 0.05}" stroke-linecap="round"/>`;
    else if (eyes === 'grump') e += `<path d="M${x - r * 0.1} ${eyeY} L${x + r * 0.1} ${eyeY}" stroke="${INK}" stroke-width="${r * 0.07}" stroke-linecap="round"/><path d="M${x - sx * r * 0.14} ${eyeY - r * 0.2} L${x + sx * r * 0.1} ${eyeY - r * 0.1}" stroke="${INK}" stroke-width="${r * 0.05}" stroke-linecap="round"/>`;
    else if (eyes === 'wink' && sx === 1) e += `<path d="M${x - r * 0.1} ${eyeY} Q${x} ${eyeY - r * 0.1} ${x + r * 0.1} ${eyeY}" fill="none" stroke="${INK}" stroke-width="${r * 0.06}" stroke-linecap="round"/>`;
    else if (eyes === 'wink') e += `<ellipse cx="${x}" cy="${eyeY}" rx="${r * 0.08}" ry="${r * 0.11}" fill="${INK}"/>`;
  }
  const my = cy + r * 0.2; const m = o.mouth || 'smile';
  let mouth = '';
  if (m === 'smile') mouth = `<path d="M${cx - r * 0.12} ${my} Q${cx} ${my + r * 0.14} ${cx + r * 0.12} ${my}" fill="none" stroke="${INK}" stroke-width="${r * 0.06}" stroke-linecap="round"/>`;
  else if (m === 'open') mouth = `<path d="M${cx - r * 0.16} ${my - r * 0.02} Q${cx} ${my + r * 0.3} ${cx + r * 0.16} ${my - r * 0.02}Z" fill="#c2364f" stroke="${INK}" stroke-width="${r * 0.05}" stroke-linejoin="round"/>`;
  else if (m === 'kiss') mouth = `<path d="M${cx - r * 0.02} ${my - r * 0.06} q${r * 0.12} ${r * 0.05} 0 ${r * 0.09} q${r * 0.12} ${r * 0.05} 0 ${r * 0.09}" fill="none" stroke="${INK}" stroke-width="${r * 0.055}" stroke-linecap="round"/>`;
  else if (m === 'frown') mouth = `<path d="M${cx - r * 0.12} ${my + r * 0.08} Q${cx} ${my - r * 0.06} ${cx + r * 0.12} ${my + r * 0.08}" fill="none" stroke="${INK}" stroke-width="${r * 0.06}" stroke-linecap="round"/>`;
  else if (m === 'o') mouth = `<ellipse cx="${cx}" cy="${my + r * 0.04}" rx="${r * 0.07}" ry="${r * 0.09}" fill="#c2364f" stroke="${INK}" stroke-width="${r * 0.05}"/>`;
  else if (m === 'flat') mouth = `<path d="M${cx - r * 0.1} ${my + r * 0.04} L${cx + r * 0.1} ${my + r * 0.04}" stroke="${INK}" stroke-width="${r * 0.06}" stroke-linecap="round"/>`;
  const blush = `<ellipse cx="${cx - r * 0.55}" cy="${cy + r * 0.12}" rx="${r * 0.13}" ry="${r * 0.08}" fill="#ff7c98" opacity=".55"/><ellipse cx="${cx + r * 0.55}" cy="${cy + r * 0.12}" rx="${r * 0.13}" ry="${r * 0.08}" fill="#ff7c98" opacity=".55"/>`;
  const body = `<path d="M${cx - r} ${cy + r * 0.15} C${cx - r} ${cy - r * 1.05} ${cx + r} ${cy - r * 1.05} ${cx + r} ${cy + r * 0.15} C${cx + r} ${cy + r * 0.85} ${cx - r} ${cy + r * 0.85} ${cx - r} ${cy + r * 0.15}Z" fill="${fill}" stroke="${INK}" stroke-width="${r * 0.08}"/>`;
  const tear = o.tear ? `<path class="tear" d="M${cx + ex} ${eyeY + r * 0.12} q${-r * 0.08} ${r * 0.16} 0 ${r * 0.22} q${r * 0.08} ${-r * 0.06} 0 ${-r * 0.22}Z" fill="#7cc8ff" stroke="${INK}" stroke-width="${r * 0.03}"/>` : '';
  return `<g class="${o.cls || ''}">${body}${blush}${e}${mouth}${tear}</g>`;
}
const label = (t, y = 182, size = 30, fill = '#fff') => `<text x="100" y="${y}" text-anchor="middle" font-family="'Arial Rounded MT Bold','Nunito','Varela Round',system-ui,sans-serif" font-weight="900" font-size="${size}" fill="${fill}" stroke="${INK}" stroke-width="6" paint-order="stroke" stroke-linejoin="round">${t}</text>`;
const STYLE = `<style>
.bob{animation:bob 1.6s ease-in-out infinite;transform-origin:100px 150px}
.bob2{animation:bob 1.6s ease-in-out .4s infinite;transform-origin:100px 150px}
.beat{animation:beat 1.1s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.float{animation:float 2.4s ease-in-out infinite}
.float2{animation:float 2.4s ease-in-out .8s infinite}
.spin{animation:spin 8s linear infinite;transform-box:fill-box;transform-origin:center}
.wig{animation:wig 1s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 100%}
.tear{animation:tear 1.4s ease-in infinite}
@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes beat{0%,100%{transform:scale(1)}15%{transform:scale(1.18)}30%{transform:scale(1)}45%{transform:scale(1.12)}}
@keyframes float{0%{transform:translateY(0);opacity:1}100%{transform:translateY(-26px);opacity:0}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes wig{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}
@keyframes tear{0%{transform:translateY(0);opacity:1}100%{transform:translateY(14px);opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>`;
const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">${STYLE}${inner}</svg>\n`;
const S = {
  'love-you': svg(blob(68, 112, 44, PEACH, { eyes: 'happy', cls: 'bob' }) + blob(132, 112, 44, LAV, { eyes: 'happy', cls: 'bob2' }) + `<g class="beat">${HEART(100, 26, 1.5)}</g>` + label('love you')),
  'miss-you': svg(blob(100, 108, 56, LAV, { eyes: 'sad', mouth: 'frown', tear: true }) + HEART(150, 40, 0.9, '#ff9fb4') + `<path d="M150 46 l-4 10 l6 4 l-4 10" stroke="${INK}" stroke-width="3" fill="none"/>` + label('miss you')),
  hug: svg(blob(76, 110, 46, PEACH, { eyes: 'closed', cls: 'bob' }) + blob(124, 110, 46, LAV, { eyes: 'closed' }) + `<path d="M50 128 Q100 150 150 124" stroke="${INK}" stroke-width="12" stroke-linecap="round" fill="none"/><path d="M50 128 Q100 150 150 124" stroke="${PEACH}" stroke-width="6" stroke-linecap="round" fill="none"/>` + `<g class="float">${HEART(100, 30, 0.8)}</g>` + label('hugs!')),
  kiss: svg(blob(100, 108, 56, PEACH, { eyes: 'wink', mouth: 'kiss' }) + `<g class="float">${HEART(150, 70, 0.7)}</g><g class="float2">${HEART(165, 100, 0.5, '#ff8fb0')}</g>` + label('mwah')),
  'heart-eyes': svg(blob(100, 108, 58, MINT, { eyes: 'heart', mouth: 'open', cls: 'bob' }) + label('obsessed', 184, 28)),
  'big-heart': svg(`<g class="beat">${HEART(100, 40, 4.4)}<path d="M62 70 q8 -12 20 -10" stroke="#fff" stroke-width="7" stroke-linecap="round" fill="none" opacity=".7"/></g>` + label('yours', 186, 30)),
  'good-morning': svg(`<g class="spin"><circle cx="150" cy="48" r="22" fill="#ffd36b" stroke="${INK}" stroke-width="4"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<line x1="150" y1="18" x2="150" y2="8" stroke="${INK}" stroke-width="4" stroke-linecap="round" transform="rotate(${a} 150 48)"/>`).join('')}</g>` + blob(88, 116, 50, PEACH, { eyes: 'happy', mouth: 'open' }) + label('good morning', 184, 26)),
  'good-night': svg(`<path d="M160 30 a26 26 0 1 0 14 40 a20 20 0 1 1 -14 -40Z" fill="#ffe08a" stroke="${INK}" stroke-width="4"/><text class="float" x="128" y="60" font-family="system-ui,sans-serif" font-weight="900" font-size="22" fill="#fff" stroke="${INK}" stroke-width="4" paint-order="stroke">z</text>` + blob(90, 116, 50, LAV, { eyes: 'closed', mouth: 'flat' }) + `<path d="M58 84 q32 -40 64 0" fill="#ff8fb0" stroke="${INK}" stroke-width="4"/><circle cx="90" cy="58" r="7" fill="#fff" stroke="${INK}" stroke-width="3"/>` + label('night night', 184, 28)),
  'thinking-of-you': svg(blob(80, 120, 48, PEACH, { eyes: 'happy' }) + `<circle cx="130" cy="78" r="6" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="144" cy="62" r="9" fill="#fff" stroke="${INK}" stroke-width="3"/><ellipse cx="158" cy="38" rx="30" ry="22" fill="#fff" stroke="${INK}" stroke-width="4"/>` + `<g class="beat">${HEART(158, 26, 0.75)}</g>` + label('thinking of u', 186, 24)),
  coffee: svg(blob(76, 116, 46, MINT, { eyes: 'dot', mouth: 'smile' }) + `<rect x="120" y="96" width="44" height="50" rx="8" fill="#fff" stroke="${INK}" stroke-width="4"/><path d="M164 106 q16 0 16 14 q0 14 -16 14" fill="none" stroke="${INK}" stroke-width="4"/><path d="M128 104 h28" stroke="#a0623c" stroke-width="6" stroke-linecap="round"/>${HEART(142, 116, 0.5)}<path class="float" d="M134 86 q-6 -10 0 -18 M148 86 q-6 -10 0 -18" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>` + label('coffee date?', 186, 26)),
  sorry: svg(blob(100, 112, 54, LAV, { eyes: 'sad', mouth: 'flat' }) + `<g class="wig"><path d="M150 150 L150 96" stroke="#4f9a5a" stroke-width="5"/><circle cx="150" cy="86" r="14" fill="#ff8fb0" stroke="${INK}" stroke-width="4"/><circle cx="150" cy="86" r="5" fill="#ffd36b"/></g>` + label('sorry...', 186, 30)),
  yay: svg(blob(100, 112, 54, PEACH, { eyes: 'happy', mouth: 'open', cls: 'bob' }) + ['#ffd36b', '#7fd3ff', '#ff8fb0', '#a8e8c8', '#cdb8ff'].map((c, i) => `<rect class="${i % 2 ? 'float' : 'float2'}" x="${30 + i * 34}" y="${30 + (i % 2) * 18}" width="10" height="16" rx="3" fill="${c}" stroke="${INK}" stroke-width="2" transform="rotate(${i * 30 - 30} ${35 + i * 34} ${38 + (i % 2) * 18})"/>`).join('') + label('yay!!', 186, 32)),
  hmph: svg(blob(100, 110, 56, MINT, { eyes: 'grump', mouth: 'frown' }) + `<path d="M150 50 l8 -12 l6 10 l10 -8" stroke="#ff5f5f" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` + label('hmph', 186, 32)),
  'call-me': svg(blob(84, 116, 48, PEACH, { eyes: 'dot', mouth: 'o' }) + `<g class="wig"><rect x="130" y="64" width="40" height="72" rx="9" fill="#5a4a6a" stroke="${INK}" stroke-width="4"/><rect x="136" y="74" width="28" height="46" rx="4" fill="#bfe6ff"/>${HEART(150, 88, 0.5)}</g>` + label('call me?', 186, 30)),
  'counting-days': svg(`<rect x="44" y="34" width="112" height="104" rx="14" fill="#fff" stroke="${INK}" stroke-width="5"/><rect x="44" y="34" width="112" height="28" rx="12" fill="#ff8fa0" stroke="${INK}" stroke-width="5"/>${[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => `<circle cx="${64 + c * 24}" cy="${80 + r * 15}" r="4" fill="${r * 4 + c < 13 ? INK : '#ddd'}"/>`).join('')).join('')}<g class="beat">${HEART(136, 112, 0.7)}</g>` + label('counting days', 184, 25)),
  lol: svg(blob(100, 110, 56, LAV, { eyes: 'closed', mouth: 'open', tear: true, cls: 'wig' }) + label('LOL', 186, 36)),
};
fs.mkdirSync(OUT, { recursive: true });
for (const [k, v] of Object.entries(S)) fs.writeFileSync(path.join(OUT, k + '.svg'), v);
console.log(Object.keys(S).length + ' stickers: ' + Object.keys(S).join(', '));
