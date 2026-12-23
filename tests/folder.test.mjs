import { test } from 'node:test';
import assert from 'node:assert/strict';
import { context, home, words, press, readFile, list, setFolder } from './browser.mjs';

test('saving twice updates the same file, unless it was edited', async () => {
    let r = await press('/plain'); assert.equal(r.name, 'Plain article.md');
    await r.saver.evaluate(async () => { const f = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('one')).getFileHandle('Plain article.md'); const w = await f.createWritable(); await w.write('my own notes'); await w.close(); });
    r = await press('/plain');
    assert.equal(r.name, 'Plain article 2.md');
    assert.equal(await readFile(r.saver, 'Plain article.md'), 'my own notes');
    assert.match(r.text, /edited the earlier file/);
    r = await press('/plain'); assert.equal(r.name, 'Plain article 2.md');
});
test('a file from somewhere else with the same name is left alone', async () => {
    const p = await context.newPage(); await p.goto(home);
    await p.evaluate(setFolder, 'two');
    await p.evaluate(async () => { const f = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('two')).getFileHandle('Plain article.md', { create: true }); const w = await f.createWritable(); await w.write('from readwise'); await w.close(); });
    const r = await press('/plain');
    assert.equal(r.name, 'Plain article 2.md');
    assert.equal(await readFile(r.saver, 'Plain article.md', 'two'), 'from readwise');
});
test('with no folder the article waits, and is saved later', async () => {
    const p = await context.newPage(); await p.goto(home);
    await p.evaluate(setFolder, '');
    const r = await press('/postlist');
    assert.match(r.text, /Where should your articles go/);
    await p.evaluate(setFolder, 'three');
    const next = await press('/author');
    await next.saver.waitForFunction(() => /Also saved 1 earlier article/.test(document.getElementById('notes')?.textContent));
    assert.deepEqual((await list(next.saver, '', 'three')).filter(n => n.endsWith('.md')), ['Author photo.md', 'Post list.md']);
});
test('closing the tab while pictures download loses nothing', async () => {
    const { saver } = await press('/slow', false);
    await saver.waitForFunction(() => /Getting/.test(document.getElementById('status')?.textContent));
    await saver.close();
    const next = await press('/title');
    await next.saver.waitForFunction(() => /Also saved 1 earlier article/.test(document.getElementById('notes')?.textContent));
    assert.ok((await list(next.saver, '', 'three')).includes('Slow picture.md'));
});
test('a lapsed permission asks for one click, then saves', async () => {
    await context.addInitScript(() => {
        let ok = false;
        FileSystemHandle.prototype.queryPermission = async () => ok ? 'granted' : 'prompt';
        FileSystemHandle.prototype.requestPermission = async () => { ok = true; return 'granted'; };
    });
    const { saver, text } = await press('/plain');
    assert.match(text, /Chrome wants a yes/);
    await saver.click('#allow');
    await saver.waitForFunction(() => document.getElementById('status')?.textContent === 'Saved');
});
test('allowing in several waiting tabs makes one file each', async () => {
    const a = await press('/same-a'), b = await press('/same-b');
    for (const { saver } of [a, b]) {
        await saver.click('#allow');
        await saver.waitForFunction(() => document.getElementById('status')?.textContent === 'Saved');
    }
    await a.saver.waitForFunction(() => /Also saved/.test(document.getElementById('notes')?.textContent));
    assert.deepEqual((await list(b.saver, '', 'three')).filter(n => n.includes('of two')), ['First of two.md', 'Second of two.md']);
});
