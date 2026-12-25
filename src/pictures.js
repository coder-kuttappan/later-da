// Downloads an article's pictures. The file type comes from the file itself, never from its address.
import { getPicture, putPicture } from './db.js';

// The hidden page can't ask Chrome this itself
const canReach = origin => chrome.permissions ? chrome.permissions.contains({ origins: [origin] }) : chrome.runtime.sendMessage({ to: 'background', type: 'can-reach', origin });
const MAX = 25 * 1024 * 1024;

function typeOf(b) {
    const text = (from, to) => String.fromCharCode(...b.subarray(from, to));
    if (b[0] === 0x89 && text(1, 4) === 'PNG') return 'png';
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
    if (text(0, 4) === 'GIF8') return 'gif';
    if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
    if (text(4, 8) === 'ftyp' && /avif|avis/.test(text(8, 32))) return 'avif';
    if (/^\s*(<\?xml|<!--|<!doctype svg|<svg)/i.test(new TextDecoder().decode(b.subarray(0, 300)).replace(/^\ufeff/, ''))) return 'svg';
    return '';
}
// SVG pictures can carry scripts, so keep only the drawing
function cleanSvg(bytes) {
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'image/svg+xml');
    if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg') return null;
    doc.querySelectorAll('script,foreignObject,iframe,object,embed,handler,set,animate,a').forEach(e => e.localName === 'a' ? e.replaceWith(...e.childNodes) : e.remove());
    for (const el of doc.querySelectorAll('*')) for (const { name, value } of [...el.attributes]) {
        if (/^on/i.test(name) || (/href$/i.test(name) && !/^(#|data:image\/(png|jpe?g|gif|webp))/i.test(value.trim()))) el.removeAttribute(name);
    }
    // Rebuilt from the root, which drops any doctype and processing instructions
    return new TextEncoder().encode(new XMLSerializer().serializeToString(doc.documentElement));
}
// An address on this computer or the home network
const homeV4 = ip => ip.split('.').every(n => +n <= 255) && /^(0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip);
// An article must not be able to point the extension at a router or another device at home
function isPrivate(host) {
    const h = host.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
    if (h.includes(':')) return /^(::|f[cd]|fe[89ab])/.test(h);
    if (/^\d+(\.\d+){3}$/.test(h)) return homeV4(h);
    return !h.includes('.') || /\.(local|localhost|internal|lan|home|arpa|test)$/.test(h) || h.endsWith('.ts.net')
        // Public names that lead straight back to whatever address is written in them, or to this computer
        || /(^|\.)(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me)$/.test(h)
        // and any other name with a home address written into it, with dots or dashes: 192.168.1.1.example.com, ip-10-0-0-1.example.net
        || h.split('.').some((_, i, parts) => parts.slice(i, i + 4).length === 4 && parts.slice(i, i + 4).every(p => /^\d{1,3}$/.test(p)) && homeV4(parts.slice(i, i + 4).join('.')))
        || [...h.matchAll(/(?<!\d)(\d{1,3})-(\d{1,3})-(\d{1,3})-(\d{1,3})(?!\d)/g)].some(m => homeV4(m.slice(1, 5).join('.')));
}
export function allowed(url, pageUrl) {
    const u = new URL(url);
    return u.protocol === 'data:' || (/^https?:$/.test(u.protocol) && (!isPrivate(u.hostname) || u.host === new URL(pageUrl).host));
}

async function download(url) {
    const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (+response.headers.get('content-length') > MAX) throw new Error('too big');
    const parts = []; let size = 0;
    for (const reader = response.body.getReader(); ;) {
        const { done, value } = await reader.read();
        if (done) break;
        if ((size += value.length) > MAX) { reader.cancel(); throw new Error('too big'); }
        parts.push(value);
    }
    return check(new Uint8Array(await new Blob(parts).arrayBuffer()));
}
function check(bytes) {
    const type = typeOf(bytes);
    if (type === 'svg') bytes = cleanSvg(bytes);
    if (!type || !bytes) throw new Error('not a picture');
    return { bytes, type };
}

// Pictures the article's own page could fetch for us, because they're on the same site
export async function keepFromPage(article, items) {
    for (const { url, data } of items) {
        try { await putPicture({ article, url, ...check(Uint8Array.from(atob(data), c => c.charCodeAt(0))) }); } catch { /* not a picture */ }
    }
}

// Gets what it can. Returns the addresses it couldn't get, sorted by whether asking Chrome for access could help.
export async function collect(record, onProgress = () => {}) {
    const doc = new DOMParser().parseFromString(record.article.content, 'text/html');
    const urls = [...new Set([...doc.querySelectorAll('img')].map(i => i.getAttribute('src')))];
    const blocked = [], failed = [], got = [];
    let next = 0, done = 0;
    await Promise.all(Array.from({ length: 5 }, async () => {
        while (next < urls.length) {
            const url = urls[next++];
            if (await getPicture(record.id, url)) got.push(url);
            else if (!allowed(url, record.pageUrl)) failed.push(url);
            else try {
                await putPicture({ article: record.id, url, ...await download(url) });
                got.push(url);
            } catch (e) {
                // Chrome gives the same vague TypeError for "no access" and "no network"
                const origin = url.startsWith('http') && `${new URL(url).origin}/*`;
                const has = !origin || await canReach(origin);
                (e instanceof TypeError && !has ? blocked : failed).push(url);
            }
            onProgress(++done, urls.length);
        }
    }));
    return { urls, got: urls.filter(u => got.includes(u)), blocked, failed };
}
