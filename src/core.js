// The whole save, from stored page to files. Runs in the hidden page (offscreen.js) or on the save page.
import { getArticle, putArticle, deleteArticle, allArticles, getSetting, getPage, deletePage, slimDown, getFormat } from './db.js';
import { extract } from './extract.js';
import { collect } from './pictures.js';
import { saveFiles } from './files.js';
import { refreshPhoneCopy } from './phone.js';

export async function currentFolder() { return { folder: await getSetting('folder'), folderId: await getSetting('folderId') }; }
export async function canUse(folder) {
    if (__TEST__ && await getSetting('lapsed')) return false;
    return !!folder && await folder.queryPermission({ mode: 'readwrite' }) === 'granted';
}

// Every paragraph of the earlier copy, word for word, is in the new one
function hasAll(now, before) {
    const squash = s => s.replace(/\s+/g, '');
    const parse = html => new DOMParser().parseFromString(html, 'text/html').body;
    const have = squash(parse(now).textContent);
    return [...parse(before).querySelectorAll('p, li')].filter(p => !p.querySelector('p, li')).map(p => squash(p.textContent)).every(t => t.length < 40 || have.includes(t));
}
// Saving the same article again updates its earlier record, so it can update its own file
async function mergeEarlier(record) {
    // Some sites give different articles the same official address. A different headline means a different article.
    const plain = t => t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
    const same = (await allArticles()).filter(r => r.id !== record.id && r.article?.source === record.article.source && plain(r.article.title) === plain(record.article.title));
    if (!same.length) return record;
    // Only a copy that isn't much shorter and has every paragraph of an earlier one may replace it; of those, the fullest. Anything less usually
    // means a paywall or a half-loaded page, so both are kept.
    const earlier = same.filter(r => record.article.length >= r.article.length * .6 && hasAll(record.article.content, r.article.content || '')).sort((a, b) => b.article.length - a.article.length)[0];
    if (!earlier) return Object.assign(record, { shorter: true });
    const merged = { ...record, id: earlier.id, file: earlier.file, pictures: earlier.pictures, captured: earlier.captured };
    merged.article.tags = earlier.article.tags;
    await deleteArticle(record.id);
    return merged;
}
// Another save may have written this article already, so take the stored word on which file it's in
async function catchUp(record) {
    const stored = await getArticle(record.id);
    if (stored) { record.file = stored.file; record.pictures = stored.pictures; }
}

async function writeOut(record, folder, folderId, urls) {
    // One save at a time, however many are going on
    return navigator.locks.request('article-files', async () => {
        await catchUp(record);
        const outcome = await saveFiles(record, folder, folderId, urls, { format: await getFormat() });
        record.status = 'saved'; await putArticle(record);
        return outcome;
    });
}

// Each article is worked on by one save at a time, so nothing else mistakes it for one left behind
export const processArticle = (id, onProgress) => navigator.locks.request(`article-${id}`, () => work(id, onProgress));

async function work(id, onProgress) {
    await slimDown();
    let record = await getArticle(id);
    if (!record) return { state: 'missing' };
    let fresh = false;
    if (!record.article) {
        record.article = extract(await getPage(id));
        if (!record.article) { await deleteArticle(id); return { state: 'none' }; }
        fresh = true;
    }
    // Until the file is written it counts as waiting, so closing Chrome early loses nothing.
    // All in one go, so pressing the button twice can't make two of anything.
    await navigator.locks.request('article-files', async () => {
        if (fresh) record = await mergeEarlier(record);
        await catchUp(record);
        record.status = 'waiting'; await putArticle(record);
    });
    await deletePage(record.id);
    const { title, author, published, source, removals, engine, paywalled } = record.article;
    const result = { id: record.id, title, author, published, source, removed: removals.length, messy: engine === 'readability', paywalled, shorter: !!record.shorter };

    const { folder, folderId } = await currentFolder();
    if (!folder) return { ...result, state: 'folder' };
    if (!await canUse(folder)) return { ...result, state: 'allow', folder: folder.name };
    try {
        const pictures = await collect(record, onProgress);
        const outcome = await writeOut(record, folder, folderId, pictures.got);
        await refreshPhoneCopy(record.file.name).catch(e => console.warn('Phone copy failed', e));
        const alsoSaved = await finishWaiting(record.id);
        return { ...result, state: 'saved', outcome, name: record.file.name, alsoSaved, pictures: pictures.urls.length, got: pictures.got.length, blocked: pictures.blocked, failed: pictures.failed.length };
    } catch (e) {
        console.warn(e);
        return { ...result, state: 'failed', folder: folder.name, gone: e.name === 'NotFoundError', message: e.message };
    }
}

// Articles saved while the folder wasn't available
export async function finishWaiting(except) {
    let count = 0;
    // Pressed, but Chrome closed before the article was taken out of its page. Finish it now: the article isn't lost, and the page copy goes.
    // A recent one is left to the press that's still working on it.
    for (const { id } of (await allArticles()).filter(r => r.status === 'new' && !r.article && r.id !== except && Date.now() - (r.savedAt || 0) > 30000)) {
        await navigator.locks.request(`article-${id}`, { ifAvailable: true }, async lock => {
            const r = lock && await getArticle(id);
            if (r?.status !== 'new' || r.article || !await getPage(id)) return;
            // A page the engine can't read would fail the same way every time, so it isn't kept for another try
            try { if ((await work(id)).state === 'saved') count++; } catch (e) { console.warn('Could not finish', id, e); if (!(await getArticle(id))?.article) await deleteArticle(id); }
        }).catch(e => console.warn('Could not finish', id, e));
    }
    const { folder, folderId } = await currentFolder();
    if (!await canUse(folder)) return count;
    for (const { id } of (await allArticles()).filter(r => r.status === 'waiting' && r.article && r.id !== except)) {
        await navigator.locks.request(`article-${id}`, { ifAvailable: true }, async lock => {
            const r = lock && await getArticle(id);
            if (r?.status !== 'waiting') return;
            const { got } = await collect(r);
            await writeOut(r, folder, folderId, got);
            await refreshPhoneCopy(r.file.name).catch(() => {});
            count++;
        }).catch(e => console.warn('Still waiting', id, e));
    }
    return count;
}

// The first version put every picture in one folder. Give those articles their own.
export async function tidyOldPictures() {
    await slimDown();
    const { folder, folderId } = await currentFolder();
    for (const { id } of await allArticles()) {
        await navigator.locks.request('article-files', async () => {
            const r = await getArticle(id);
            const flat = Object.values(r?.pictures || {}).some(p => /^images\/[^/]+$/.test(p));
            if (!flat || r.status !== 'saved' || r.file?.folderId !== folderId) return;
            await saveFiles(r, folder, folderId, Object.keys(r.pictures), { onlyIfPresent: true });
            await putArticle(r);
        }).catch(e => console.warn('Could not tidy', id, e));
    }
}
