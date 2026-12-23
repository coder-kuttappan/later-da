// Writes highlights into Markdown as ==text==. It only edits when it can match what's on screen to the file, letter for letter.
import { renderFile } from './render.js';

const letters = s => s.replace(/\s+/g, '');
const NOT_TEXT = 'sup.footnote-ref, sup[id^="fnref"], a[href^="#fnref"]';

// The words on screen, without footnote numbers
export function textNodes(block) {
    const out = [], walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) if (!isMark(n, block)) out.push(n);
    return out;
}
function isMark(node, block) {
    const sup = node.parentElement?.closest('sup, a');
    if (!sup || !block.contains(sup)) return false;
    return !!node.parentElement.closest('a[href^="#fn"]') || sup.matches(NOT_TEXT);
}
const entity = s => new DOMParser().parseFromString(s, 'text/html').documentElement.textContent;

// Reads one block of Markdown into its visible letters, each with its place in the file, and the formatting around them
function scan(src) {
    const chars = [], spans = [], open = [];
    const put = (text, from, to) => { for (const c of text) if (/\S/.test(c)) for (const unit of c.split('')) chars.push({ unit, from, to }); };
    // Formatting that never closed is just text, so put it back where it was
    const giveBack = list => { for (const o of [...list].reverse()) { const at = chars.findIndex(c => c.from >= o.b); chars.splice(at < 0 ? chars.length : at, 0, ...o.type.split('').map((unit, n) => ({ unit, from: o.a + n, to: o.a + n + 1 }))); } };
    const closeAt = at => { const o = open[at]; giveBack(open.splice(at).slice(1)); return o; };
    let i = 0, lineStart = true, first = true;
    while (i < src.length) {
        if (lineStart) {
            i += src.slice(i).match(first ? /^[\s>]*(?:(?:[-+*]|\d+[.)])\s+)*(?:#{1,6}\s+)?/ : /^[\s>]*/)[0].length;
            lineStart = first = false; continue;
        }
        const rest = src.slice(i); let m;
        if (rest[0] === '\n') { lineStart = true; i++; continue; }
        if ((m = rest.match(/^\\([!-/:-@[-`{-~])/))) { put(m[1], i, i + 2); i += 2; continue; }
        if ((m = rest.match(/^&(?:#\d+|#x[\da-f]+|\w+);/i))) { put(entity(m[0]), i, i + m[0].length); i += m[0].length; continue; }
        if ((m = rest.match(/^<br\s*\/?>/i)) || (m = rest.match(/^\[\^[^\]]+\]/)) || (m = rest.match(/^!\[(?:\\.|[^\]\\])*\]\([^)]*\)/))) { i += m[0].length; continue; }
        if ((m = rest.match(/^(`+)([\s\S]*?[^`])\1(?!`)/))) {
            const from = i + m[1].length;
            [...m[2]].reduce((p, c) => { put(c, p, p + c.length); return p + c.length; }, from);
            spans.push({ type: 'code', a: i, b: from, c: from + m[2].length, d: i + m[0].length }); i += m[0].length; continue;
        }
        if (rest[0] === '[') { open.push({ type: '[', a: i, b: i + 1 }); i++; continue; }
        if (rest[0] === ']' && (m = rest.match(/^\]\((?:<[^>]*>|[^\s()]*(?:\([^\s()]*\)[^\s()]*)*)(?:\s+"[^"]*")?\)/))) {
            const at = open.findLastIndex(o => o.type === '[');
            if (at >= 0) { const o = closeAt(at); spans.push({ type: 'link', a: o.a, b: o.b, c: i, d: i + m[0].length }); i += m[0].length; continue; }
        }
        if (rest[0] === ']') { const at = open.findLastIndex(o => o.type === '['); if (at >= 0) giveBack(open.splice(at, 1)); }
        // In ***both***, the inner one closes first
        if ((m = open.at(-1)?.type === '*' && /^\*\*\*/.test(rest) ? ['*', '*'] : rest.match(/^(\*\*|\*|__|_|~~|==)/))) {
            const type = m[1], prev = src[i - 1] || ' ', next = src[i + type.length] || ' ';
            const inWord = type[0] === '_' && /[\p{L}\p{N}]/u.test(prev) && /[\p{L}\p{N}]/u.test(next);
            const at = open.findLastIndex(o => o.type === type);
            if (!inWord && at >= 0 && /\S/.test(prev)) { const o = closeAt(at); spans.push({ type: type === '==' ? 'mark' : 'style', a: o.a, b: o.b, c: i, d: i + type.length }); i += type.length; continue; }
            if (!inWord && /\S/.test(next)) { open.push({ type, a: i, b: i + type.length }); i += type.length; continue; }
        }
        const c = String.fromCodePoint(rest.codePointAt(0));
        put(c, i, i + c.length); i += c.length;
    }
    giveBack(open);
    return { chars, spans };
}

function blockRange(text, block) {
    const from = +block.dataset.from, to = +block.dataset.to, lines = text.split('\n');
    const start = lines.slice(0, from).reduce((n, l) => n + l.length + 1, 0);
    return [start, start + lines.slice(from, to).join('\n').length];
}
// A block's source, or null if it doesn't match the screen exactly
function locate(text, block) {
    const [start, end] = blockRange(text, block), { chars, spans } = scan(text.slice(start, end));
    return chars.map(c => c.unit).join('') === letters(textNodes(block).map(n => n.data).join('')) ? { start, end, chars, spans } : null;
}
export const canHighlight = (text, block) => !!locate(text, block);
const wholeText = (text, name) => letters(renderFile(text, name).body.textContent);

// pieces: [{ block, from, to }], counted in visible letters. Returns the new file text, or null when unsure.
export function addHighlight(text, name, pieces) {
    let out = text;
    for (const { block, from, to } of [...pieces].sort((a, b) => b.block.dataset.from - a.block.dataset.from)) {
        const at = locate(out, block);
        if (!at || from >= to || to > at.chars.length) return null;
        let s = at.chars[from].from, e = at.chars[to - 1].to; const eaten = new Set();
        for (let again = true; again;) {
            again = false;
            for (const p of at.spans) {
                let [ns, ne] = [s, e];
                if (p.type === 'mark') { if (s <= p.d && e >= p.a) { eaten.add(p); ns = Math.min(s, p.a); ne = Math.max(e, p.d); } }
                else if (s < p.d && e > p.a && (p.type === 'code' || !(s >= p.b && e <= p.c))) { ns = Math.min(s, p.a); ne = Math.max(e, p.d); }
                if (ns !== s || ne !== e) { [s, e] = [ns, ne]; again = true; }
            }
        }
        const src = out.slice(at.start, at.end); let inside = '';
        for (let i = s; i < e;) { const p = [...eaten].find(p => p.a === i || p.c === i); if (p) { i = p.a === i ? p.b : p.d; continue; } inside += src[i++]; }
        out = out.slice(0, at.start) + src.slice(0, s) + '==' + inside + '==' + src.slice(e) + out.slice(at.end);
        // Read it back: the same words, and the chosen ones now highlighted
        const again2 = [...renderFile(out, name).body.querySelectorAll(`[data-from="${block.dataset.from}"]`)].find(b => b.dataset.to === block.dataset.to);
        const wanted = at.chars.slice(from, to).map(c => c.unit).join('');
        if (!again2 || !letters(textNodesOf(again2, 'mark')).includes(wanted)) return null;
    }
    return wholeText(out, name) === wholeText(text, name) ? out : null;
}
const textNodesOf = (block, tag) => textNodes(block).filter(n => n.parentElement.closest(tag)).map(n => n.data).join('');

export function removeHighlight(text, name, block, index) {
    const at = locate(text, block);
    const p = at?.spans.filter(x => x.type === 'mark').sort((a, b) => a.a - b.a)[index];
    if (!p) return null;
    const src = text.slice(at.start, at.end);
    const out = text.slice(0, at.start) + src.slice(0, p.a) + src.slice(p.b, p.c) + src.slice(p.d) + text.slice(at.end);
    return wholeText(out, name) === wholeText(text, name) ? out : null;
}

// Works out which letters of which blocks are selected
export function selectedPieces(range, article) {
    const pieces = []; let refused = false;
    for (const block of article.querySelectorAll('[data-from]')) {
        if (!range.intersectsNode(block)) continue;
        let count = 0, from = -1, to = -1;
        for (const node of textNodes(block)) {
            const touches = range.intersectsNode(node);
            const a = touches ? (node === range.startContainer ? range.startOffset : 0) : 0;
            const b = touches ? (node === range.endContainer ? range.endOffset : node.length) : 0;
            const picked = letters(node.data.slice(a, b)).length;
            if (picked) { if (from < 0) from = count + letters(node.data.slice(0, a)).length; to = count + letters(node.data.slice(0, b)).length; }
            count += letters(node.data).length;
        }
        if (from >= 0) pieces.push({ block, from, to });
    }
    for (const n of article.querySelectorAll('pre, table')) if (range.intersectsNode(n)) refused = true;
    return { pieces, refused };
}
