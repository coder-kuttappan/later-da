import { getSetting, putSetting, changeSetting, getArticle, getFormat } from './db.js';
import { currentFolder, canUse, finishWaiting, tidyOldPictures } from './core.js';
import { readArticle, writeArticle, isPage } from './files.js';
import { pageDetails } from './webpage.js';
import { renderFile, readDetails, localPicture } from './render.js';
import { addHighlight, removeHighlight, selectedPieces, textNodes } from './highlight.js';
import { removeLines, restore, placeOf, rebuild } from './cleanup.js';
import { onePage, refreshPhoneCopy, catchUpPhone } from './phone.js';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
const SITES = { origins: ['https://*/*', 'http://*/*'] };
let folder, folderId, items = [], state = {}, tab = 'unread', open = null, urls = [], showRemote = false;

const site = s => { try { return new URL(s).hostname.replace(/^www\./, ''); } catch { return ''; } };
// Changes only this article's entry, because another reader tab may have changed others
async function remember(name, what) {
    state[name] = { ...state[name], ...what };
    await changeSetting(`reading:${folderId}`, all => ({ ...all, [name]: { ...all?.[name], ...what } }));
}
function message(title, text, ...buttons) {
    show('list', false); show('article', false); show('message');
    $('message-title').textContent = title; $('message-text').textContent = text;
    $('message-buttons').replaceChildren(...buttons.map(([label, act], i) => { const b = el('button', label, i ? 'big' : 'big main'); b.onclick = act; return b; }));
}
let toastTimer;
function toast(text, label, act) {
    $('toast').textContent = text;
    if (label) { const b = el('button', label, 'text-btn'); b.onclick = () => { show('toast', false); act(); }; $('toast').append(' ', b); }
    show('toast'); clearTimeout(toastTimer); toastTimer = setTimeout(() => show('toast', false), label ? 9000 : 4500);
}

// ---- The list
async function loadList() {
    state = await getSetting(`reading:${folderId}`) || {};
    const handles = [];
    for await (const [name, h] of folder.entries()) if (h.kind === 'file' && /\.(md|html)$/i.test(name) && !name.startsWith('.')) handles.push([name, h]);
    const found = []; let next = 0;
    await Promise.all(Array.from({ length: 16 }, async () => {
        while (next < handles.length) {
            const [name, h] = handles[next++];
            try {
                const file = await h.getFile(), d = isPage(name) ? pageDetails(await file.slice(0, 16000).text()) : readDetails(await file.slice(0, 4000).text(), name);
                // Any other web page in the folder isn't ours to list
                if (d) found.push({ name, ...d, when: file.lastModified, minutes: Math.max(1, Math.round((d.size || file.size) / 1400)), mine: !!(d.captured && d.source) });
            } catch { /* moved while we were looking */ }
        }
    }));
    items = found.sort((a, b) => (b.captured || '').localeCompare(a.captured || '') || b.when - a.when);
}
const inTab = (i, t) => t === 'unread' ? i.mine && !state[i.name]?.read : t === 'read' ? !!state[i.name]?.read : true;
function drawList() {
    for (const b of document.querySelectorAll('[data-tab]')) {
        b.setAttribute('aria-pressed', b.dataset.tab === tab);
        b.querySelector('span').textContent = items.filter(i => inTab(i, b.dataset.tab)).length;
    }
    const q = $('search').value.trim().toLowerCase();
    const found = items.filter(i => inTab(i, tab) && (!q || `${i.title} ${i.author} ${i.source}`.toLowerCase().includes(q)));
    $('rows').replaceChildren(...found.map(i => {
        const li = el('li'), a = el('a'); a.href = `#${encodeURIComponent(i.name)}`;
        a.append(el('strong', i.title), el('span', [i.paywalled && 'Paywalled, part saved', i.author, site(i.source), `${i.minutes} min`].filter(Boolean).join(' · '), 'soft'));
        li.append(a); return li;
    }));
    // Five or more waiting, and he has a question
    show('nag', tab === 'unread' && !q && found.length >= 5);
    const empty = q ? 'Nothing matches that.' : { unread: items.some(i => i.mine) ? 'Nothing left to read. Suspicious.' : 'Nothing here yet. Open an article and press the button. I\'ll keep it warm.', read: 'Nothing marked as read yet. No judgement.', all: 'This folder has no articles yet.' }[tab];
    show('empty', !found.length); if (!found.length) $('remark').textContent = empty;
}

// ---- One article
async function openArticle(name) {
    const article = await readArticle(folder, name).catch(() => null);
    if (!article) return message('That file isn\'t in the folder any more', 'It may have been moved, renamed or deleted.', ['Back to the list', () => { location.hash = ''; }]);
    open = { name, ...article }; showRemote = false; showRemoved = false;
    open.removed = await getSetting(removedKey()) || [];
    await draw(); show('message', false); show('list', false); show('article');
    scrollTo(0, (state[name]?.at || 0) * (document.documentElement.scrollHeight - innerHeight));
}
async function draw() {
    urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
    const { details: d, body } = renderFile(open.text, open.name);
    open.details = d; document.title = `${d.title} - Later, da`;
    $('title').textContent = d.title;
    const by = [d.author, d.published].filter(Boolean).map(t => document.createTextNode(`${t} · `));
    const link = el('a', site(d.source)); if (/^https?:/i.test(d.source)) { link.href = d.source; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
    $('by').replaceChildren(...by, link);
    const text = $('text'); text.replaceChildren(...[...body.childNodes].map(n => document.importNode(n, true)));
    for (const a of text.querySelectorAll('a[href]')) if (!a.getAttribute('href').startsWith('#')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    for (const t of text.querySelectorAll('table')) { const w = el('div', '', 'wide'); t.replaceWith(w); w.append(t); }
    text.querySelectorAll('mark').forEach(m => { m.tabIndex = 0; });
    hidePen();
    if (showRemoved) drawRemoved(text);
    const away = await loadPictures(text);
    show('removed', open.removed.length > 0);
    $('removed-text').textContent = `You deleted ${open.removed.length === 1 ? 'one part' : `${open.removed.length} parts`}.`;
    $('show-removed').textContent = showRemoved ? 'Hide them' : 'Show what was deleted';
    show('remote', away > 0); $('remote-text').textContent = `${away === 1 ? 'One picture is' : `${away} pictures are`} still on the original website. Loading ${away === 1 ? 'it' : 'them'} contacts that site.`;
    $('done').textContent = state[open.name]?.read ? 'Move back to To read' : 'Mark as read';
}
async function loadPictures(root) {
    let away = 0;
    await Promise.all([...root.querySelectorAll('img')].map(async img => {
        if (img.dataset.local) {
            try {
                const data = open.pictures?.[img.dataset.local] || open.removed.map(p => p.pictures?.[img.dataset.local]).find(Boolean);
                if (open.pictures && !data) throw 0;
                const u = URL.createObjectURL(data ? await (await fetch(data)).blob() : await localPicture(folder, img.dataset.local)); urls.push(u); img.src = u;
                await img.decode().catch(() => {});
            }
            catch { img.replaceWith(el('span', `[Missing picture${img.alt ? `: ${img.alt}` : ''}]`, 'soft')); }
        } else if (showRemote) { img.referrerPolicy = 'no-referrer'; img.src = img.dataset.remote; }
        else { away++; img.replaceWith(el('span', `[Picture on ${site(img.dataset.remote)}]`, 'soft')); }
    }));
    return away;
}

// ---- Taking parts out, and bringing them back
let showRemoved = false;
const removedKey = () => `removed:${folderId}:${open.name}`;
// Each removed part, faded, where it came from
function drawRemoved(text) {
    const order = rebuild(open.text, open.removed).map(x => x.id);
    for (const piece of [...open.removed].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))) {
        const at = placeOf(open.text, piece);
        const next = [...text.querySelectorAll('[data-from]')].find(b => !b.closest('.ghost') && +b.dataset.from >= at);
        const inList = next?.closest('li');
        const ghost = el(inList ? 'li' : 'div', '', 'ghost');
        const body = renderFile(piece.lines.join('\n'), 'removed.md').body;
        ghost.append(...[...body.childNodes].map(n => document.importNode(n, true)));
        ghost.querySelectorAll('[data-from]').forEach(e => { e.removeAttribute('data-from'); e.removeAttribute('data-to'); });
        const back = el('button', 'Bring back', 'big'); back.onclick = () => bringBack([piece.id]); ghost.append(back);
        if (inList) inList.before(ghost);
        else { let top = next; while (top && top.parentElement !== text) top = top.parentElement; top ? top.before(ghost) : text.append(ghost); }
    }
}
async function removeBlocks(blocks) {
    const batch = crypto.randomUUID(); let taken;
    const done = await change(t => {
        const result = removeLines(t, blocks.map(b => [+b.dataset.from, +b.dataset.to]), open.removed);
        taken = result.pieces.map(p => {
            const used = [...renderFile(p.lines.join('\n'), 'removed.md').body.querySelectorAll('img[data-local]')].map(i => i.dataset.local);
            return { ...p, id: crypto.randomUUID(), batch, pictures: Object.fromEntries(used.filter(u => open.pictures?.[u]).map(u => [u, open.pictures[u]])) };
        });
        return result.text;
    }, 'I couldn\'t take that out, so I left it alone.', async () => { open.removed = [...open.removed, ...taken]; }, async () => {
        // The deleted part is kept before the file loses it, so Chrome closing or storage failing midway can't lose it for good
        const was = open.removed;
        await putSetting(removedKey(), [...was, ...taken]);
        return () => putSetting(removedKey(), was);
    });
    if (done) toast('Deleted.', 'Undo', () => bringBack(taken.map(p => p.id)));
}
async function bringBack(ids) {
    const back = open.removed.filter(p => ids.includes(p.id));
    if (!back.length) return;
    await change(t => {
        for (const p of back) if (open.pictures) Object.assign(open.pictures, p.pictures);
        return back.reduce((text, p) => restore(text, p), t);
    }, 'I couldn\'t put that back.', async () => { open.removed = open.removed.filter(p => !ids.includes(p.id)); await putSetting(removedKey(), open.removed); });
}

// first: run before the file is written; what it returns is run if the file isn't written after all
async function change(make, refusal, after, first) {
    hidePen();
    const keep = scrollY; let done = false;
    await navigator.locks.request('article-files', async () => {
        // Another tab may have deleted or brought back something since this one last looked
        open.removed = await getSetting(removedKey()) || [];
        const now = await readArticle(folder, open.name);
        if (now?.raw !== open.raw) { if (!now) return toast('That file has gone from the folder.'); Object.assign(open, now); await draw(); scrollTo(0, keep); return toast('This file was changed somewhere else, so I\'ve loaded the new version. Try again.'); }
        const next = make(open.text);
        if (!next) return toast(refusal);
        const undo = await first?.();
        let written;
        try { written = await writeArticle(folder, open.name, open, next); } catch (e) { await undo?.(); throw e; }
        if (!written) { await undo?.(); return toast('This web page was changed outside Later, da, so I left it alone.'); }
        Object.assign(open, written);
        await after?.(); await draw(); scrollTo(0, keep);
        done = true;
        refreshPhoneCopy(open.name).catch(() => {});
    }).catch(e => { console.warn(e); toast(`That didn't save. Chrome said: ${e.message}`); });
    return done;
}
let chosen = null, unmarking = null, active = null;
// What Delete would take, outlined while it's pointed at: whole paragraphs, however few words are selected
function preview(on) {
    for (const e of $('text').querySelectorAll('.doomed')) e.classList.remove('doomed');
    if (on) for (const b of active ? [active.block] : chosen?.blocks || []) (b.tagName === 'SPAN' ? b.closest('li') || b : b).classList.add('doomed');
}
for (const [event, on] of [['pointerenter', true], ['pointerleave', false], ['focus', true], ['blur', false]]) $('brush').addEventListener(event, () => preview(on));
function hidePen() { preview(false); show('pen', false); show('brush', false); show('grip-a', false); show('grip-b', false); unmarking = active = null; }
function placePen(r, label) {
    $('pen').textContent = label || ''; show('pen', !!label); show('brush');
    const wide = (label ? $('pen').offsetWidth + 16 : 0) + $('brush').offsetWidth;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - wide / 2), innerWidth - wide - 16);
    const top = (r.bottom + 70 < innerHeight ? r.bottom + 20 : Math.max(8, r.top - 66)) + scrollY;
    $('pen').style.left = `${left}px`; $('brush').style.left = `${left + wide - $('brush').offsetWidth}px`;
    $('pen').style.top = $('brush').style.top = `${top}px`;
}
const letterCount = s => s.replace(/\s+/g, '').length;
const blockOf = node => (node.nodeType === 1 ? node : node.parentElement)?.closest('#text [data-from]');
function checkSelection() {
    const s = getSelection();
    if (!open || !s.rangeCount || s.isCollapsed || !$('text').contains(s.getRangeAt(0).commonAncestorContainer)) return hidePen();
    const range = s.getRangeAt(0); chosen = selectedPieces(range, $('text'));
    // Pictures on their own have no words to select, but can still be removed
    chosen.blocks = [...chosen.pieces.map(p => p.block), ...[...$('text').querySelectorAll('[data-from]')].filter(b => b.querySelector('img') && !b.textContent.trim() && range.intersectsNode(b))];
    if (!chosen.blocks.length && !chosen.refused) return hidePen();
    hidePen(); placePen(range.getBoundingClientRect(), chosen.pieces.length || chosen.refused ? 'Highlight' : '');
}
document.addEventListener('mouseup', e => { if (!dragging && (!e.target.closest?.('#pen, #brush, .grip, mark') || !getSelection().isCollapsed)) setTimeout(checkSelection); });
document.addEventListener('keyup', e => { if (e.shiftKey || e.key === 'Shift') checkSelection(); });
for (const id of ['pen', 'brush']) $(id).addEventListener('mousedown', e => e.preventDefault());
const highlight = () => {
    if (!chosen || unmarking) return;
    if (chosen.refused) { hidePen(); return toast('Tables and code can\'t be highlighted yet.'); }
    const pieces = chosen.pieces; if (!pieces.length) return; getSelection().removeAllRanges();
    return change(t => addHighlight(t, open.name, pieces), 'I couldn\'t match that bit to the file for certain, so I left it alone. Try a slightly different selection.');
};
$('pen').onclick = () => unmarking ? unmark(unmarking) : highlight();
$('brush').onclick = () => {
    if (active) return removeBlocks([active.block]);
    if (chosen.refused) { hidePen(); return toast('Tables and code can\'t be deleted yet.'); }
    const blocks = chosen.blocks; getSelection().removeAllRanges();
    return removeBlocks(blocks);
};
document.addEventListener('keydown', e => { if (e.key === 'h' && !e.metaKey && !e.ctrlKey && !e.altKey && !$('pen').classList.contains('hidden')) { e.preventDefault(); highlight(); } });

// A highlight that's been clicked: a handle at each end, and buttons to take it off or take the paragraph out
function offerUnmark(m) {
    const block = blockOf(m); if (!block) return;
    hidePen(); unmarking = m; active = { block, mark: m, index: [...block.querySelectorAll('mark')].indexOf(m) };
    const rects = m.getClientRects(), first = rects[0], last = rects[rects.length - 1];
    for (const [id, x, r] of [['grip-a', first.left, first], ['grip-b', last.right, last]]) {
        show(id); const g = $(id);
        g.style.left = `${x}px`; g.style.top = `${r.top + scrollY}px`; g.style.height = `${r.height}px`;
    }
    placePen(m.getBoundingClientRect(), 'Unhighlight');
}
function unmark(m) {
    const { block, index } = active || {}; hidePen();
    if (!block) return;
    change(t => removeHighlight(t, open.name, block, index), 'I couldn\'t find that highlight in the file for certain, so I left it alone.');
}
// Where something sits in a paragraph, counted in characters of its words
function offsetIn(block, node, offset) {
    let n = 0;
    for (const t of textNodes(block)) { if (t === node) return n + offset; n += t.length; }
    return -1;
}
function pointIn(block, at) {
    for (const t of textNodes(block)) { if (at <= t.length) return [t, at]; at -= t.length; }
    const last = textNodes(block).at(-1); return [last, last.length];
}
let dragging = null;
for (const end of ['a', 'b']) $(`grip-${end}`).addEventListener('pointerdown', e => {
    if (!active) return;
    e.preventDefault();
    const { block, mark } = active, inside = textNodes(mark), words = textNodes(block).map(t => t.data).join('');
    const from = offsetIn(block, inside[0], 0), to = offsetIn(block, inside.at(-1), inside.at(-1).length);
    dragging = { end, block, mark, words, was: [from, to], now: [from, to] };
    mark.classList.add('dragging'); getSelection().setBaseAndExtent(...pointIn(block, from), ...pointIn(block, to));
    for (const id of ['pen', 'brush', 'grip-a', 'grip-b']) $(id).style.pointerEvents = 'none';
});
document.addEventListener('pointermove', e => {
    if (!dragging) return;
    const caret = document.caretRangeFromPoint(e.clientX, e.clientY);
    if (!caret || !dragging.block.contains(caret.startContainer)) return;
    let at = offsetIn(dragging.block, caret.startContainer, caret.startOffset);
    if (at < 0) return;
    // Whole words only, so a shaky hand still gets a clean edge
    const w = dragging.words;
    if (dragging.end === 'a') while (at > 0 && !/\s/.test(w[at - 1])) at--;
    else while (at < w.length && !/\s/.test(w[at])) at++;
    const [from, to] = dragging.now, next = dragging.end === 'a' ? [at, to] : [from, at];
    if (!w.slice(...next).trim() || next[0] >= next[1]) return;
    dragging.now = next;
    getSelection().setBaseAndExtent(...pointIn(dragging.block, next[0]), ...pointIn(dragging.block, next[1]));
    const g = $(`grip-${dragging.end}`), r = getSelection().getRangeAt(0).getClientRects(), edge = dragging.end === 'a' ? r[0] : r[r.length - 1];
    if (edge) { g.style.left = `${dragging.end === 'a' ? edge.left : edge.right}px`; g.style.top = `${edge.top + scrollY}px`; }
});
document.addEventListener('pointerup', async () => {
    if (!dragging) return;
    const { block, mark, words, was, now } = dragging, { index } = active;
    mark.classList.remove('dragging'); getSelection().removeAllRanges();
    for (const id of ['pen', 'brush', 'grip-a', 'grip-b']) $(id).style.pointerEvents = '';
    setTimeout(() => { dragging = null; });
    if (now[0] === was[0] && now[1] === was[1]) return offerUnmark(mark);
    const from = letterCount(words.slice(0, now[0])), to = letterCount(words.slice(0, now[1]));
    const done = await change(t => { const bare = removeHighlight(t, open.name, block, index); return bare && addHighlight(bare, open.name, [{ block, from, to }]); }, 'I couldn\'t move that highlight for certain, so I left it as it was.');
    if (done) reopen(block, from);
});
// After a redraw, picks up the highlight that covers this spot, so its handles stay
function reopen({ dataset }, letter) {
    const block = $('text').querySelector(`[data-from="${dataset.from}"][data-to="${dataset.to}"]`);
    const mark = [...block?.querySelectorAll('mark') || []].find(m => letterCount(textNodes(block).map(t => t.data).join('').slice(0, offsetIn(block, textNodes(m).at(-1), textNodes(m).at(-1).length))) > letter);
    if (mark) offerUnmark(mark);
}
$('text').addEventListener('click', e => {
    const note = e.target.closest('a[href^="#"]');
    if (note) { e.preventDefault(); document.getElementById(decodeURIComponent(note.getAttribute('href').slice(1)))?.scrollIntoView({ block: 'center' }); return; }
    const m = e.target.closest('mark'); if (m && e.detail < 2 && getSelection().isCollapsed && !e.target.closest('a, .ghost')) offerUnmark(m);
});
// Double-click highlights the whole paragraph
$('text').addEventListener('mousedown', e => { if (e.detail > 1) e.preventDefault(); });
$('text').addEventListener('dblclick', async e => {
    const block = blockOf(e.target);
    if (!block || e.target.closest('a, pre, table, .ghost, button')) return;
    e.preventDefault(); getSelection().removeAllRanges();
    const to = letterCount(textNodes(block).map(t => t.data).join(''));
    if (!to) return setTimeout(() => { hidePen(); chosen = { pieces: [], blocks: [block], refused: false }; placePen(block.getBoundingClientRect(), ''); });
    if (await change(t => addHighlight(t, open.name, [{ block, from: 0, to }]), 'I couldn\'t match that paragraph to the file for certain, so I left it alone.')) reopen(block, 0);
});
$('text').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('mark')) { e.preventDefault(); offerUnmark(e.target); $('pen').focus(); } });
$('show-removed').onclick = async () => { showRemoved = !showRemoved; const keep = scrollY; await draw(); scrollTo(0, keep); };
addEventListener('resize', hidePen);

$('done').onclick = async () => { const read = !state[open.name]?.read; await remember(open.name, { read }); if (read) location.hash = ''; else { await draw(); toast('Back in To read.'); } };
$('load-remote').onclick = async () => { showRemote = true; await draw(); };
$('share').onclick = async () => {
    try {
        const a = el('a'); a.href = URL.createObjectURL(new Blob([await onePage(folder, open.name)], { type: 'text/html' })); a.download = open.name.replace(/\.md$/i, '.html');
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('One file, pictures inside. It\'s in your Downloads.');
    } catch (e) { toast(`That didn't work. Chrome said: ${e.message}`); }
};
let scrollTimer;
addEventListener('scroll', () => { if (!open) return; clearTimeout(scrollTimer); scrollTimer = setTimeout(() => { if (!open) return; remember(open.name, { at: scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight) }); }, 500); }, { passive: true });

// Changing the width or the text size moves everything, so put the line being read back where it was
function keepPlace(change) {
    const under = document.querySelector('.tools').getBoundingClientRect().bottom;
    const at = scrollY > 0 && [...$('text').children].find(e => e.getBoundingClientRect().bottom > under);
    const top = at && at.getBoundingClientRect().top;
    change();
    if (at) scrollBy(0, at.getBoundingClientRect().top - top);
}

// ---- Text size
const SIZES = [16, 18, 20, 22, 25, 28, 32, 38, 46];
let size = Math.min(SIZES.length - 1, Math.max(0, +(localStorage.getItem('text-size') ?? 2)));
function setSize(by) { size = Math.min(SIZES.length - 1, Math.max(0, size + by)); localStorage.setItem('text-size', size); document.documentElement.style.setProperty('--text', `${SIZES[size]}px`); $('smaller').disabled = size === 0; $('bigger').disabled = size === SIZES.length - 1; }
$('smaller').onclick = () => { hidePen(); keepPlace(() => setSize(-1)); }; $('bigger').onclick = () => { hidePen(); keepPlace(() => setSize(1)); }; setSize(0);

// ---- Width
function setWide(wide) { localStorage.setItem('wide', wide ? '1' : ''); document.documentElement.classList.toggle('wide-view', wide); $('wide').setAttribute('aria-pressed', wide); $('narrow').setAttribute('aria-pressed', !wide); }
for (const id of ['narrow', 'wide']) $(id).onclick = () => { hidePen(); keepPlace(() => setWide(id === 'wide')); }; setWide(!!localStorage.getItem('wide'));

// ---- Settings
async function drawSettings() {
    $('set-folder').textContent = folder?.name || 'none yet';
    const all = await chrome.permissions.contains(SITES);
    $('set-pictures').textContent = all ? 'Stop allowing' : 'Allow';
    $('pictures-now').textContent = all ? 'Allowed. Used only for pictures in articles you save.' : 'Off. Some pictures stay as links, and you\'re asked each time.';
    const format = await getFormat();
    for (const r of document.querySelectorAll('[name=format]')) r.checked = r.value === format;
    const phone = await getSetting('phoneFolder'), ok = phone && await phone.queryPermission({ mode: 'readwrite' }) === 'granted';
    // A web page already opens on a phone, so the extra copy is only offered with Markdown
    show('phone-setting', format === 'md' || !!phone);
    $('set-phone').textContent = phone ? 'Turn off' : 'Choose a folder'; show('allow-phone', !!phone && !ok);
    $('phone-now').textContent = !phone ? 'Off.' : ok ? `On. Copies go into "${phone.name}".` : `Paused. Chrome wants you to allow "${phone.name}" again.`;
}
$('settings-button').onclick = async () => { await drawSettings(); $('settings').showModal(); };
$('settings').addEventListener('click', e => { if (e.target === $('settings') || e.target.closest('[data-close]')) $('settings').close(); });
for (const r of document.querySelectorAll('[name=format]')) r.onchange = async () => { await putSetting('format', r.value); await drawSettings(); };
$('set-pictures').onclick = async () => { await chrome.permissions[await chrome.permissions.contains(SITES) ? 'remove' : 'request'](SITES).catch(() => {}); await drawSettings(); };
$('set-phone').onclick = async () => {
    if (await getSetting('phoneFolder')) await putSetting('phoneFolder', undefined);
    else {
        let picked; try { picked = await showDirectoryPicker({ id: 'phone', mode: 'readwrite', startIn: 'documents' }); } catch { return; }
        if (await picked.isSameEntry(folder)) { $('phone-now').textContent = 'That\'s your articles folder. Pick a different one, so the two kinds of file don\'t mix.'; return; }
        await putSetting('phoneFolder', picked);
        await copyAll();
    }
    await drawSettings();
};
$('allow-phone').onclick = async () => { const p = await getSetting('phoneFolder'); if (await p.requestPermission({ mode: 'readwrite' }) === 'granted') await copyAll(); await drawSettings(); };
async function copyAll() { for (const i of items.filter(i => i.mine)) await refreshPhoneCopy(i.name).catch(e => console.warn(i.name, e)); }
$('set-folder-button').onclick = async () => { location.href = 'save.html?change=1'; };

// ---- Moving between them
async function route() {
    if (open) { clearTimeout(scrollTimer); open = null; hidePen(); getSelection().removeAllRanges(); }
    const name = decodeURIComponent(location.hash.slice(1));
    if (name) return openArticle(name);
    await loadList();
    show('message', false); show('article', false); show('list'); document.title = 'Later, da'; drawList(); scrollTo(0, 0);
}
async function start() {
    ({ folder, folderId } = await currentFolder());
    if (!folder) return message('Your reader is ready. It needs a folder.', 'Choose where your articles should live, then everything you save shows up here.', ['Choose a folder', () => { location.href = 'save.html?welcome=1'; }]);
    if (!await canUse(folder)) return message('Chrome wants a yes from you', `It asks again after a restart. Allow "${folder.name}" and your articles appear.`, ['Open my articles', async () => {
        if (__TEST__) await putSetting('lapsed', false);
        if (await folder.requestPermission({ mode: 'readwrite' }) === 'granted') await start();
    }]);
    const params = new URLSearchParams(location.search);
    await finishWaiting(); await tidyOldPictures();
    const phone = await getSetting('phoneFolder');
    if (phone && !sessionStorage.getItem('phone-later')) {
        if (await phone.queryPermission({ mode: 'readwrite' }) === 'granted') await catchUpPhone();
        else return message('And your phone copies', `Chrome also wants a yes for "${phone.name}", so copies can keep reaching your phone.`,
            ['Allow phone copies', async () => { if (await phone.requestPermission({ mode: 'readwrite' }) === 'granted') await start(); }],
            ['Not now', () => { sessionStorage.setItem('phone-later', 1); start(); }]);
    }
    try { await loadList(); } catch (e) { return message('I can\'t find that folder', `"${folder.name}" may have been moved or deleted.`, ['Choose it again', () => { location.href = 'save.html?change=1'; }]); }
    if (params.has('problem')) toast('Chrome won\'t let me read that page. Its own pages, the Web Store and PDFs are off limits.');
    const record = params.has('id') && await getArticle(params.get('id'));
    history.replaceState(null, '', 'reader.html' + (record?.file ? `#${encodeURIComponent(record.file.name)}` : location.hash));
    await route();
}
// Something may have been saved while this tab was in the background
document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && folder && !open && !$('list').classList.contains('hidden')) { await loadList().catch(() => {}); drawList(); } });
addEventListener('hashchange', () => { if (folder && items) route(); });
$('search').oninput = drawList;
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => { tab = b.dataset.tab; drawList(); };
$('back').onclick = () => { location.hash = ''; };
start().catch(e => { console.error(e); message('Something broke', e.message, ['Try again', () => location.reload()]); });
