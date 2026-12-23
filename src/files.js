// Writing to the chosen folder. Rule: never replace anything the person changed or that this extension didn't make.
import { getPicture, allArticles } from './db.js';
import { toMarkdown, fileName, linkTo, remoteLink } from './markdown.js';

export const hash = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data))].map(b => b.toString(16).padStart(2, '0')).join('');

export async function readText(folder, name) {
    try { return await (await (await folder.getFileHandle(name)).getFile()).text(); }
    catch (e) { if (e.name === 'NotFoundError') return null; if (e.name === 'TypeMismatchError') return ''; throw e; }
}
async function readBytes(folder, name) {
    try { return new Uint8Array(await (await (await folder.getFileHandle(name)).getFile()).arrayBuffer()); }
    catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
}
export async function write(folder, name, data) {
    const out = await (await folder.getFileHandle(name, { create: true })).createWritable();
    try { await out.write(data); await out.close(); } catch (e) { await out.abort().catch(() => {}); throw e; }
}
const slugOf = title => fileName(title).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50).replace(/-$/, '') || 'article';
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// Writes the pictures into images/<article>/, then the Markdown. Changes record.file and record.pictures; the caller stores the record.
// Returns '', 'taken' (another file had the name) or 'kept' (the person changed the file, so only picture links were updated).
export async function saveFiles(record, folder, folderId, urls, { onlyIfPresent = false } = {}) {
    const old = record.file?.folderId === folderId ? record.file : null;
    const present = old ? await readText(folder, old.name) : null;
    if (onlyIfPresent && present === null) return '';
    const changed = present !== null && await hash(present) !== old.hash;

    let name = present !== null ? old.name : null, outcome = changed ? 'kept' : '';
    if (!name) {
        const base = fileName(record.article.title);
        for (let n = 1; ; n++) {
            name = `${base}${n > 1 ? ` ${n}` : ''}.md`;
            if (await readText(folder, name) === null) break;
        }
        if (name !== `${base}.md`) outcome = 'taken';
    }

    const before = present !== null ? record.pictures || {} : {}, now = {}, moved = [];
    if (urls.length) {
        const own = name.slice(0, -3), slug = slugOf(record.article.title);
        const images = await (await folder.getDirectoryHandle('images', { create: true })).getDirectoryHandle(own, { create: true });
        // Every address keeps the number it first got; new ones take the next free number
        const numbers = Object.values(before).filter(p => p.split('/').length === 3).map(p => +p.match(/-(\d+)\.\w+$/)?.[1] || 0);
        let next = Math.max(0, ...numbers) + 1;
        for (const url of urls) {
            const { bytes, type } = await getPicture(record.id, url);
            const had = before[url];
            if (had?.split('/').length === 3) {
                const file = had.split('/')[2], there = await readBytes(images, file);
                if (there === null) await write(images, file, bytes);
                now[url] = had; continue;
            }
            let file;
            for (; ; next++) {
                file = `${slug}-${next}.${type}`;
                const there = await readBytes(images, file);
                if (there === null) { await write(images, file, bytes); break; }
                if (same(there, bytes)) break;
            }
            next++;
            now[url] = `images/${own}/${file}`;
            moved.push([had ? linkTo(had) : remoteLink(url), linkTo(now[url])]);
        }
    }
    record.pictures = { ...before, ...now };

    let text = changed ? present : toMarkdown(record);
    if (changed) for (const [from, to] of moved) text = text.replaceAll(`](${from})`, `](${to})`);
    if (text !== present) await write(folder, name, text);
    record.file = { name, folderId, hash: changed ? old.hash : await hash(text) };

    // Pictures from the old single folder, once nothing points at them
    const flat = Object.values(before).filter(p => p.split('/').length === 2 && !Object.values(record.pictures).includes(p));
    if (flat.length) {
        const used = new Set((await allArticles()).filter(r => r.id !== record.id).flatMap(r => Object.values(r.pictures || {})));
        const images = await folder.getDirectoryHandle('images');
        for (const p of flat) if (!used.has(p) && !text.includes(linkTo(p))) await images.removeEntry(p.split('/')[1]).catch(() => {});
    }
    return outcome;
}
