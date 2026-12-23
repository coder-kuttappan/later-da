import { getArticle, putArticle, deleteArticle, allArticles, getSetting, putSetting } from './db.js';
import { extract } from './extract.js';
import { collect } from './pictures.js';
import { saveFiles } from './files.js';

const $ = id => document.getElementById(id);
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
const params = new URLSearchParams(location.search);
let record, folder, folderId, blocked = [];

const SAVED = ['Saved. It has no idea it left the website.', 'Saved. You own it now. The website may do what it likes.', 'Saved. Reading it is still your department.', 'Saved. One less tab to feel guilty about.'];
const THREW = ['I left {n} bits behind. None of them were the article.', 'I threw out {n} bits. There was an article under them.', '{n} bits removed. The article didn\'t notice.', 'I dropped {n} bits on the way out. Nobody chased me.'];

function status(text, detail = '') { $('status').textContent = text; $('detail').textContent = detail; }
function note(text) { const li = document.createElement('li'); li.textContent = text; $('notes').append(li); }
function describe() {
    const a = record.article;
    $('title').textContent = a.title;
    $('byline').textContent = [a.author, a.published, new URL(a.source).hostname.replace(/^www\./, '')].filter(Boolean).join(' · ');
    document.title = `${a.title} - Article Saver`;
}
function buttons(...on) { for (const id of ['choose', 'allow', 'retry', 'pictures', 'pictures-all']) show(id, on.includes(id)); }

async function loadFolder() {
    folder = await getSetting('folder'); folderId = await getSetting('folderId');
    $('folder').textContent = folder ? folder.name || 'chosen' : 'none yet';
    $('change').textContent = folder ? 'Change folder' : 'Choose a folder';
}
async function canWrite() {
    return !!folder && (!folder.queryPermission || await folder.queryPermission({ mode: 'readwrite' }) === 'granted');
}

// Saving the same article again updates its earlier record, so it can update its own file
async function mergeEarlier() {
    // Some sites give different articles the same official address. A different headline means a different article.
    const plain = t => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    const sameTitle = r => plain(r.article.title) === plain(record.article.title);
    const earlier = (await allArticles()).find(r => r.id !== record.id && r.article?.source === record.article.source && sameTitle(r));
    if (!earlier) return;
    const old = record.id;
    // A much shorter copy usually means a paywall or a half-loaded page. Keep both.
    if (record.article.length < earlier.article.length * .6) { record.shorter = true; return; }
    record = { ...record, id: earlier.id, file: earlier.file, pictures: earlier.pictures };
    record.article.tags = earlier.article.tags;
    await putArticle(record); await deleteArticle(old);
    history.replaceState(null, '', `?id=${record.id}`);
}

// Another of these tabs may have saved this article already, so take its word on which file it's in
async function catchUp() {
    const stored = await getArticle(record.id);
    if (stored) { record.file = stored.file; record.pictures = stored.pictures; }
}

async function save() {
    buttons(); $('notes').replaceChildren();
    await catchUp();
    // Until the file is written it counts as waiting, so closing this tab early loses nothing
    record.status = 'waiting'; await putArticle(record);
    await loadFolder();
    if (!await canWrite()) {
        if (!folder) { status('Where should your articles go?', 'Pick a folder once and every article goes there. The article is safe here while you choose.'); buttons('choose'); say('Pick a folder. I\'ll wait.'); }
        else { status('Chrome wants a yes from you', `Chrome sometimes asks this again. Press the button, then choose Allow, and I'll save into "${folder.name}".`); buttons('allow'); say('One click. It\'s Chrome\'s rule, not mine.'); }
        return;
    }
    status('Getting the pictures...');
    try {
        const result = await collect(record, (n, all) => { $('status').textContent = `Getting the pictures... ${n} of ${all}`; });
        // One save at a time, even with several of these tabs open
        const reason = await navigator.locks.request('article-files', async () => {
            await catchUp();
            const r = await saveFiles(record, folder, folderId, result.got);
            record.status = 'saved'; await putArticle(record);
            return r;
        });
        report(result, reason);
        await finishWaiting();
    } catch (e) {
        console.warn(e);
        record.status = 'waiting'; await putArticle(record);
        const gone = e.name === 'NotFoundError';
        status('That didn\'t save', gone ? `The folder "${folder.name}" seems to have moved or been deleted. Choose it again.` : `Chrome said: ${e.message}`);
        buttons('retry', ...(gone ? ['choose'] : [])); say('The article is safe here. The folder is the problem.');
    }
}

function report({ urls, got, blocked: b, failed }, reason) {
    blocked = b;
    status('Saved', `${record.file.name}`);
    if (urls.length) note(`${got.length} of ${urls.length} ${urls.length === 1 ? 'picture' : 'pictures'} saved in the images folder.`);
    if (blocked.length) {
        note(`${blocked.length} ${blocked.length === 1 ? 'picture is' : 'pictures are'} only linked for now. Chrome needs your permission to download from ${new Set(blocked.map(u => new URL(u).host)).size === 1 ? new URL(blocked[0]).host : 'the sites that host them'}.`);
        buttons('pictures', 'pictures-all');
    }
    if (failed.length) note(`${failed.length} ${failed.length === 1 ? 'picture' : 'pictures'} couldn't be downloaded, so the file links to ${failed.length === 1 ? 'it' : 'them'} instead.`);
    if (reason === 'edited') note('You had edited the earlier file, so I left it alone and saved a new one.');
    if (reason === 'taken') note('A file with that name was already there, so I left it alone and used a new name.');
    if (record.shorter) note('This copy is much shorter than the one you saved before, so I kept both.');
    if (record.article.engine === 'readability') note('This page was a messy one. Have a quick look at the file.');
    const n = record.article.removals.length;
    n > 4 && Math.random() < .6 ? pick(THREW, n) : pick(SAVED);
}
function pick(lines, n) { say(lines[Math.floor(Math.random() * lines.length)].replace('{n}', n)); }

// Articles saved while the folder wasn't available
async function finishWaiting() {
    let count = 0;
    for (const { id } of (await allArticles()).filter(r => r.status === 'waiting' && r.article && r.id !== record?.id)) {
        await navigator.locks.request('article-files', async () => {
            const r = await getArticle(id);
            if (r?.status !== 'waiting') return;
            try {
                const { got } = await collect(r);
                await saveFiles(r, folder, folderId, got);
                r.status = 'saved'; await putArticle(r); count++;
            } catch (e) { console.warn('Still waiting', id, e); }
        });
    }
    if (count) note(`Also saved ${count} earlier ${count === 1 ? 'article' : 'articles'} that ${count === 1 ? 'was' : 'were'} waiting.`);
}

async function chooseFolder() {
    let picked;
    try { picked = await showDirectoryPicker({ id: 'articles', mode: 'readwrite' }); }
    catch (e) { if (e.name !== 'AbortError') status('Chrome couldn\'t open that folder', e.message); return; }
    const same = folder && await folder.isSameEntry(picked);
    await putSetting('folder', picked);
    if (!same) await putSetting('folderId', crypto.randomUUID());
    await loadFolder();
    if (record?.article) { if (!same || record.status !== 'saved') await save(); }
    else { status('Folder chosen', `Articles will go into "${picked.name}".`); buttons(); await finishWaiting(); }
}

$('choose').onclick = $('change').onclick = chooseFolder;
$('allow').onclick = async () => { if (await folder.requestPermission({ mode: 'readwrite' }) === 'granted') await save(); };
$('retry').onclick = async () => { if (folder?.requestPermission && await folder.requestPermission({ mode: 'readwrite' }) !== 'granted') return; await save(); };
$('pictures').onclick = async () => {
    if (await chrome.permissions.request({ origins: [...new Set(blocked.map(u => `${new URL(u).origin}/*`))] })) await save();
};
$('pictures-all').onclick = async () => { if (await chrome.permissions.request({ origins: ['https://*/*', 'http://*/*'] })) await save(); };
$('close').onclick = () => window.close();

(async () => {
    await loadFolder();
    record = params.has('id') && await getArticle(params.get('id'));
    if (!record) {
        status(params.has('problem') ? 'Chrome won\'t let me read this page' : 'Nothing to save here', 'Open an article in a normal tab and press the button there. Chrome\'s own pages, the Web Store and PDFs don\'t work.');
        say('I can\'t save what I can\'t see.');
        return;
    }
    if (!record.article) {
        const article = extract(record.page);
        if (!article) {
            status('I couldn\'t find an article here', 'If the page was still loading, wait until you can see the text and press the button again.');
            say('I looked. It\'s all menu.');
            await deleteArticle(record.id);
            return;
        }
        record.article = article; await putArticle(record);
        await mergeEarlier();
    }
    describe();
    await save();
})().catch(e => { console.error(e); status('Something broke', e.message); });
