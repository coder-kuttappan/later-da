// Decides which HTML survives, for saved pages and for files shown in the reader.
const OK_TAGS = new Set(('A ABBR ARTICLE ASIDE B BLOCKQUOTE BR CAPTION CITE CODE COL COLGROUP DD DEL DETAILS DIV DL DT EM FIGCAPTION FIGURE '
    + 'FOOTER H1 H2 H3 H4 H5 H6 HEADER HR I IMG INS KBD LI MAIN MARK MATH OL P PRE Q S SAMP SECTION SMALL SPAN STRIKE STRONG SUB SUMMARY SUP '
    + 'TABLE TBODY TD TFOOT TH THEAD TIME TR U UL VAR').split(' '));
const REMOVE = 'script,style,template,noscript,object,embed,applet,form,button,input:not([type=checkbox]),select,textarea,link,meta,base,frame,frameset,dialog,canvas,svg,audio,video';
const OK_ATTRS = { A: ['href'], IMG: ['src', 'alt'], OL: ['start'], TD: ['colspan', 'rowspan'], TH: ['colspan', 'rowspan'], TIME: ['datetime'] };

// Strict allowlist. Whatever the page was up to, only these tags and attributes survive.
export function sanitize(root, keepAttribute = null) {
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
                || (name === 'id' && /^fn(ref)?[:\d]|^footnotes$/.test(value))
                || keepAttribute?.test(name)
                || (tag === 'CODE' && name === 'data-lang') || (tag === 'DIV' && name.startsWith('data-callout'));
            if (!keep) el.removeAttribute(name);
        }
        if (tag === 'A' && !/^(https?:|mailto:|tel:|#)/i.test(el.getAttribute('href') || '')) el.removeAttribute('href');
        if (tag === 'IMG' && !/^(https?:\/\/|data:image\/(png|jpe?g|gif|webp|avif);base64,)/i.test(el.getAttribute('src') || '')) el.remove();
    }
    return root;
}
