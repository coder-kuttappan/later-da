// The web page kind of article file: one page that opens with a double-click, pictures inside.
// It carries its own Markdown, so the reader and highlighter treat both kinds alike, and a seal, so a page changed by hand is left alone.
import { renderFile } from './render.js';

const CSS = `:root{color-scheme:light dark;--p:#fbfbf7;--i:#151515;--s:#5a564e}@media(prefers-color-scheme:dark){:root{--p:#0a0a0a;--i:#e6e2d9;--s:#a7a197}}
*{box-sizing:border-box}body{margin:0;background:var(--p);color:var(--i);font:19px/1.62 -apple-system,system-ui,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
main{max-width:680px;margin:0 auto;padding:28px 20px 72px;overflow-wrap:anywhere}h1{font-size:1.75em;line-height:1.15;margin:0 0 .3em}h2,h3,h4{line-height:1.25;margin:1.7em 0 .5em}
p,ul,ol,blockquote,pre,table{margin:0 0 1.05em}.by{color:var(--s);font-size:.85em;margin-bottom:2em}img{display:block;max-width:100%;height:auto;margin:1.4em auto}a{color:inherit;text-underline-offset:3px}
blockquote{padding-left:1em;border-left:2px solid var(--s);margin-left:0}pre{overflow:auto;padding:14px;border:2px solid var(--i);font-size:.82em;line-height:1.5}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.88em}pre code{font-size:1em}
.wide{overflow-x:auto}table{border-collapse:collapse;font-size:.88em}td,th{border:1px solid var(--s);padding:6px 9px;text-align:left;vertical-align:top}blockquote.callout{border:2px solid var(--i);padding:12px 16px}mark{background:#ffd400;color:#151515}`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SEAL = '<meta name="article-saver-seal" content="">';
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

export const dataUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });

// pictures: { path in the Markdown: data URL }. keep: put the Markdown inside, for a file the reader will open again.
export async function buildPage(markdown, name, pictures, { keep = true } = {}) {
    const { details: d, body } = renderFile(markdown, name), doc = body.ownerDocument;
    for (const img of body.querySelectorAll('img')) {
        const path = img.dataset.local, data = path && pictures[path];
        if (data) { img.setAttribute('src', data); img.removeAttribute('data-local'); if (keep) img.setAttribute('data-path', path); continue; }
        const href = img.dataset.remote;
        if (href && !img.closest('a')) { const a = doc.createElement('a'); a.href = href; a.textContent = `Picture: ${img.alt || new URL(href).hostname}`; img.replaceWith(a); }
        else img.remove();
    }
    for (const t of body.querySelectorAll('table')) { const w = doc.createElement('div'); w.className = 'wide'; t.replaceWith(w); w.append(t); }
    body.querySelectorAll('[data-from]').forEach(e => { e.removeAttribute('data-from'); e.removeAttribute('data-to'); });
    const site = /^https?:/i.test(d.source) ? `<a href="${esc(d.source)}">${esc(new URL(d.source).hostname.replace(/^www\./, ''))}</a>` : '';
    const { title, author, published, source, captured, paywalled } = d;
    const details = (keep ? `\n<meta name="article-saver" content="${esc(JSON.stringify({ title, author, published, source, captured, paywalled, size: markdown.length }))}">` : '') + `\n${SEAL}`;
    // Every "<" is written as \u003c, so nothing in an article can close the block early
    const inside = keep ? `\n<script type="application/json" id="article-source">${JSON.stringify(markdown).replace(/</g, '\\u003c')}</script>` : '';
    const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">${details}<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><title>${esc(d.title)}</title><style>${CSS}</style></head>
<body><main><h1>${esc(d.title)}</h1><p class="by">${[esc(d.author), esc(d.published), site].filter(Boolean).join(' · ')}</p>
${body.innerHTML}</main>${inside}</body></html>`;
    return html.replace(SEAL, SEAL.replace('""', `"${await sha(html)}"`));
}
// The Markdown and pictures inside one of our pages, or null for any other page
export function readPage(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    let text; try { text = JSON.parse(doc.getElementById('article-source').textContent); } catch { return null; }
    if (typeof text !== 'string') return null;
    const pictures = {};
    for (const img of doc.querySelectorAll('img[data-path]')) if (/^data:image\//.test(img.getAttribute('src'))) pictures[img.dataset.path] = img.getAttribute('src');
    return { text, pictures };
}
// Exactly as this extension wrote it?
export async function untouched(html) {
    const seal = html.match(/<meta name="article-saver-seal" content="([0-9a-f]{64})">/);
    return !!seal && await sha(html.replace(seal[0], SEAL)) === seal[1];
}
// A one-file copy we may write over: ours and unchanged, and not an article. Copies from before they were sealed count too.
export async function replaceableCopy(html) {
    const head = html.slice(0, html.indexOf('<style>') + 1);
    if (head.includes('<meta name="article-saver"')) return false;
    if (head.includes('<meta name="article-saver-seal"')) return untouched(html);
    return head.startsWith('<!DOCTYPE html>\n<html lang="en"><head><meta charset="UTF-8"><meta name="viewport"') && head.includes("content=\"default-src 'none'; img-src data:;");
}
// What the reading list needs, from just the start of the file
export function pageDetails(start) {
    const content = new DOMParser().parseFromString(start, 'text/html').querySelector('meta[name="article-saver"]')?.content;
    try { return content ? JSON.parse(content) : null; } catch { return null; }
}
