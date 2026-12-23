import { test } from 'node:test';
import assert from 'node:assert/strict';
import { context, home, words, press, readFile, writeFile, list, useFolder, setSetting, probe } from './browser.mjs';
const mdIn = async dir => (await list(probe, '', dir)).filter(n => n.endsWith('.md'));

test('saving twice updates the same file, and never touches one you changed', async () => {
    let r = await press('/plain'); assert.equal(r.name, 'Plain article.md'); assert.match(r.text, /^Saved/);
    r = await press('/plain'); assert.equal(r.name, 'Plain article.md');
    await writeFile('Plain article.md', 'my own notes');
    r = await press('/plain');
    assert.match(r.text, /Already saved/);
    assert.equal(await readFile(r.saver, 'Plain article.md'), 'my own notes');
    assert.deepEqual(await mdIn('one'), ['Plain article.md']);
});
test('pressing twice makes one file', async () => {
    await press('/cover', 'twice'); await new Promise(r => setTimeout(r, 1500));
    assert.deepEqual((await mdIn('one')).filter(n => n.startsWith('Cover')), ['Cover picture.md']);
    assert.equal(await probe.evaluate(() => new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => { const q = r.result.transaction('articles').objectStore('articles').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result.filter(a => a.article?.title === 'Cover picture').length); }; }; })), 1);
});
test('a file from somewhere else with the same name is left alone', async () => {
    await useFolder('two'); await writeFile('Plain article.md', 'from readwise', 'two');
    const r = await press('/plain');
    assert.equal(r.name, 'Plain article 2.md'); assert.match(r.text, /Another file had that name/);
    assert.equal(await readFile(r.saver, 'Plain article.md', 'two'), 'from readwise');
});
test('with no folder the article waits, and is saved later', async () => {
    await useFolder('');
    const opened = context.waitForEvent('page', p => /save\.html\?id=/.test(p.url()) || p.waitForURL(/save\.html\?id=/).then(() => true).catch(() => false));
    const r = await press('/postlist'); assert.match(r.text, /Almost saved/);
    const page = await opened; await page.locator('#choose').waitFor();
    assert.match(await page.locator('main').innerText(), /Where should your articles live/);
    await useFolder('three');
    const next = await press('/author');
    assert.match(next.text, /Also saved 1 article/);
    assert.deepEqual(await mdIn('three'), ['Author photo.md', 'Post list.md']);
});
test('closing the article while pictures download loses nothing', async () => {
    const { tab } = await press('/slow', false);
    await tab.waitForFunction(() => /Getting pictures|Finding/.test([...document.documentElement.children].at(-1)?.shadowRoot?.textContent || ''));
    await tab.close();
    for (let i = 0; i < 40 && !(await mdIn('three')).includes('Slow picture.md'); i++) await new Promise(r => setTimeout(r, 250));
    assert.ok((await mdIn('three')).includes('Slow picture.md'));
});
test('a lapsed permission asks for one click, and several waiting tabs make one file each', async () => {
    await setSetting('lapsed', true);
    const a = await press('/same-a'), b = await press('/same-b');
    assert.match(a.text, /One click needed/); assert.equal(a.status, 'waiting');
    const pages = [];
    for (const { id } of [a, b]) { const p = await context.newPage(); await p.goto(home.replace('offscreen', 'save') + `?id=${id}`); await p.locator('#allow').waitFor(); pages.push(p); }
    for (const p of pages) { await p.click('#allow'); await p.waitForFunction(() => document.getElementById('status').textContent === 'Saved'); }
    assert.deepEqual((await mdIn('three')).filter(n => n.includes('of two')), ['First of two.md', 'Second of two.md']);
});
