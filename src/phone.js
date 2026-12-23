// One file per article, with the pictures inside, for phones and for sending to people.
import { getSetting, putSetting, changeSetting } from './db.js';
import { readArticle, readText, isPage, write } from './files.js';
import { buildPage, dataUrl, replaceableCopy } from './webpage.js';
import { renderFile, localPicture } from './render.js';

// asCopy: a web page article is rebuilt without its article details, so the copy is known to be a copy
export async function onePage(folder, name, { asCopy = false } = {}) {
    const article = await readArticle(folder, name);
    if (!article) throw new Error('The file has gone');
    if (isPage(name)) return asCopy ? buildPage(article.text, name, article.pictures, { keep: false }) : article.raw;
    const pictures = {};
    for (const img of renderFile(article.text, name).body.querySelectorAll('img[data-local]')) {
        try { pictures[img.dataset.local] = await dataUrl(await localPicture(folder, img.dataset.local)); } catch { /* a link instead */ }
    }
    return buildPage(article.text, name, pictures, { keep: false });
}
// The article's own name, unless someone else's file has it
async function copyName(phone, base) {
    for (let n = 0; ; n++) {
        const name = `${base}${n ? ` - phone copy${n > 1 ? ` ${n}` : ''}` : ''}.html`, there = await readText(phone, name);
        if (there === null || await replaceableCopy(there)) return name;
    }
}
// Keeps the phone copy in step with the article, when that option is on
export async function refreshPhoneCopy(name) {
    const phone = await getSetting('phoneFolder'), folder = await getSetting('folder');
    // Copies never go among the articles themselves
    if (!phone || !name || (folder && await phone.isSameEntry(folder))) return false;
    if (await phone.queryPermission({ mode: 'readwrite' }) !== 'granted') {
        await changeSetting('phoneMissed', list => [...new Set([...(list || []), name])]);
        return false;
    }
    await write(phone, await copyName(phone, name.replace(/\.(md|html)$/i, '')), await onePage(folder, name, { asCopy: true }));
    return true;
}
// Copies that were missed while Chrome wanted the folder allowed again
export async function catchUpPhone() {
    const names = await getSetting('phoneMissed') || []; await putSetting('phoneMissed', []);
    for (const n of names) await refreshPhoneCopy(n).catch(e => console.warn('No phone copy', n, e));
}
