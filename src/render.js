// Turns Markdown into a page. Used by the reader, web page files and the phone copy. Nothing in a file can run.
import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import mark from 'markdown-it-mark';
import { sanitize } from './clean.js';

const md = new MarkdownIt({ html: false, linkify: false, typographer: false, breaks: true }).use(footnote).use(mark);
// Line breaks inside table cells are written as <br>, the one bit of HTML that's understood
md.inline.ruler.before('autolink', 'br', (state, silent) => {
    const m = /^<br\s*\/?>/i.exec(state.src.slice(state.pos, state.pos + 8));
    if (!m) return false;
    if (!silent) state.push('hardbreak', 'br', 0);
    state.pos += m[0].length;
    return true;
});
// Note which lines of the file each paragraph came from, so a highlight can find its way back
md.core.ruler.push('lines', state => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (!/^(paragraph|heading)_open$/.test(t.type) || !t.map) continue;
        if (t.hidden) { t.hidden = false; t.tag = 'span'; for (let j = i + 1; j < tokens.length; j++) if (tokens[j].type === 'paragraph_close' && tokens[j].level === t.level) { tokens[j].hidden = false; tokens[j].tag = 'span'; break; } }
        t.attrSet('data-from', String(t.map[0])); t.attrSet('data-to', String(t.map[1]));
    }
});

const unquote = v => { v = v.trim(); if (/^".*"$/.test(v)) try { return JSON.parse(v); } catch { /* as it is */ } return v.replace(/^(['"])(.*)\1$/, '$2'); };
const plainLinks = s => s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');

// The details at the top of a file: this extension's kind, or the kind Readwise wrote
export function readDetails(text, name = '') {
    const lines = text.split('\n').map(l => l.replace(/\r$/, ''));
    const d = { title: '', author: '', published: '', source: '', captured: '', paywalled: false };
    let start = 0;
    if (lines[0] === '---') {
        const end = lines.indexOf('---', 1);
        if (end > 0) {
            for (const l of lines.slice(1, end)) { const m = l.match(/^(title|author|published|source|captured):\s*(.+)$/); if (m) d[m[1]] = unquote(m[2]); }
            d.paywalled = lines.slice(1, end).includes('paywalled: true');
            start = end + 1;
        }
    }
    let i = start; while (i < lines.length && !lines[i].trim()) i++;
    if (/^# /.test(lines[i] || '')) { d.title ||= plainLinks(lines[i].slice(2)).replace(/\\(.)/g, '$1').trim(); start = i + 1; }
    const meta = lines.findIndex((l, n) => n < start + 12 && l === '## Metadata');
    if (meta >= 0) {
        let n = meta + 1;
        for (; n < lines.length && !/^## /.test(lines[n]); n++) {
            const m = lines[n].match(/^- (Author|Full Title|URL):\s*(.+)$/);
            if (m) d[{ Author: 'author', 'Full Title': 'title', URL: 'source' }[m[1]]] = plainLinks(m[2]).trim();
        }
        start = /^## Full Document/.test(lines[n] || '') ? n + 1 : n;
    }
    d.title ||= name.replace(/\.(md|html)$/i, '');
    return { ...d, start };
}

// Returns the details and an inert body. Pictures become <img data-local> or <img data-remote>, with nothing loaded yet.
export function renderFile(text, name) {
    const details = readDetails(text, name);
    // Blank lines stand in for the details, so line numbers still match the file
    const lines = text.split('\n').map((l, i) => i < details.start ? '' : l);
    const doc = new DOMParser().parseFromString(md.render(lines.join('\n')), 'text/html');
    const pictures = [];
    for (const img of doc.querySelectorAll('img')) { pictures.push(img.getAttribute('src') || ''); img.setAttribute('src', `https://picture.invalid/${pictures.length - 1}`); }
    sanitize(doc.body, /^data-(from|to)$/);
    for (const img of [...doc.querySelectorAll('img')]) {
        const src = pictures[+img.getAttribute('src').split('/').pop()];
        img.removeAttribute('src');
        if (/^https?:/i.test(src)) img.setAttribute('data-remote', src);
        else if (!/^[a-z][a-z\d+.-]*:|^\/|(^|\/)\.\.(\/|$)/i.test(src)) { try { img.setAttribute('data-local', decodeURIComponent(src)); } catch { img.remove(); } }
        else img.remove();
    }
    for (const p of doc.querySelectorAll('blockquote > p:first-child')) {
        const t = p.firstChild, m = t?.nodeType === 3 && t.data.match(/^\[!([\w-]+)\]\s*/);
        if (m) { t.data = t.data.slice(m[0].length); p.removeAttribute('data-from'); const b = doc.createElement('strong'); b.textContent = m[1][0].toUpperCase() + m[1].slice(1); p.prepend(b, t.data.trim() ? ': ' : ''); p.parentElement.className = 'callout'; }
    }
    return { details, body: doc.body };
}
export async function localPicture(folder, path) {
    let dir = folder; const parts = path.split('/').filter(p => p && p !== '.');
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
    const file = await (await dir.getFileHandle(parts.at(-1))).getFile();
    const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml' }[path.split('.').pop().toLowerCase()];
    if (!type) throw new Error('not a picture');
    return new Blob([file], { type });
}
