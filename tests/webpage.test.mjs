import { test } from 'node:test';
import assert from 'node:assert/strict';
import { context, home, press, readFile, writeFile, list, setSetting, probe } from './browser.mjs';
const reader = name => home.replace('offscreen', 'reader') + (name ? `#${encodeURIComponent(name)}` : '');
const read = async name => { const p = await context.newPage(); await p.goto(reader(name)); await p.locator('#article').waitFor(); return p; };
const source = html => JSON.parse(html.match(/id="article-source">(.*?)<\/script>/s)[1]);
async function highlight(p, words) {
    await p.evaluate(words => {
        const walk = document.createTreeWalker(document.getElementById('text'), NodeFilter.SHOW_TEXT); let n; while ((n = walk.nextNode()) && !n.data.includes(words));
        const r = document.createRange(); r.setStart(n, n.data.indexOf(words)); r.setEnd(n, n.data.indexOf(words) + words.length); getSelection().removeAllRanges(); getSelection().addRange(r); document.dispatchEvent(new MouseEvent('mouseup'));
    }, words);
    await p.locator('#pen').click(); await p.waitForTimeout(300);
}

test('a web page is one file, pictures inside, that opens on its own', async () => {
    await setSetting('format', 'html');
    const r = await press('/lazy'); assert.equal(r.name, 'Lazy pictures.html'); assert.match(r.text, /^Saved/);
    assert.deepEqual(await list(probe), ['Lazy pictures.html']);
    const html = await readFile(probe, r.name);
    assert.equal((html.match(/src="data:image\/png;base64,/g) || []).length, 3); assert.match(source(html), /\]\(pic\/1\.png\)/);
    const p = await context.newPage(); const outside = []; p.on('request', q => { if (!/^(data|about):/.test(q.url())) outside.push(q.url()); });
    await p.setContent(html);
    assert.equal(await p.locator('main img').evaluateAll(a => a.filter(i => i.naturalWidth > 0).length), 3); assert.deepEqual(outside, []);
    await press('/lazy'); assert.equal(await readFile(probe, r.name), html, 'saving again changes nothing');
    const v = await read(r.name);
    assert.equal(await v.locator('#text img').evaluateAll(a => a.filter(i => i.naturalWidth > 0).length), 3);
    const down = v.waitForEvent('download'); await v.click('#share'); assert.equal((await down).suggestedFilename(), 'Lazy pictures.html');
});
test('highlights work in a web page and survive saving again; a hand edit is left alone', async () => {
    const { name } = await press('/plain'); const p = await read(name); const start = await readFile(probe, name);
    await highlight(p, 'only paragraph 2 says');
    const marked = await readFile(probe, name);
    assert.match(marked, /<mark>only paragraph 2 says<\/mark>/); assert.match(source(marked), /==only paragraph 2 says==/);
    await highlight(p, 'only paragraph 3 says'); assert.equal(await p.locator('#text mark').count(), 2);
    const twice = await readFile(probe, name);
    assert.match((await press('/plain')).text, /Already saved/); assert.equal(await readFile(probe, name), twice);
    const byHand = twice.replace('</main>', '<p>My note.</p></main>'); await writeFile(name, byHand);
    const q = await read(name); await highlight(q, 'only paragraph 4 says');
    assert.match(await q.locator('#toast').innerText(), /changed outside/);
    assert.match((await press('/plain')).text, /Already saved/); assert.equal(await readFile(probe, name), byHand);
    assert.notEqual(start, byHand);
});
test('nothing in an article can break out of the hidden text', async () => {
    const { name } = await press('/rich'); const html = await readFile(probe, name);
    assert.equal((html.match(/<script/g) || []).length, 1); assert.equal((html.match(/<\/script>/g) || []).length, 1);
    assert.match(source(html), /run\(/);
});
test('the list shows web pages and Markdown, not other pages; changing the setting starts a new file', async () => {
    await writeFile('Someone elses.html', '<title>Not ours</title><p>hello</p>');
    const p = await context.newPage(); await p.goto(reader()); await p.locator('#list').waitFor();
    await p.click('[data-tab=all]'); assert.ok(!(await p.locator('#rows').innerText()).includes('Someone elses'));
    assert.equal(await p.locator('#rows li').count(), 3);
    await p.click('#settings-button'); await p.locator('#settings[open]').waitFor(); assert.ok(await p.isChecked('input[value=html]')); assert.equal(await p.isVisible('#phone-setting'), false);
    await p.check('input[value=md]'); await p.locator('#phone-setting').waitFor();
    const old = await readFile(probe, 'Lazy pictures.html');
    const r = await press('/lazy'); assert.equal(r.name, 'Lazy pictures.md'); assert.equal(await readFile(probe, 'Lazy pictures.html'), old);
    assert.deepEqual(await list(probe, 'images/Lazy pictures'), ['lazy-pictures-1.png', 'lazy-pictures-2.png', 'lazy-pictures-3.png']);
    await setSetting('format', 'html');
    assert.equal((await press('/lazy')).name, 'Lazy pictures 2.html');
});
