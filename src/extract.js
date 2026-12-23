// Finds the article in a copy of the page. The copy is inert: nothing in it can run or load.
import Defuddle from 'defuddle';
import { Readability } from '@mozilla/readability';

const parse = html => new DOMParser().parseFromString(html, 'text/html');
const squash = s => (s || '').replace(/\s+/g, '');

// Known Defuddle 0.19.13 bugs that delete real content: three from class names or addresses, one from short lists.
const LIST_END = '\u2063keep.';
function dodgeDefuddleBugs(doc) {
    const swapped = new Map();
    for (const el of doc.querySelectorAll('[class*="pagination" i]')) {
        const words = [...el.querySelectorAll('p')].reduce((n, p) => n + p.textContent.trim().length, 0);
        if (words > 200) el.setAttribute('class', el.getAttribute('class').replace(/\S*pagination\S*/gi, ''));
    }
    for (const el of doc.querySelectorAll('ul[class*="postlist" i], ol[class*="postlist" i]')) {
        el.setAttribute('class', el.getAttribute('class').replace(/\S*postlist\S*/gi, ''));
    }
    // A short list near the start or end is taken for "blog metadata". A full stop on an item prevents that; it's removed again afterwards.
    for (const list of doc.querySelectorAll('ul, ol')) {
        const before = list.previousElementSibling;
        if (before?.tagName === 'P' && before.textContent.trim().length > 60) list.querySelector('li')?.append(LIST_END);
    }
    let n = 0;
    for (const img of doc.querySelectorAll('img[src*="author"]')) {
        const width = +img.dataset.saverWidth || +img.getAttribute('width') || 0;
        if (width && width < 150) continue; // a small one really is a profile picture
        const stand = `https://picture.invalid/${++n}.jpg`;
        swapped.set(stand, img.getAttribute('src'));
        img.setAttribute('src', stand);
    }
    return swapped;
}

function runDefuddle(html, url, debug) {
    const doc = parse(html);
    const swapped = dodgeDefuddleBugs(doc);
    const engine = new Defuddle(doc, { url, useAsync: false, debug, includeReplies: false });
    engine._removeCoverImage = () => ''; // it normally takes the cover picture out of the article
    const result = engine.parse();
    const body = parse(result.content || '');
    for (const img of body.querySelectorAll('img')) {
        const real = swapped.get(img.getAttribute('src'));
        if (real) img.setAttribute('src', real);
    }
    for (const li of body.querySelectorAll('li')) for (const t of [...li.childNodes]) {
        if (t.nodeType === 3 && t.data.includes(LIST_END)) t.data = t.data.replace(LIST_END, '');
    }
    return { result, body: body.body };
}

// How much of the other engine's paragraphs made it into this one's result
function coverage(reference, candidate) {
    const have = squash(candidate.textContent);
    let total = 0, found = 0;
    for (const p of reference.querySelectorAll('p, li')) {
        if (p.querySelector('p, li')) continue;
        const text = squash(p.textContent);
        if (text.length < 40) continue;
        total += text.length;
        if (have.includes(text.slice(0, 40)) || have.includes(text.slice(-40))) found += text.length;
    }
    return total ? found / total : 1;
}

const OK_TAGS = new Set(('A ABBR ARTICLE ASIDE B BLOCKQUOTE BR CAPTION CITE CODE COL COLGROUP DD DEL DETAILS DIV DL DT EM FIGCAPTION FIGURE '
    + 'FOOTER H1 H2 H3 H4 H5 H6 HEADER HR I IMG INS KBD LI MAIN MARK MATH OL P PRE Q S SAMP SECTION SMALL SPAN STRIKE STRONG SUB SUMMARY SUP '
    + 'TABLE TBODY TD TFOOT TH THEAD TIME TR U UL VAR').split(' '));
const REMOVE = 'script,style,template,noscript,object,embed,applet,form,button,input:not([type=checkbox]),select,textarea,link,meta,base,frame,frameset,dialog,canvas,svg,audio,video';
const OK_ATTRS = { A: ['href'], IMG: ['src', 'alt'], OL: ['start'], TD: ['colspan', 'rowspan'], TH: ['colspan', 'rowspan'], TIME: ['datetime'] };

// Strict allowlist. Whatever the page was up to, only these tags and attributes survive.
export function sanitize(root) {
    for (const frame of root.querySelectorAll('iframe')) {
        const src = frame.getAttribute('src') || '';
        const video = src.match(/^https:\/\/(?:www\.)?(?:youtube(?:-nocookie)?\.com\/embed\/|player\.vimeo\.com\/video\/)([\w-]+)/i);
        if (!video) { frame.remove(); continue; }
        const link = root.ownerDocument.createElement('a');
        link.setAttribute('href', /vimeo/i.test(src) ? `https://vimeo.com/${video[1]}` : `https://www.youtube.com/watch?v=${video[1]}`);
        link.textContent = 'Watch the video';
        const p = root.ownerDocument.createElement('p');
        p.append(link); frame.replaceWith(p);
    }
    root.querySelectorAll(REMOVE).forEach(e => e.remove());
    for (const el of [...root.querySelectorAll('*')]) {
        const tag = el.tagName.toUpperCase();
        if (tag === 'INPUT') { el.replaceWith(el.hasAttribute('checked') ? '[x] ' : '[ ] '); continue; }
        if (tag === 'MATH') {
            const latex = el.getAttribute('data-latex') || el.querySelector('annotation[encoding*="tex" i]')?.textContent || el.getAttribute('alttext') || '';
            const span = root.ownerDocument.createElement('span');
            span.setAttribute('data-latex', latex.trim());
            if (el.getAttribute('display') === 'block') span.setAttribute('data-block', '');
            span.textContent = latex.trim() || el.textContent;
            el.replaceWith(span); continue;
        }
        if (!OK_TAGS.has(tag)) { el.replaceWith(...el.childNodes); continue; }
        for (const { name, value } of [...el.attributes]) {
            const keep = OK_ATTRS[tag]?.includes(name)
                || (name === 'id' && /^fn(ref)?:|^footnotes$/.test(value))
                || (tag === 'CODE' && name === 'data-lang') || (tag === 'DIV' && name.startsWith('data-callout'));
            if (!keep) el.removeAttribute(name);
        }
        if (tag === 'A' && !/^(https?:|mailto:|tel:|#)/i.test(el.getAttribute('href') || '')) el.removeAttribute('href');
        if (tag === 'IMG' && !/^(https?:\/\/|data:image\/(png|jpe?g|gif|webp|avif);base64,)/i.test(el.getAttribute('src') || '')) el.remove();
    }
    return root;
}

const TRACKING = /^(utm_\w+|fbclid|gclid|dclid|msclkid|yclid|igshid|mc_cid|mc_eid|_hsenc|_hsmi|mkt_tok|vero_id|ref_src|cmpid|smid|si)$/i;
export function cleanUrl(url, canonical) {
    const host = u => u.hostname.replace(/^(www|m|amp|mobile)\./, '');
    let u = new URL(url);
    try {
        const c = new URL(canonical);
        if (/^https?:$/.test(c.protocol) && host(c) === host(u) && (c.pathname !== '/' || u.pathname === '/')) u = c;
    } catch { /* no usable official address */ }
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    if (!/^#(!|\/)/.test(u.hash)) u.hash = '';
    u.username = u.password = '';
    return u.href;
}

function day(value) {
    for (const part of [String(value || ''), ...String(value || '').split(/,\s*(?=\d{4}-)/)]) {
        const iso = part.trim().match(/^\d{4}-\d{2}-\d{2}/);
        if (iso) return iso[0];
        const d = new Date(part);
        if (part.trim() && !isNaN(d)) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    return '';
}
const line = s => String(s || '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();

export function extract(page) {
    let main = null, second = null;
    try { main = runDefuddle(page.html, page.url, false); } catch (e) { console.warn('Defuddle failed', e); }
    try { second = new Readability(parse(page.html)).parse(); } catch (e) { console.warn('Readability failed', e); }
    const other = second?.content ? parse(second.content).body : null;

    let body = main?.body, engine = 'defuddle';
    if (other && (!body || !squash(body.textContent) || coverage(other, body) < .7)) { body = other; engine = 'readability'; }
    if (!body || squash(body.textContent).length < 140) return null;

    let removals = [];
    try { removals = runDefuddle(page.html, page.url, true).result.debug?.removals || []; } catch { /* only for the count */ }

    sanitize(body);
    const meta = main?.result || {};
    let title = line(meta.title || second?.title || page.title) || 'Untitled article';
    // The engine sometimes mistakes the end of a headline for the website's name. The page's own headline settles it.
    const headline = [...parse(page.html).querySelectorAll('h1')].map(h => line(h.textContent))
        .find(h => h.length > title.length && squash(h).startsWith(squash(title)) && squash(page.title).includes(squash(h)));
    if (headline) title = headline;
    const first = body.querySelector('h1');
    if (first && squash(first.textContent) === squash(title)) first.remove();
    return {
        engine, removals, title,
        author: line(meta.author || second?.byline).replace(/^by\s+/i, ''),
        published: day(meta.published || second?.publishedTime),
        source: cleanUrl(page.url, page.canonical),
        content: body.innerHTML,
        length: squash(body.textContent).length,
    };
}
