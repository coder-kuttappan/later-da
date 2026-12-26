// Runs inside the article's page when the button is pressed. It only reads: all changes are made on a copy.
// The value of the last expression is what the extension gets back.
(() => {
    const abs = u => { try { return new URL(u, document.baseURI).href; } catch { return ''; } };
    const isUrl = u => /^(https?:)?\/\//i.test(u) || /^[^\s:]+\/[^\s]+$/.test(u) || /^[^\s:]+\.(jpe?g|png|webp|gif|avif|svg)(\?|$)/i.test(u);
    const isBlank = u => !u || /^about:|^blob:/i.test(u) || (/^data:/i.test(u) && u.length < 2500)
        || /(placeholder|spacer|blank|transparent|lazy[-_]?load|pixel|1x1)[^/]*\.(gif|png|svg|jpe?g|webp)/i.test(u);

    // The biggest version that isn't absurdly big
    function fromSrcset(value) {
        const found = [];
        const re = /\s*(\S*[^\s,])(?:\s+([\d.]+)([wx]))?\s*(?:,|$)/g;
        for (const [, url, n, unit] of (value || '').matchAll(re)) {
            if (/^data:/i.test(url)) continue;
            found.push({ url, size: unit === 'w' ? +n : (+n || 1) * 1000 });
        }
        found.sort((a, b) => a.size - b.size);
        return (found.filter(f => f.size <= 2000).pop() || found[0])?.url || '';
    }
    function lazyAddress(el) {
        for (const a of ['data-srcset', 'data-lazy-srcset', 'data-original-set']) {
            const u = fromSrcset(el.getAttribute(a)); if (u) return u;
        }
        for (const a of ['data-src', 'data-lazy-src', 'data-original', 'data-lazy', 'data-actualsrc', 'data-hi-res-src', 'data-url']) {
            const u = el.getAttribute(a)?.trim(); if (u && isUrl(u) && !isBlank(u)) return u;
        }
        return '';
    }
    function fromNoscript(img) {
        for (const n of [img.nextElementSibling, img.previousElementSibling, img.parentElement?.nextElementSibling]) {
            if (n?.tagName !== 'NOSCRIPT') continue;
            const inner = new DOMParser().parseFromString(n.textContent, 'text/html').querySelector('img');
            const u = inner && (fromSrcset(inner.getAttribute('srcset')) || inner.getAttribute('src'));
            if (u && !isBlank(u)) return { url: u, node: n };
        }
        return null;
    }

    // ---- Paywalls. Save only what the reader can see: never the hidden text, and not the subscription offer.
    const seen = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    // Publishers label paid articles for search engines. Subscribers get the label too, so it isn't proof on its own.
    const labelledPaid = [...document.querySelectorAll('script[type="application/ld+json"]')].some(s => /"isAccessibleForFree"\s*:\s*"?false/i.test(s.textContent))
        || !!document.querySelector('[itemprop="isAccessibleForFree"][content="false" i]');
    const LOCKED = /(to (continue|keep) reading|(subscribe|sign in|log in|register|join)[^.]{0,30} to (read|continue|unlock)|already a (subscriber|member)\?)/i;
    // Wording that ordinary articles use too, so it counts only where something else already points to a paywall
    const LOCKED_MORE = /(become[^.]{0,30} to (read|continue|unlock)|subscribe (now )?for (full|unlimited) access)/i;
    // "For subscribers" is ordinary news ("a new plan for subscribers"). It counts only as a label on its own or said of this very article,
    // and only in a box with something to press to subscribe or sign in. See sellsThis().
    const FOR_SUBSCRIBERS = /((for|to) ((our|paid|paying|premium|plus) )*(subscribers|members)( only)?\b|\b(subscriber|member)s?[- ](only|exclusive)\b|rest of this (article|story|post))/i;
    const LABEL = /^\W*((this|the) (article|story|post|content|page) is )?(available |reserved |exclusive(ly)? |only |just )*((for|to) ((our|paid|paying|premium|plus) )*(subscribers|members)( only)?|(subscriber|member)s?[- ](only|exclusive))( (article|story|post|content))?\W*$/i;
    const THIS_ARTICLE = /\b(this|rest of (this|the)|exclusive) (article|story|post|content|page)\b/i;
    const PRESS = /^\W*(subscribe|sign ?(in|up)|log ?in|register|join|become an? |start |try |unlock|upgrade|get (full |unlimited )?access|(see|view|choose|compare) .{0,12}(plans?|offers?|options))/i;
    const LOCKED_IF_PAID = /(read|get|unlock|access) (the )?(full|rest of|whole|entire|this) (article|story|post)/i;
    const OFFER = /(subscri|sign ?in|log ?in|membership|free trial|[$€£₹]\s?\d|(per|a|\/) ?(month|year)|create (a|your) (free )?account)/i;
    const longText = el => [...el.querySelectorAll('p')].filter(p => p.textContent.trim().length > 200).length;
    // An offer to pay for access, not for a newsletter: used only when much of the article is hidden
    const SELLS_ACCESS = text => /subscri|membership|premium|free trial/i.test(text) && /[$€£₹]\s?\d|(per|a|\/) ?(week|month|year|wk|mo|yr)\b|(full|unlimited) access/i.test(text) && !/newsletter|inbox|e-?mail/i.test(text);
    const PRICE = /[$€£₹]\s?\d/;
    function findOffers(matches) {
        const found = new Set();
        for (const el of document.querySelectorAll('h1,h2,h3,h4,h5,h6,p,div,span,strong,button,a,legend')) {
            const text = el.textContent.trim();
            if (text.length < 12 || text.length > 200 || !matches(text)) continue;
            if (el.closest('header, nav, footer, aside') || !seen(el)) continue;
            let box = el;
            while (box.parentElement && !/^(BODY|MAIN|ARTICLE)$/.test(box.parentElement.tagName) && box.parentElement.textContent.trim().length < 4000 && !longText(box.parentElement) && !box.parentElement.querySelector('h1')) box = box.parentElement;
            if (OFFER.test(box.textContent)) found.add(box);
        }
        return [...found].filter(b => ![...found].some(o => o !== b && o.contains(b)));
    }
    // The box around a "for subscribers" line, if it really sells this article. The box may not hold other paragraphs of the article,
    // and a newsletter's own Subscribe button doesn't count.
    function sellsThis() {
        const found = new Set();
        for (const el of document.querySelectorAll('h1,h2,h3,h4,h5,h6,p,div,span,strong,button,a,legend')) {
            const text = el.textContent.trim();
            if (text.length < 12 || text.length > 200 || !FOR_SUBSCRIBERS.test(text)) continue;
            if (el.closest('header, nav, footer, aside') || !seen(el)) continue;
            // A link or bold words inside a sentence are judged as the whole sentence
            const line = el.closest('h1,h2,h3,h4,h5,h6,p,li,blockquote') || el, said = line.textContent.trim();
            if (line.tagName === 'H1' || said.length > 200 || !(LABEL.test(said) || THIS_ARTICLE.test(said))) continue;
            for (let box = line; box && !/^(BODY|MAIN|ARTICLE)$/.test(box.tagName); box = box.parentElement) {
                if (box.textContent.trim().length > 4000 || longText(box) || box.querySelector('h1')) break;
                if ([...box.querySelectorAll('p')].filter(p => p !== line && p.textContent.trim().length > 20 && !OFFER.test(p.textContent)).length > 2) break;
                const press = [...box.querySelectorAll('button, a, [role="button"], input[type="submit"]')].some(b => b !== el && seen(b) && (b.textContent.trim() || b.value || '').length <= 40 && PRESS.test(b.textContent.trim() || b.value || ''));
                if (!press) continue;
                if (!/newsletter|inbox/i.test(box.textContent) || PRICE.test(box.textContent)) {
                    // Take the rest of the offer around it, as long as that adds nothing that reads like the article
                    const prose = b => [...b.querySelectorAll('p')].filter(p => p.textContent.trim().length > 20 && !OFFER.test(p.textContent)).length;
                    while (box.parentElement && !/^(BODY|MAIN|ARTICLE)$/.test(box.parentElement.tagName) && box.parentElement.textContent.trim().length < 1500 && !box.parentElement.querySelector('h1') && prose(box.parentElement) === prose(box)) box = box.parentElement;
                    found.add(box);
                }
                break;
            }
        }
        return [...found];
    }
    // Article text the reader can't see. On a labelled page that alone means a paywall; on any other, only beside an offer to pay for access,
    // so a folded-away section and a newsletter box don't count.
    const hiddenText = [...document.querySelectorAll('article p, main p, [class*="article" i] p, [class*="paywall" i] p')].filter(p => !seen(p)).reduce((n, p) => n + p.textContent.trim().length, 0);
    let offers = findOffers(text => LOCKED.test(text) || (labelledPaid && LOCKED_IF_PAID.test(text)) || ((labelledPaid || hiddenText > 600) && LOCKED_MORE.test(text)));
    const offerFrame = labelledPaid && [...document.querySelectorAll('iframe')].some(f => /piano\.io|tinypass|zephr|poool|paywall|checkout/i.test(f.src) && f.getBoundingClientRect().height > 150);
    const selling = hiddenText > 600 && !labelledPaid && !offers.length ? findOffers(SELLS_ACCESS).filter(b => b.querySelector('button, a, input, iframe, [role="button"]')) : [];
    offers = [...offers, ...selling, ...sellsThis()];
    const paywalled = offers.length > 0 || offerFrame || (hiddenText > 600 && labelledPaid);

    const live = document.documentElement;
    const copy = live.cloneNode(true);
    const liveAll = live.getElementsByTagName('*'), copyAll = copy.getElementsByTagName('*');
    const drop = [];
    for (let i = 0; i < liveAll.length; i++) {
        const a = liveAll[i], b = copyAll[i];
        if (paywalled && (offers.includes(a) || (document.body.contains(a) && !/^(SCRIPT|STYLE|IMG|SOURCE|NOSCRIPT|TEMPLATE|BR)$/.test(a.tagName) && (getComputedStyle(a).display === 'none' || getComputedStyle(a).visibility === 'hidden')))) { drop.push(b); continue; }
        if (a.tagName === 'IMG') {
            const loaded = a.complete && a.naturalWidth > 2 && !isBlank(a.currentSrc) ? a.currentSrc : '';
            const sources = a.parentElement?.tagName === 'PICTURE' ? [...a.parentElement.querySelectorAll('source')] : [];
            const picture = sources.map(s => lazyAddress(s) || fromSrcset(s.getAttribute('srcset'))).find(Boolean) || '';
            let url = lazyAddress(a) || fromSrcset(a.getAttribute('srcset')) || loaded || picture || (isBlank(a.getAttribute('src')) ? '' : a.src);
            const backup = fromNoscript(a);
            if (backup) { url ||= backup.url; drop.push(copyAll[Array.prototype.indexOf.call(liveAll, backup.node)]); }
            const width = Math.round(a.getBoundingClientRect().width) || a.naturalWidth || 0;
            for (const { name } of [...b.attributes]) if (!/^(alt|title|class|id|width|height)$/.test(name)) b.removeAttribute(name);
            const trackingDot = a.complete && a.naturalWidth > 0 && a.naturalWidth <= 2 && !lazyAddress(a) && !backup;
            if (url && !trackingDot) b.setAttribute('src', /^data:/i.test(url) ? url : abs(url));
            else drop.push(b);
            b.setAttribute('data-saver-width', width);
        } else if (a.tagName === 'SOURCE' && a.parentElement?.tagName === 'PICTURE') drop.push(b);
        else if (a.tagName === 'A' && a.hasAttribute('href')) {
            const h = a.getAttribute('href').trim();
            if (!h.startsWith('#')) b.setAttribute('href', abs(h));
        } else if (a.tagName === 'IFRAME' && a.src) b.setAttribute('src', a.src);
        else if (/^(SCRIPT|STYLE|TEMPLATE)$/.test(a.tagName)) {
            // Scripts go, except the page's own title/author/date data and formulas
            if (!/^(application\/ld\+json|math\/)/i.test(a.type || '')) drop.push(b);
        } else if (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox') drop.push(b);
    }
    drop.forEach(n => n?.remove());
    return {
        url: location.href,
        canonical: document.querySelector('link[rel="canonical"]')?.href || '',
        title: document.title,
        paywalled,
        html: '<!doctype html>' + copy.outerHTML,
    };
})();
