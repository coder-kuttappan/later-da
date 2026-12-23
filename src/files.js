// Writing to the chosen folder. Rule: never write over a file unless it's exactly as this extension left it.
import { getPicture } from './db.js';
import { toMarkdown, fileName } from './markdown.js';

const hash = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data))].map(b => b.toString(16).padStart(2, '0')).join('');

async function read(folder, name) {
    try { return await (await (await folder.getFileHandle(name)).getFile()).text(); }
    catch (e) { if (e.name === 'NotFoundError') return null; if (e.name === 'TypeMismatchError') return ''; throw e; }
}
async function write(folder, name, data) {
    const out = await (await folder.getFileHandle(name, { create: true })).createWritable();
    try { await out.write(data); await out.close(); } catch (e) { await out.abort().catch(() => {}); throw e; }
}

// Writes the pictures, then the Markdown. Changes record.file and record.pictures; the caller stores the record.
export async function saveFiles(record, folder, folderId, urls) {
    const base = fileName(record.article.title);
    const slug = base.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50).replace(/-$/, '') || 'article';
    const old = record.file?.folderId === folderId ? record.file : null;
    if (!old) record.pictures = {};
    record.pictures ||= {};

    if (urls.length) {
        const images = await folder.getDirectoryHandle('images', { create: true });
        for (const url of urls) {
            const picture = await getPicture(record.id, url);
            // Named after its contents, so a name can never point at the wrong picture
            const name = `${slug}-${(await hash(picture.bytes)).slice(0, 10)}.${picture.type}`;
            if (await read(images, name) === null) await write(images, name, picture.bytes);
            record.pictures[url] = `images/${name}`;
        }
    }

    const text = toMarkdown(record);
    let name = old?.name, reason = '';
    const present = name ? await read(folder, name) : null;
    if (name && present !== null && await hash(present) !== old.hash) { name = null; reason = 'edited'; }
    if (!name) {
        for (let n = 1; ; n++) {
            name = `${base}${n > 1 ? ` ${n}` : ''}.md`;
            if (await read(folder, name) === null) break;
        }
        if (!reason && name !== `${base}.md`) reason = 'taken';
    }
    await write(folder, name, text);
    record.file = { name, folderId, hash: await hash(text) };
    return reason;
}
