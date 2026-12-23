import { test } from 'node:test';
import assert from 'node:assert/strict';
import { context, home, press, readFile, list, probe } from './browser.mjs';
import { readFile as readDisk } from 'node:fs/promises';
const reader = () => home.replace('offscreen', 'reader');

test('the phone copy is one file with pictures inside, no scripts, and follows the article', async () => {
    await probe.evaluate(async () => { const h = await (await navigator.storage.getDirectory()).getDirectoryHandle('phone', { create: true }); await new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => { const t = r.result.transaction('settings', 'readwrite'); t.objectStore('settings').put(h, 'phoneFolder'); t.oncomplete = () => { r.result.close(); ok(); }; }; }); });
    await press('/lazy');
    const html = await readFile(probe, 'Lazy pictures.html', 'phone');
    assert.equal((html.match(/src="data:image\/png;base64,/g) || []).length, 3); assert.ok(!/<script|blob:|picture\.invalid|data-from/.test(html));
    const p = await context.newPage(); const outside = []; p.on('request', r => { if (!/^(data|about):/.test(r.url())) outside.push(r.url()); });
    await p.setViewportSize({ width: 390, height: 800 }); await p.setContent(html);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); assert.deepEqual(outside, []);
    const r = await context.newPage(); await r.goto(`${reader()}#Lazy%20pictures.md`); await r.locator('#article').waitFor();
    const down = r.waitForEvent('download'); await r.click('#share'); const d = await down;
    assert.equal(d.suggestedFilename(), 'Lazy pictures.html'); assert.equal((await readDisk(await d.path(), 'utf8')).match(/data:image/g).length, 3);
});
test('articles saved by the first version get their own picture folder', async () => {
    const { id, name } = await press('/author');
    const old = await probe.evaluate(async ([id, name]) => {
        const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('one'), images = await dir.getDirectoryHandle('images'), own = await images.getDirectoryHandle('Author photo');
        const put = async (d, n, x) => { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(x); await w.close(); };
        await put(images, 'author-photo-abc123.png', await (await own.getFileHandle('author-photo-1.png')).getFile()); await images.removeEntry('Author photo', { recursive: true });
        const text = (await (await (await dir.getFileHandle(name)).getFile()).text()).replace('images/Author%20photo/author-photo-1.png', 'images/author-photo-abc123.png') + 'My note.\n'; await put(dir, name, text);
        await new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => { const t = r.result.transaction('articles', 'readwrite'), s = t.objectStore('articles'); s.get(id).onsuccess = e => { const a = e.target.result; for (const u in a.pictures) a.pictures[u] = 'images/author-photo-abc123.png'; s.put(a); }; t.oncomplete = () => { r.result.close(); ok(); }; }; });
        return text;
    }, [id, name]);
    const p = await context.newPage(); await p.goto(reader()); await p.locator('#list').waitFor();
    assert.equal(await readFile(probe, name), old.replace('images/author-photo-abc123.png', 'images/Author%20photo/author-photo-1.png'));
    assert.ok(!(await list(probe, 'images')).includes('author-photo-abc123.png')); assert.deepEqual(await list(probe, 'images/Author photo'), ['author-photo-1.png']);
});
