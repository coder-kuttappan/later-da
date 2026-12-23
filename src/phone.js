// One file per article, with the pictures inside, for phones and for sending to people.
import { getSetting, putSetting, changeSetting } from './db.js';
import { readArticle, isPage, write } from './files.js';
import { buildPage, dataUrl } from './webpage.js';
import { renderFile, localPicture } from './render.js';

export async function onePage(folder, name) {
    const article = await readArticle(folder, name);
    if (!article) throw new Error('The file has gone');
    if (isPage(name)) return article.raw;
    const pictures = {};
    for (const img of renderFile(article.text, name).body.querySelectorAll('img[data-local]')) {
        try { pictures[img.dataset.local] = await dataUrl(await localPicture(folder, img.dataset.local)); } catch { /* a link instead */ }
    }
    return buildPage(article.text, name, pictures, { keep: false });
}
// Keeps the phone copy in step with the article, when that option is on
export async function refreshPhoneCopy(name) {
    const phone = await getSetting('phoneFolder'), folder = await getSetting('folder');
    if (!phone || !name) return false;
    if (await phone.queryPermission({ mode: 'readwrite' }) !== 'granted') {
        await changeSetting('phoneMissed', list => [...new Set([...(list || []), name])]);
        return false;
    }
    await write(phone, name.replace(/\.md$/, '.html'), await onePage(folder, name));
    return true;
}
// Copies that were missed while Chrome wanted the folder allowed again
export async function catchUpPhone() {
    const names = await getSetting('phoneMissed') || []; await putSetting('phoneMissed', []);
    for (const n of names) await refreshPhoneCopy(n).catch(e => console.warn('No phone copy', n, e));
}
