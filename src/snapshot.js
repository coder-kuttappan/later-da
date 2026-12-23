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

    const live = document.documentElement;
    const copy = live.cloneNode(true);
    const liveAll = live.getElementsByTagName('*'), copyAll = copy.getElementsByTagName('*');
    const drop = [];
    for (let i = 0; i < liveAll.length; i++) {
        const a = liveAll[i], b = copyAll[i];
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
        html: '<!doctype html>' + copy.outerHTML,
    };
})();
