// Draws the small tile (440x280) for the store. Google's advice: little or no text, strong colour, readable at half size.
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
const b = await chromium.launch({ executablePath });
try {
    const css = `<style>*{margin:0}@font-face{font-family:A;src:url(data:font/woff2;base64,${font});font-weight:400 800;font-stretch:75% 125%}</style>`;
    for (const [name, html] of Object.entries(tiles)) {
        const p = await b.newPage({ viewport: { width: 440, height: 280 } });
        await p.setContent(css + html); await p.evaluate(() => document.fonts.ready);
        await p.screenshot({ path: `${out}/${name}.png` }); await p.close();
    }
} finally { await b.close(); }
