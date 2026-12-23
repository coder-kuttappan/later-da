// Taking paragraphs out of an article, and putting them back exactly where they were.
// A removed piece is kept by the extension, not in the file, with the lines around it so it can find its way home.
const blank = l => !l.trim();
const plain = l => l.replace(/==/g, ''); // a neighbour may have been highlighted since
const AROUND = 6;

// The article as it was before anything was taken out: each line, and which removed piece it came from
export function rebuild(text, pieces) {
    const all = text.split('\n').map(l => ({ l }));
    for (const piece of [...pieces].reverse()) all.splice(placeOf(all.map(x => x.l).join('\n'), piece), 0, ...piece.lines.map(l => ({ l, id: piece.id })));
    return all;
}
// ranges: [[from, to]] in lines. earlier: what's already out. Returns the new text and the pieces taken out.
export function removeLines(text, ranges, earlier = []) {
    const lines = text.split('\n');
    const merged = [];
    for (const [from, to] of [...ranges].sort((a, b) => a[0] - b[0])) {
        const last = merged.at(-1);
        if (last && lines.slice(last[1], from).every(blank)) last[1] = Math.max(last[1], to);
        else merged.push([from, to]);
    }
    // Neighbours are noted from the whole article, so two removed side by side know which came first
    const all = rebuild(text, earlier), mine = all.filter(x => x.id === undefined);
    const pieces = [], cut = new Set();
    for (let i = merged.length - 1; i >= 0; i--) {
        let [from, to] = merged[i];
        while (to > from && blank(lines[to - 1])) to--;
        // Take the gap after it too, but only if there's still a gap before, so two blocks never run together
        if (from === 0 || blank(lines[from - 1])) while (to < lines.length - 1 && blank(lines[to])) to++;
        const start = all.indexOf(mine[from]), end = all.indexOf(mine[to - 1]) + 1;
        let q = start - 1; while (q >= 0 && blank(all[q].l)) q--;
        pieces.unshift({
            lines: lines.slice(from, to), at: from, gap: start - q - 1,
            before: all.slice(0, start).map(x => x.l).filter(l => !blank(l)).slice(-AROUND).reverse(),
            after: all.slice(end).map(x => x.l).filter(l => !blank(l)).slice(0, AROUND),
        });
        for (let n = from; n < to; n++) cut.add(n);
    }
    return { text: lines.filter((_, n) => !cut.has(n)).join('\n'), pieces };
}
// The line a piece goes back in front of
export function placeOf(text, piece) {
    const lines = text.split('\n');
    const nearest = anchor => lines.map((l, i) => plain(l) === plain(anchor) ? i : -1).filter(i => i >= 0).sort((a, b) => Math.abs(a - piece.at) - Math.abs(b - piece.at))[0];
    for (const [n, anchor] of piece.before.entries()) {
        const i = nearest(anchor);
        if (i === undefined) continue;
        let at = i + 1;
        for (let gap = n ? Infinity : piece.gap; gap > 0 && at < lines.length && blank(lines[at]); gap--) at++;
        return at;
    }
    for (const anchor of piece.after) { const i = nearest(anchor); if (i !== undefined) return i; }
    return lines.length;
}
export function restore(text, piece) {
    const lines = text.split('\n');
    lines.splice(placeOf(text, piece), 0, ...piece.lines);
    return lines.join('\n');
}
