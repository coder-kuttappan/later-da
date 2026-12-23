// The build people actually load, which starts with no access to any site
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile as readDisk } from 'node:fs/promises';
process.env.EXT = 'dist-next';
const b = await import('./browser.mjs');

test('without picture access the text still saves, with links and an offer to get the pictures', async () => {
    const tab = await b.context.newPage();
    await tab.goto(`${b.base}/lazy`);
    const page = await tab.evaluate(await readDisk(new URL('../dist-next/snapshot.js', import.meta.url), 'utf8'));
    const saver = await b.context.newPage();
    await saver.goto(b.home);
    await saver.evaluate(page => new Promise((ok, no) => {
        const r = indexedDB.open('article-saver', 1);
        r.onsuccess = () => { const tx = r.result.transaction('articles', 'readwrite'); tx.objectStore('articles').put({ id: 'seeded', captured: '2026-01-01', savedAt: 1, status: 'new', page }); tx.oncomplete = () => { r.result.close(); ok(); }; tx.onerror = no; };
    }), page);
    await saver.goto(b.home.replace('offscreen', 'save') + '?id=seeded');
    await saver.waitForFunction(() => document.getElementById('status')?.textContent === 'Saved');
    const text = await saver.locator('main').innerText();
    assert.match(text, /0 of 4 pictures saved/);
    assert.match(text, /4 pictures are only linked for now/);
    assert.ok(await saver.isVisible('#pictures') && await saver.isVisible('#pictures-all'));
    assert.equal([...(await b.readFile(saver, 'Lazy pictures.md')).matchAll(/!\[[^\]]*\]\(http/g)].length, 4);
});
test('first run: choose a folder, hear about pictures, skip, ready', async () => {
    const p = await b.context.newPage(); await b.useFolder('');
    await p.addInitScript(() => { window.showDirectoryPicker = async o => { window.asked = o; return (await navigator.storage.getDirectory()).getDirectoryHandle('Saved Articles', { create: true }); }; });
    const shot = async n => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/first-${n}.png` }); };
    await p.setViewportSize({ width: 1000, height: 720 }); await p.goto(b.home.replace('offscreen.html', 'save.html?welcome=1')); await p.locator('#how-to').waitFor();
    assert.match(await p.locator('main').innerText(), /Where should your articles live/); await shot(1);
    assert.ok(await p.isChecked('input[value=html]'), 'web page is already chosen');
    await p.click('#choose'); await p.locator('#skip').waitFor(); assert.equal((await p.evaluate(() => window.asked)).startIn, 'documents');
    assert.match(await p.locator('main').innerText(), /read and change all your data/); await shot(2);
    await p.click('#skip'); await p.waitForFunction(() => /ready/.test(document.getElementById('status').textContent)); await shot(3);
    assert.equal(await p.evaluate(() => new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => { const q = r.result.transaction('settings').objectStore('settings').get('format'); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; })), 'html');
    await p.click('#read'); await p.waitForURL(/reader\.html/); await p.locator('#empty').waitFor(); await shot(4);
});
