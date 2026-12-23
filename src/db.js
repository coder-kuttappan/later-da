// Everything the extension remembers, on this computer only: one record per article, and the chosen folder.
let opening;
const open = () => opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('article-saver', 1);
    r.onupgradeneeded = () => {
        r.result.createObjectStore('articles', { keyPath: 'id' });
        r.result.createObjectStore('pictures', { keyPath: ['article', 'url'] });
        r.result.createObjectStore('settings');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
});
async function run(store, mode, action) {
    const tx = (await open()).transaction(store, mode);
    const request = action(tx.objectStore(store));
    return new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve(request?.result);
        tx.onerror = tx.onabort = () => reject(tx.error);
    });
}
export const getArticle = id => run('articles', 'readonly', s => s.get(id));
export const allArticles = () => run('articles', 'readonly', s => s.getAll());
export const putArticle = a => run('articles', 'readwrite', s => s.put(a));
// The copy of the page is big, so it's kept apart from the article and only read when needed
export const putPage = (id, page) => run('pictures', 'readwrite', s => s.put({ article: id, url: '#page', page }));
export const getPage = async id => (await run('pictures', 'readonly', s => s.get([id, '#page'])))?.page;
export const deletePage = id => run('pictures', 'readwrite', s => s.delete([id, '#page']));
export async function deleteArticle(id) {
    await run('pictures', 'readwrite', s => s.delete(IDBKeyRange.bound([id], [id, []])));
    await run('articles', 'readwrite', s => s.delete(id));
}
// Earlier versions kept every page for good
async function dropPages() {
    if (await getSetting('pagesDropped')) return;
    for (const a of await allArticles()) if (a.article) await deletePage(a.id);
    await putSetting('pagesDropped', true);
}
// The first version kept the page inside the article
export async function slimDown() {
    await moveOut();
    await dropPages();
}
async function moveOut() {
    if (await getSetting('slim')) return;
    for (const id of await run('articles', 'readonly', s => s.getAllKeys())) {
        const { page, ...rest } = await getArticle(id) || {};
        if (page) { await putPage(id, page); await putArticle({ ...rest, pageUrl: page.url }); }
    }
    await putSetting('slim', true);
}
export const getPicture = (article, url) => run('pictures', 'readonly', s => s.get([article, url]));
export const putPicture = p => run('pictures', 'readwrite', s => s.put(p));
export const getSetting = k => run('settings', 'readonly', s => s.get(k));
// What new articles are saved as. People who already had a folder before there was a choice stay on Markdown.
export const getFormat = async () => await getSetting('format') || (await getSetting('folder') ? 'md' : 'html');
// Reads and writes in one step, so two tabs can't undo each other's changes
export const changeSetting = (k, change) => run('settings', 'readwrite', s => { const r = s.get(k); r.onsuccess = () => s.put(change(r.result), k); return r; });
export const putSetting = (k, v) => run('settings', 'readwrite', s => s.put(v, k));
