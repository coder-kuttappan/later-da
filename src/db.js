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
export const deleteArticle = id => run('articles', 'readwrite', s => s.delete(id));
export const getPicture = (article, url) => run('pictures', 'readonly', s => s.get([article, url]));
export const putPicture = p => run('pictures', 'readwrite', s => s.put(p));
export const getSetting = k => run('settings', 'readonly', s => s.get(k));
export const putSetting = (k, v) => run('settings', 'readwrite', s => s.put(v, k));
