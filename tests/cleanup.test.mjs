import { test } from 'node:test';
import assert from 'node:assert/strict';
import { context, home, press, readFile, writeFile, setSetting, probe, words } from './browser.mjs';
const read = async name => { const p = await context.newPage(); await p.setViewportSize({ width: 1100, height: 900 }); await p.goto(`${home.replace('offscreen', 'reader')}#${encodeURIComponent(name)}`); await p.locator('#article').waitFor(); return p; };
const para = (p, n) => p.locator('#text p', { hasText: `only paragraph ${n} says` }).first();
const until = async (check) => { for (let i = 0; i < 40 && !(await check().catch(() => false)); i++) await new Promise(r => setTimeout(r, 100)); };
async function select(p, from, to) {
    await p.evaluate(([from, to]) => {
        const ps = [...document.querySelectorAll('#text p')], a = ps.find(p => p.textContent.includes(from)), b = ps.find(p => p.textContent.includes(to));
        const r = document.createRange(); r.setStart(a.firstChild, 0); r.setEnd(b.firstChild, 12); getSelection().removeAllRanges(); getSelection().addRange(r); document.dispatchEvent(new MouseEvent('mouseup'));
    }, [from, to]);
    await p.locator('#brush').waitFor();
}
const source = html => JSON.parse(html.match(/id="article-source">(.*?)<\/script>/s)[1]);

test('neighbours come back in order, whichever goes or returns first, and a twin line is not forgotten', async () => {
    const start = '# Order\n\nOne first line.\n\nTwo second line.\n\nSame twin line.\n\nThree third line.\n\nSame twin line.\n';
    const is = async want => { await until(async () => (await readFile(probe, 'Order.md')) === want); assert.equal(await readFile(probe, 'Order.md'), want); };
    const brush = async (p, text, nth = 0) => { const gone = await p.locator('#text p', { hasText: text }).count(); await p.locator('#text p', { hasText: text }).nth(nth).evaluate(e => { const r = document.createRange(); r.selectNodeContents(e); getSelection().removeAllRanges(); getSelection().addRange(r); document.dispatchEvent(new MouseEvent('mouseup')); }); await p.click('#brush'); await until(async () => (await p.locator('#text > p').count()) >= 0 && (await p.locator('#text p', { hasText: text }).count()) === gone - 1); };
    const back = async (p, text) => { const n = await p.locator('.ghost').count(); await p.locator('.ghost', { hasText: text }).locator('button').click(); await until(async () => (await p.locator('.ghost').count()) === n - 1); };
    for (const gone of [['Two', 'Same'], ['Same', 'Two']]) for (const returns of [['Two', 'Same'], ['Same', 'Two']]) {
        await writeFile('Order.md', start); await probe.evaluate(() => new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => { const t = r.result.transaction('settings', 'readwrite'); t.objectStore('settings').delete('removed:one:Order.md'); t.oncomplete = () => { r.result.close(); ok(); }; }; }));
        const p = await read('Order.md');
        for (const word of gone) await brush(p, word);
        const q = await read('Order.md'); // the other twin is still in the file
        await q.click('#show-removed'); assert.deepEqual((await q.locator('.ghost p').allInnerTexts()), ['Two second line.', 'Same twin line.']);
        for (const word of returns) await back(q, word);
        await is(start); await p.close(); await q.close();
    }
});
test('a picture can be double-clicked away and brought back, in a web page', async () => {
    await setSetting('format', 'html');
    const { name } = await press('/lazy'); const p = await read(name); const start = await readFile(probe, name);
    await p.locator('#text img').first().dblclick(); await p.waitForTimeout(300); await p.locator('#brush').click(); await p.locator('#removed').waitFor();
    await until(async () => (await readFile(probe, name)).split('data:image').length === start.split('data:image').length - 1);
    const q = await read(name); await q.click('#show-removed'); await until(async () => (await q.locator('.ghost img').evaluate(i => i.naturalWidth)) > 0);
    assert.ok(await q.locator('.ghost img').evaluate(i => i.naturalWidth) > 0);
    if (process.env.SHOTS) await q.screenshot({ path: `${process.env.SHOTS}/removed.png` });
    await q.locator('.ghost button').click(); await until(async () => (await readFile(probe, name)) === start); assert.equal(await readFile(probe, name), start);
});
for (const format of ['md', 'html']) test(`brush, Undo, Show what was removed and Bring back (${format})`, async () => {
    await setSetting('format', format);
    const { name } = await press(format === 'md' ? '/plain' : '/lazy'); const p = await read(name);
    const start = await readFile(probe, name), text = async () => format === 'md' ? readFile(probe, name) : source(await readFile(probe, name));
    await select(p, 'paragraph 2 says', 'paragraph 3 says'); await p.hover('#brush'); assert.equal(await p.locator('#text .doomed').count(), 2, 'both paragraphs are outlined');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/delete-${format}.png` });
    await p.click('#brush'); await p.locator('#removed').waitFor();
    assert.ok(!(await text()).includes(words(2)) && !(await text()).includes(words(3)) && (await text()).includes(words(4)));
    assert.equal(await p.locator('#text p', { hasText: 'only paragraph 2 says' }).count(), 0);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/undo-${format}.png` });
    await p.locator('#toast button').click(); await until(async () => (await readFile(probe, name)) === start);
    assert.equal(await readFile(probe, name), start, 'Undo puts the file back exactly');
    await select(p, 'paragraph 1 says', 'paragraph 1 says'); await p.click('#brush'); await p.locator('#removed').waitFor();
    await select(p, 'paragraph 4 says', 'paragraph 4 says'); await p.click('#brush'); await until(async () => !(await text()).includes(words(4)));
    const again = await read(name); // still there after closing the tab
    assert.match(await again.locator('#removed').innerText(), /deleted 2 parts/); assert.equal(await again.locator('.ghost').count(), 0);
    await again.click('#show-removed'); assert.equal(await again.locator('.ghost').count(), 2);
    assert.match(await again.locator('#text > *').first().innerText(), /only paragraph 1 says/);
    await again.locator('.ghost button').first().click(); await until(async () => (await again.locator('.ghost').count()) === 1);
    await again.locator('.ghost button').first().click(); await until(async () => (await readFile(probe, name)) === start);
    assert.equal(await readFile(probe, name), start); assert.equal(await again.locator('#removed').isVisible(), false);
});
test('double-click highlights the paragraph, the handles move its ends, and it comes off', async () => {
    await writeFile('Drag.md', '# Drag\n\nAlpha bravo charlie delta echo foxtrot golf hotel.\n\nSecond paragraph here.\n');
    const p = await read('Drag.md'), is = async line => { await until(async () => (await readFile(probe, 'Drag.md')).split('\n')[2] === line); assert.equal((await readFile(probe, 'Drag.md')).split('\n')[2], line); };
    await p.locator('#text p').first().dblclick({ position: { x: 60, y: 12 } });
    await is('==Alpha bravo charlie delta echo foxtrot golf hotel.==');
    await p.locator('#grip-a').waitFor(); assert.equal(await p.locator('#pen').innerText(), 'Unhighlight');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/grips.png` });
    const at = word => p.evaluate(word => { const n = [...document.querySelectorAll('#text mark, #text p')].flatMap(e => [...e.childNodes]).find(n => n.nodeType === 3 && n.data.includes(word)), r = document.createRange(); r.setStart(n, n.data.indexOf(word) + 2); r.setEnd(n, n.data.indexOf(word) + 3); const b = r.getBoundingClientRect(); return { x: b.left, y: b.top + b.height / 2 }; }, word);
    const drag = async (grip, to) => { const b = await p.locator(grip).boundingBox(); await p.mouse.move(b.x + 1, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(to.x, to.y, { steps: 8 }); await p.mouse.up(); };
    await drag('#grip-a', await at('charlie')); await is('Alpha bravo ==charlie delta echo foxtrot golf hotel.==');
    await p.locator('#grip-b').waitFor(); await drag('#grip-b', await at('echo')); await is('Alpha bravo ==charlie delta echo== foxtrot golf hotel.');
    await p.locator('#pen', { hasText: 'Unhighlight' }).click(); await is('Alpha bravo charlie delta echo foxtrot golf hotel.');
});
test('a sign-up box in the middle of an article is left out, and the article around it stays', async () => {
    await setSetting('format', 'md');
    const { name } = await press('/signup'); const md = await readFile(probe, name);
    assert.ok(!/Want more|Sign up to get|Thanks for signing/.test(md), md);
    assert.ok(md.includes(words(3)) && md.includes(words(4)) && md.includes('our newsletter is mentioned in this sentence'), md);
});
test('a real sentence beside a sign-up form survives', async () => {
    await setSetting('format', 'md');
    const { name } = await press('/signup-tight'); const md = await readFile(probe, name);
    assert.ok(md.includes('must survive the clean up') && !md.includes('Sign up by email'), md);
});
