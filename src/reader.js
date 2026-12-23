import { getSetting, putSetting, changeSetting, getArticle, getFormat } from './db.js';
import { currentFolder, canUse, finishWaiting, tidyOldPictures } from './core.js';
import { readArticle, writeArticle, isPage } from './files.js';
import { pageDetails } from './webpage.js';
import { renderFile, readDetails, localPicture } from './render.js';
import { addHighlight, removeHighlight, selectedPieces } from './highlight.js';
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
function toast(text) { $('toast').textContent = text; show('toast'); clearTimeout(toastTimer); toastTimer = setTimeout(() => show('toast', false), 4500); }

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
    const empty = q ? 'Nothing matches that.' : { unread: items.some(i => i.mine) ? 'Nothing left to read. Suspicious.' : 'Nothing here yet. Open an article and press the button. I\'ll keep it warm.', read: 'Nothing marked as read yet. No judgement.', all: 'This folder has no articles yet.' }[tab];
    show('empty', !found.length); if (!found.length) $('remark').textContent = empty;
}

// ---- One article
async function openArticle(name) {
    const article = await readArticle(folder, name).catch(() => null);
    if (!article) return message('That file isn\'t in the folder any more', 'It may have been moved, renamed or deleted.', ['Back to the list', () => { location.hash = ''; }]);
    open = { name, ...article }; showRemote = false;
    await draw(); show('message', false); show('list', false); show('article');
    scrollTo(0, (state[name]?.at || 0) * (document.documentElement.scrollHeight - innerHeight));
}
async function draw() {
    urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
    const { details: d, body } = renderFile(open.text, open.name);
    open.details = d; document.title = `${d.title} - Article Saver`;
    $('title').textContent = d.title;
    const by = [d.author, d.published].filter(Boolean).map(t => document.createTextNode(`${t} · `));
    const link = el('a', site(d.source)); if (/^https?:/i.test(d.source)) { link.href = d.source; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
    $('by').replaceChildren(...by, link);
    const text = $('text'); text.replaceChildren(...[...body.childNodes].map(n => document.importNode(n, true)));
    for (const a of text.querySelectorAll('a[href]')) if (!a.getAttribute('href').startsWith('#')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    for (const t of text.querySelectorAll('table')) { const w = el('div', '', 'wide'); t.replaceWith(w); w.append(t); }
    text.querySelectorAll('mark').forEach(m => { m.tabIndex = 0; });
    let away = 0;
    await Promise.all([...text.querySelectorAll('img')].map(async img => {
        if (img.dataset.local) {
            try {
                const data = open.pictures?.[img.dataset.local];
                if (open.pictures && !data) throw 0;
                const u = URL.createObjectURL(data ? await (await fetch(data)).blob() : await localPicture(folder, img.dataset.local)); urls.push(u); img.src = u;
                await img.decode().catch(() => {});
            }
            catch { img.replaceWith(el('span', `[Missing picture${img.alt ? `: ${img.alt}` : ''}]`, 'soft')); }
        } else if (showRemote) { img.referrerPolicy = 'no-referrer'; img.src = img.dataset.remote; }
        else { away++; img.replaceWith(el('span', `[Picture on ${site(img.dataset.remote)}]`, 'soft')); }
    }));
    show('remote', away > 0); $('remote-text').textContent = `${away === 1 ? 'One picture is' : `${away} pictures are`} still on the original website. Loading ${away === 1 ? 'it' : 'them'} contacts that site.`;
    $('done').textContent = state[open.name]?.read ? 'Move back to To read' : 'Mark as read';
}
async function change(make, refusal) {
    show('pen', false);
    const keep = scrollY;
    await navigator.locks.request('article-files', async () => {
        const now = await readArticle(folder, open.name);
        if (now?.raw !== open.raw) { if (!now) return toast('That file has gone from the folder.'); Object.assign(open, now); await draw(); scrollTo(0, keep); return toast('This file was changed somewhere else, so I\'ve loaded the new version. Try again.'); }
        const next = make(open.text);
        if (!next) return toast(refusal);
        const written = await writeArticle(folder, open.name, open, next);
        if (!written) return toast('This web page was changed outside Article Saver, so I left it alone.');
        Object.assign(open, written); await draw(); scrollTo(0, keep);
        refreshPhoneCopy(open.name).catch(() => {});
    }).catch(e => { console.warn(e); toast(`That didn't save. Chrome said: ${e.message}`); });
}
let chosen = null, unmarking = null;
function placePen(r, label) {
    $('pen').textContent = label; show('pen');
    $('pen').style.left = `${Math.min(Math.max(8, r.left + r.width / 2 - $('pen').offsetWidth / 2), innerWidth - $('pen').offsetWidth - 16)}px`;
    $('pen').style.top = `${(r.bottom + 58 < innerHeight ? r.bottom + 10 : Math.max(8, r.top - 56)) + scrollY}px`;
}
function checkSelection() {
    const s = getSelection();
    if (!open || !s.rangeCount || s.isCollapsed || !$('text').contains(s.getRangeAt(0).commonAncestorContainer)) return show('pen', false);
    const range = s.getRangeAt(0); chosen = selectedPieces(range, $('text'));
    if (!chosen.pieces.length && !chosen.refused) return show('pen', false);
    unmarking = null; placePen(range.getBoundingClientRect(), 'Highlight');
}
document.addEventListener('mouseup', e => { if (!e.target.closest?.('#pen, mark') || !getSelection().isCollapsed) setTimeout(checkSelection); });
document.addEventListener('keyup', e => { if (e.shiftKey || e.key === 'Shift') checkSelection(); });
$('pen').addEventListener('mousedown', e => e.preventDefault());
const highlight = () => {
    if (!chosen || unmarking) return;
    if (chosen.refused) { show('pen', false); return toast('Tables and code can\'t be highlighted yet.'); }
    const pieces = chosen.pieces; getSelection().removeAllRanges();
    return change(t => addHighlight(t, open.name, pieces), 'I couldn\'t match that bit to the file for certain, so I left it alone. Try a slightly different selection.');
};
$('pen').onclick = () => unmarking ? unmark(unmarking) : highlight();
document.addEventListener('keydown', e => { if (e.key === 'h' && !e.metaKey && !e.ctrlKey && !e.altKey && !$('pen').classList.contains('hidden')) { e.preventDefault(); highlight(); } });
function offerUnmark(m) { unmarking = m; placePen(m.getBoundingClientRect(), 'Remove highlight'); }
function unmark(m) {
    unmarking = null;
    const block = m.closest('[data-from]'); if (!block) return;
    const index = [...block.querySelectorAll('mark')].indexOf(m);
    change(t => removeHighlight(t, open.name, block, index), 'I couldn\'t find that highlight in the file for certain, so I left it alone.');
}
$('text').addEventListener('click', e => {
    const note = e.target.closest('a[href^="#"]');
    if (note) { e.preventDefault(); document.getElementById(decodeURIComponent(note.getAttribute('href').slice(1)))?.scrollIntoView({ block: 'center' }); return; }
    const m = e.target.closest('mark'); if (m && getSelection().isCollapsed && !e.target.closest('a')) offerUnmark(m);
});
$('text').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('mark')) { e.preventDefault(); offerUnmark(e.target); $('pen').focus(); } });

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

// ---- Text size
const SIZES = [16, 18, 20, 22, 25, 28, 32, 38, 46];
let size = Math.min(SIZES.length - 1, Math.max(0, +(localStorage.getItem('text-size') ?? 2)));
function setSize(by) { size = Math.min(SIZES.length - 1, Math.max(0, size + by)); localStorage.setItem('text-size', size); document.documentElement.style.setProperty('--text', `${SIZES[size]}px`); $('smaller').disabled = size === 0; $('bigger').disabled = size === SIZES.length - 1; }
$('smaller').onclick = () => setSize(-1); $('bigger').onclick = () => setSize(1); setSize(0);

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
    if (open) { clearTimeout(scrollTimer); open = null; show('pen', false); getSelection().removeAllRanges(); }
    const name = decodeURIComponent(location.hash.slice(1));
    if (name) return openArticle(name);
    await loadList();
    show('message', false); show('article', false); show('list'); document.title = 'Article Saver'; drawList(); scrollTo(0, 0);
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
