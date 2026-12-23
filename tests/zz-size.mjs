// Not part of the suite: how long things take with a lot saved. Run with: node --test tests/zz-size.mjs
import { test } from 'node:test';
import { context, home, press, probe } from './browser.mjs';
test('200 saved articles with 2 MB pages, 40 of them in the first version\'s format', async t => {
    await probe.evaluate(async () => {
        const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('one'); const html = 'x'.repeat(2e6);
        const db = await new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => ok(r.result); });
        for (let i = 0; i < 200; i++) {
            const id = `seed${i}`, name = `Seed ${i}.md`, w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(`---\ncaptured: 2026-01-01\nsource: "https://e.example/${i}"\ntitle: "Seed ${i}"\n---\n\nText.\n`); await w.close();
            const tx = db.transaction(['articles', 'pictures'], 'readwrite'), page = { url: `https://e.example/${i}`, html }, a = { id, status: 'saved', article: { title: `Seed ${i}`, source: page.url, length: 900, content: 'y'.repeat(4e4) }, file: { name, folderId: 'one', hash: '' }, pictures: {} };
            if (i < 40) tx.objectStore('articles').put({ ...a, page }); else { tx.objectStore('articles').put({ ...a, pageUrl: page.url }); tx.objectStore('pictures').put({ article: id, url: '#page', page }); }
            await new Promise(ok => { tx.oncomplete = ok; });
        } db.close();
    });
    for (const label of ['first open, converting old records', 'next open']) { const p = await context.newPage(), s = Date.now(); await p.goto(home.replace('offscreen', 'reader')); await p.locator('#rows a').first().waitFor(); t.diagnostic(`${label}: ${Date.now() - s} ms`); }
    const s = Date.now(); await press('/plain'); t.diagnostic(`saving one more: ${Date.now() - s} ms`);
});
