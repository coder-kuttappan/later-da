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
    const filled = lines.map((l, i) => i).filter(i => !blank(lines[i]));
    // How many remembered neighbours sit around a spot, in order. Some of them may be out too, so gaps are allowed.
    const common = (want, have) => {
        let row = Array(have.length + 1).fill(0);
        for (const w of want) { const next = [0]; have.forEach((h, j) => next.push(plain(w) === plain(lines[h]) ? row[j] + 1 : Math.max(row[j + 1], next[j]))); row = next; }
        return row[have.length];
    };
    const fit = at => common(piece.before, filled.filter(i => i < at).slice(-AROUND - 2).reverse()) + common(piece.after, filled.filter(i => i >= at).slice(0, AROUND + 2));
    // Every spot a neighbour points to. A line like "---" can appear many times, but the lines around the right spot can't.
    const spots = new Set();
    for (const [n, anchor] of piece.before.entries()) lines.forEach((l, i) => {
        if (plain(l) !== plain(anchor)) return;
        // The nearest neighbour knows the gap after it. Past a missing one, any spot in the gap will do; nearness decides.
        let at = i + 1;
        if (!n) for (let gap = piece.gap; gap > 0 && at < lines.length && blank(lines[at]); gap--) at++;
        spots.add(at);
        if (n) while (at < lines.length && blank(lines[at])) spots.add(++at);
    });
    for (const anchor of piece.after) lines.forEach((l, i) => { if (plain(l) === plain(anchor)) spots.add(i); });
    // Then the spot with the same gap above it as before, then the nearest
    const gapMiss = at => { let q = at - 1; while (q >= 0 && blank(lines[q])) q--; return Math.abs(at - q - 1 - piece.gap); };
    const best = [...spots].map(at => ({ at, fit: fit(at), miss: gapMiss(at) })).sort((a, b) => b.fit - a.fit || a.miss - b.miss || Math.abs(a.at - piece.at) - Math.abs(b.at - piece.at))[0];
    return best ? best.at : lines.length;
}
export function restore(text, piece) {
    const lines = text.split('\n');
    lines.splice(placeOf(text, piece), 0, ...piece.lines);
    return lines.join('\n');
}
