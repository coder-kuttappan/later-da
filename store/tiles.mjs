// Draws the small tile (440x280) and the marquee (1400x560) for the store. Google's advice: little or no text, strong colour, readable at half size.
// Usage: node store/tiles.mjs [output folder]
import { chromium } from 'playwright-core';
import { readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
const [out = 'store/images'] = process.argv.slice(2);
const cache = join(homedir(), 'Library/Caches/ms-playwright'), shell = join(cache, 'chromium-1208', 'chrome-mac-arm64');
const app = (await readdir(shell)).find(f => f.endsWith('.app'));
const executablePath = process.env.CHROMIUM || join(shell, app, 'Contents/MacOS', app.replace('.app', ''));
const font = (await readFile('src/fonts/anek-latin.woff2')).toString('base64');
const Y = '#ffd400', K = '#151515', R = '#b01d17';
const dots = `<pattern id="d" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="1.5" fill="${K}" opacity=".13"/></pattern>`;
const frame = `<rect x="4" y="4" width="432" height="272" fill="none" stroke="${K}" stroke-width="8"/>`;
const svg = body => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 280" width="440" height="280" style="display:block"><defs>${dots}</defs><rect width="440" height="280" fill="${Y}"/><rect width="440" height="280" fill="url(#d)"/>${body}${frame}</svg>`;
// An article: picture on top, headline, lines of text
const sheet = (x, y, w, h, lines) => {
    const p = 13, iw = w - 2 * p, ih = Math.round(iw * .5), t = y + p + ih + 13;
    return `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="${K}" stroke-width="5"/>
    <svg x="${x + p}" y="${y + p}" width="${iw}" height="${ih}" viewBox="0 0 120 60" preserveAspectRatio="xMidYMid slice"><rect width="120" height="60" fill="#9fc3c0"/><circle cx="94" cy="16" r="8" fill="#f6d46b"/><path d="M0 34Q30 18 60 32T120 28V60H0Z" fill="#5f8f7b"/><path d="M0 46Q34 34 68 45T120 41V60H0Z" fill="#3c6b58"/><path d="M26 60V38l12-9 12 9v22Z" fill="#f3ead8"/><path d="M22 40 38 27l16 13-3 3-13-10-13 10Z" fill="#b5492f"/><path d="M35 47h7v13h-7Z" fill="#5b3b28"/></svg>
    <rect x="${x + p}" y="${t}" width="${iw * .82}" height="11" fill="${K}"/>${lines.map((l, i) => `<rect x="${x + p}" y="${t + 21 + i * 12}" width="${iw * l}" height="5" fill="${K}" opacity=".45"/>`).join('')}</g>`;
};
// The app's icon as a sticker
const icon = (x, y, w) => `<svg x="${x}" y="${y}" width="${w}" height="${w}" viewBox="0 0 64 64"><rect x="3" y="3" width="58" height="58" rx="6" fill="${Y}" stroke="${K}" stroke-width="6"/><path d="M14 13h11v28h15v11H14z" fill="${K}"/><path d="M42 40h11v10q0 7-9 9v-6q3-1 3-3h-5z" fill="${R}"/></svg>`;
// A folder with an article dropping into it: back, article, then the front over it
const filing = (x, y, w, h, up, mark) => `<path d="M${x} ${y + h}V${y - 16}h${w * .38}l14 16h${w * .62 - 14}v${h}z" fill="#a8231a" stroke="${K}" stroke-width="5" stroke-linejoin="round"/>${sheet(x + w * .13, y - up, w * .74, h + up - 20, [1, .9, 1, .8])}<path d="M${x - 7} ${y + 26}h${w + 14}l-9 ${h - 26}h${-(w - 4)}z" fill="#e63a2e" stroke="${K}" stroke-width="5" stroke-linejoin="round"/>${icon(x + w / 2 - mark / 2, y + 26 + (h - 26 - mark) / 2, mark)}`;
const line = (t, x, y, size, fill = K, wdth = 110) => `<text x="${x}" y="${y}" font-size="${size}" font-family="A" font-weight="800" style="font-stretch:${wdth}%;letter-spacing:-.02em" fill="${fill}">${t}</text>`;
const tiles = {
    // The name finishes the sentence, and the picture shows where the article goes
    'small-tile-440x280': svg(`${line('SAVE IT NOW.', 26, 62, 29)}${line('READ IT', 26, 126, 50)}${line('LATER,', 26, 178, 50)}${line('DA', 26, 230, 50, R)}${filing(254, 146, 150, 106, 118, 58)}`),
};
// The marquee: the same words and folder, with the messy web page the article came from
const box = (x, y, w, h, fill, inner = '') => `<g transform="translate(${x} ${y})"><rect width="${w}" height="${h}" fill="${fill}" stroke="${K}" stroke-width="5"/>${inner}</g>`;
const ad = (x, y, w, h) => box(x, y, w, h, '#e63a2e', `<text x="${w / 2}" y="${h / 2 + 13}" font-size="38" font-family="A" font-weight="800" fill="#fff" text-anchor="middle">AD</text>`);
const web = `<rect x="640" y="96" width="330" height="368" fill="#e4e0d6" stroke="${K}" stroke-width="7"/><path d="M640 96h330v38H640z" fill="${K}"/><g fill="${Y}"><circle cx="661" cy="115" r="6"/><circle cx="681" cy="115" r="6"/><circle cx="701" cy="115" r="6"/></g>
    ${ad(660, 152, 290, 54)}<rect x="660" y="224" width="186" height="160" fill="none" stroke="${K}" stroke-width="4" stroke-dasharray="11 8"/>${ad(864, 224, 86, 74)}${ad(864, 312, 86, 72)}
    ${box(622, 402, 366, 82, '#1d3b8b', `<rect x="20" y="20" width="190" height="13" fill="#fff"/><rect x="20" y="45" width="130" height="18" fill="${Y}"/><path d="M320 28l24 24M344 28l-24 24" stroke="#fff" stroke-width="7"/>`)}`;
const wide = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 560" width="1400" height="560" style="display:block"><defs><pattern id="w" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="10" cy="10" r="3" fill="${K}" opacity=".13"/></pattern></defs><rect width="1400" height="560" fill="${Y}"/><rect width="1400" height="560" fill="url(#w)"/>
    ${line('SAVE IT NOW.', 70, 140, 62)}${line('READ IT', 70, 262, 112)}${line('LATER,', 70, 374, 112)}${line('DA', 70, 486, 112, R)}<g transform="translate(-32 0)">${web}
    <path d="M996 262h34v-24l44 42-44 42v-24h-34z" fill="${K}"/>
    <g transform="translate(1096 0) scale(1.72)">${filing(12, 176, 136, 108, 134, 58)}</g></g><rect x="8" y="8" width="1384" height="544" fill="none" stroke="${K}" stroke-width="16"/></svg>`;
const b = await chromium.launch({ executablePath });
try {
    const css = `<style>*{margin:0}@font-face{font-family:A;src:url(data:font/woff2;base64,${font});font-weight:400 800;font-stretch:75% 125%}</style>`;
    for (const [name, html, width, height] of [...Object.entries(tiles).map(t => [...t, 440, 280]), ['marquee-1400x560', wide, 1400, 560]]) {
        const p = await b.newPage({ viewport: { width, height } });
        await p.setContent(css + html); await p.evaluate(() => document.fonts.ready);
        await p.screenshot({ path: `${out}/${name}.png` }); await p.close();
    }
} finally { await b.close(); }
