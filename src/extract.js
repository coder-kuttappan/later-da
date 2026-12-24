// Finds the article in a copy of the page. The copy is inert: nothing in it can run or load.
import Defuddle from 'defuddle';
import { Readability } from '@mozilla/readability';
import { sanitize } from './clean.js';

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
    // An embedded post (a tweet, an Instagram post) is dropped with its words, though the article quotes it. As a plain quote it stays.
    for (const post of doc.querySelectorAll('blockquote.twitter-tweet, blockquote.instagram-media, blockquote.tiktok-embed, blockquote.bluesky-embed, blockquote.threads-embed, blockquote.mastodon-embed')) {
        const said = [...post.querySelectorAll('p')];
        if (!said.length) continue;
        const quote = doc.createElement('blockquote');
        quote.append(...said);
        // Then who posted it, as plain words. Not the date or the link to the post: with either, the engine drops the whole quote again.
        const date = [...post.querySelectorAll('a[href]')].at(-1), who = post.textContent.replace(date?.textContent || '', '').replace(/\s+/g, ' ').trim();
        if (who) { const by = doc.createElement('p'); by.textContent = who; quote.append(by); }
        post.replaceWith(quote);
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
    const body = parse((result.content || '').replaceAll(LIST_END, ''));
    for (const img of body.querySelectorAll('img')) {
        const real = swapped.get(img.getAttribute('src'));
        if (real) img.setAttribute('src', real);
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

// "Sign up for our emails" boxes dropped into the middle of an article
const SIGNUP = 'form, [class*="newsletter" i], [class*="signup" i], [class*="sign-up" i], [class*="subscribe" i], [class*="subscription" i], [class*="mailchimp" i], [class*="mc4wp" i], [class*="marketo" i]';
// Both are needed: it asks, and it has somewhere to answer. The word "newsletter" alone is just a word.
const ASKS = /sign(ing)? ?up\b|\bsubscribe\b|in(to)? your inbox|emailed to you/i;
const takesAnswer = (box, text) => box.matches('form') || !!box.querySelector('form, input, button') || /\be-?mail|inbox/i.test(text);
export function dropSignups(html) {
    const doc = parse(html);
    const words = el => { const copy = el.cloneNode(true); copy.querySelectorAll('script, style, template, noscript').forEach(e => e.remove()); return copy.textContent.replace(/\s+/g, ' ').trim(); };
    let dropped = 0;
    for (const found of doc.body.querySelectorAll(SIGNUP)) {
        if (!doc.body.contains(found) || words(found).length > 700 || found.querySelector('h1')) continue;
        // The heading and the pitch usually sit just outside the form
        let box = found;
        // Never climbing into the article's own text: leaving a box behind beats losing a paragraph
        const writing = el => [...el.querySelectorAll('p, li, blockquote')].some(p => words(p).length > 100 && !ASKS.test(words(p)) && !found.contains(p));
        while (box.parentElement && !/^(BODY|MAIN|ARTICLE)$/.test(box.parentElement.tagName) && !box.parentElement.querySelector('h1') && words(box.parentElement).length <= 700 && !writing(box.parentElement)) box = box.parentElement;
        const said = words(box);
        if (ASKS.test(said) && takesAnswer(box, said) && !writing(box)) { box.remove(); dropped++; }
    }
    return dropped ? '<!doctype html>' + doc.documentElement.outerHTML : html;
}

export function extract(original) {
    const page = { ...original, html: dropSignups(original.html) };
    let main = null, second = null;
    try { main = runDefuddle(page.html, page.url, false); } catch (e) { console.warn('Defuddle failed', e); }
    try { second = new Readability(parse(page.html)).parse(); } catch (e) { console.warn('Readability failed', e); }
    const other = second?.content ? parse(second.content).body : null;

    let body = main?.body, engine = 'defuddle';
    if (other && (!body || !squash(body.textContent) || coverage(other, body) < .7)) { body = other; engine = 'readability'; }
    if (!body || squash(body.textContent).length < (page.paywalled ? 40 : 140)) return null;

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
        paywalled: !!page.paywalled,
        content: body.innerHTML,
        length: squash(body.textContent).length,
    };
}
