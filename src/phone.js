// One file per article, with the pictures inside, for phones and for sending to people.
import { getSetting, putSetting, changeSetting } from './db.js';
import { readText, write } from './files.js';
import { renderFile, localPicture } from './render.js';

const CSS = `:root{color-scheme:light dark;--p:#fbfbf7;--i:#151515;--s:#5a564e}@media(prefers-color-scheme:dark){:root{--p:#272522;--i:#f3efe6;--s:#bdb6a8}}
*{box-sizing:border-box}body{margin:0;background:var(--p);color:var(--i);font:19px/1.62 -apple-system,system-ui,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
main{max-width:680px;margin:0 auto;padding:28px 20px 72px;overflow-wrap:anywhere}h1{font-size:1.75em;line-height:1.15;margin:0 0 .3em}h2,h3,h4{line-height:1.25;margin:1.7em 0 .5em}
p,ul,ol,blockquote,pre,table{margin:0 0 1.05em}.by{color:var(--s);font-size:.85em;margin-bottom:2em}img{display:block;max-width:100%;height:auto;margin:1.4em auto}a{color:inherit;text-underline-offset:3px}
blockquote{padding-left:1em;border-left:2px solid var(--s);margin-left:0}pre{overflow:auto;padding:14px;border:2px solid var(--i);font-size:.82em;line-height:1.5}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.88em}pre code{font-size:1em}
.wide{overflow-x:auto}table{border-collapse:collapse;font-size:.88em}td,th{border:1px solid var(--s);padding:6px 9px;text-align:left;vertical-align:top}blockquote.callout{border:2px solid var(--i);padding:12px 16px}mark{background:#ffd400;color:#151515}`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const dataUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });

export async function onePage(folder, name) {
    const text = await readText(folder, name);
    if (text === null) throw new Error('The file has gone');
    const { details: d, body } = renderFile(text, name), doc = body.ownerDocument;
    for (const img of body.querySelectorAll('img')) {
        try { if (!img.dataset.local) throw 0; img.setAttribute('src', await dataUrl(await localPicture(folder, img.dataset.local))); }
        catch {
            const href = img.dataset.remote;
            if (href && !img.closest('a')) { const a = doc.createElement('a'); a.href = href; a.textContent = `Picture: ${img.alt || new URL(href).hostname}`; img.replaceWith(a); continue; }
            img.remove(); continue;
        }
        img.removeAttribute('data-local');
    }
    for (const t of body.querySelectorAll('table')) { const w = doc.createElement('div'); w.className = 'wide'; t.replaceWith(w); w.append(t); }
    body.querySelectorAll('[data-from]').forEach(e => { e.removeAttribute('data-from'); e.removeAttribute('data-to'); });
    const site = /^https?:/i.test(d.source) ? `<a href="${esc(d.source)}">${esc(new URL(d.source).hostname.replace(/^www\./, ''))}</a>` : '';
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><title>${esc(d.title)}</title><style>${CSS}</style></head>
<body><main><h1>${esc(d.title)}</h1><p class="by">${[esc(d.author), esc(d.published), site].filter(Boolean).join(' · ')}</p>
${body.innerHTML}</main></body></html>`;
}
// Keeps the phone copy in step with the article, when that option is on
export async function refreshPhoneCopy(name) {
    const phone = await getSetting('phoneFolder'), folder = await getSetting('folder');
    if (!phone || !name) return false;
    if (await phone.queryPermission({ mode: 'readwrite' }) !== 'granted') {
        await changeSetting('phoneMissed', list => [...new Set([...(list || []), name])]);
        return false;
    }
    await write(phone, name.replace(/\.md$/, '.html'), await onePage(folder, name));
    return true;
}
// Copies that were missed while Chrome wanted the folder allowed again
export async function catchUpPhone() {
    const names = await getSetting('phoneMissed') || []; await putSetting('phoneMissed', []);
    for (const n of names) await refreshPhoneCopy(n).catch(e => console.warn('No phone copy', n, e));
}
