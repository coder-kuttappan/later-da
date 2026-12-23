import { test } from 'node:test';
import assert from 'node:assert/strict';
import { context, home, press, pressTab, readFile, writeFile, probe } from './browser.mjs';
const url = () => home.replace('offscreen', 'reader');
async function read(name) { const p = await context.newPage(); await p.goto(`${url()}#${encodeURIComponent(name)}`); await p.locator('#article').waitFor(); return p; }
// Selects from the first use of one bit of text to the end of another, then presses Highlight
async function highlight(p, from, to = from, nth = 0) {
    await p.evaluate(([from, to, nth]) => {
        const root = document.getElementById('text'), nodes = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) nodes.push(n);
        const all = nodes.map(n => n.data).join(''); let s = -1; for (let i = 0; i <= nth; i++) s = all.indexOf(from, s + 1); const e = all.indexOf(to, s) + to.length;
        const at = (o, end) => { for (const n of nodes) { if (end ? o <= n.length : o < n.length) return [n, o]; o -= n.length; } };
        const r = document.createRange(); r.setStart(...at(s)); r.setEnd(...at(e, true)); getSelection().removeAllRanges(); getSelection().addRange(r); document.dispatchEvent(new MouseEvent('mouseup'));
    }, [from, to, nth]);
    await p.locator('#pen').click(); await p.waitForTimeout(250);
}
const marks = p => p.locator('#text mark').allInnerTexts();

test('Read now opens the article, and Mark as read moves it', async () => {
    const r = await press('/lazy');
    const opened = context.waitForEvent('page'); await r.tab.locator('.card button.main').click();
    const p = await opened; await p.locator('#article').waitFor();
    assert.equal(await p.locator('#title').innerText(), 'Lazy pictures');
    assert.equal(await p.locator('#text img').evaluateAll(a => a.filter(i => i.src.startsWith('blob:') && i.naturalWidth > 0).length), 3);
    assert.match(await p.locator('#remote').innerText(), /still on the original website/);
    await p.click('#done'); await p.locator('#list').waitFor();
    assert.equal(await p.locator('[data-tab=unread] span').innerText(), '0'); assert.equal(await p.locator('[data-tab=read] span').innerText(), '1');
});
test('highlights go into the file and survive saving again', async () => {
    const { name } = await press('/marks'); const p = await read(name); const start = await readFile(probe, name);
    await highlight(p, 'quick brown', 'fox'); // starts outside the bold, ends inside it
    assert.ok((await readFile(probe, name)).includes('The ==quick **brown fox jumps**== over'), await readFile(probe, name));
    await highlight(p, 'lazy', 'costing $5 <'); // through a link, an ampersand, a dollar sign and a less-than
    assert.ok((await readFile(probe, name)).includes('==[lazy dog](https://example.com/a_%28b%29) & runs, then the quick brown bird, costing \\$5 &lt;=='), await readFile(probe, name));
    await highlight(p, 'goes on for long', undefined, 2); // the third of several identical phrases
    assert.ok((await readFile(probe, name)).split('\n').find(l => l.includes('only paragraph 3 says')).includes('==goes on for long=='));
    await highlight(p, 'quite a few', 'Another list'); // across two list items
    assert.equal((await marks(p)).length, 5);
    const marked = await readFile(probe, name);
    assert.equal(marked.replaceAll('==', ''), start.replaceAll('==', ''), 'only highlight marks may change');
    const again = await press('/marks'); assert.match(again.text, /Already saved/); assert.equal(await readFile(probe, name), marked);
    for (let n = 5; n > 0; n--) { await p.locator('#text mark').first().evaluate(m => m.focus()); await p.keyboard.press('Enter'); assert.equal(await p.locator('#pen').innerText(), 'Remove highlight'); assert.equal((await marks(p)).length, n); await p.locator('#pen').click(); await p.waitForFunction(n => document.querySelectorAll('#text mark').length === n, n - 1); }
    assert.equal(await readFile(probe, name), start);
});
test('overlapping highlights join up', async () => {
    await writeFile('Join.md', '# Join\n\nOne two three four five six.\n'); const p = await read('Join.md');
    await highlight(p, 'two three'); await highlight(p, 'three four five');
    assert.equal(await readFile(probe, 'Join.md'), '# Join\n\nOne ==two three four five== six.\n');
});
test('brackets and bold italics can be highlighted', async () => {
    await writeFile('Odd.md', '# Odd\n\nIn the past [people] did ***not know*** anything *at all, 2 * 3 is 6 [see].\n'); const p = await read('Odd.md');
    await highlight(p, 'past', '[people]'); await highlight(p, 'know', '3 is');
    assert.equal(await readFile(probe, 'Odd.md'), '# Odd\n\nIn the ==past [people]== did ==***not know*** anything *at all, 2 * 3 is== 6 [see].\n');
});
test('tables are refused, and a file changed elsewhere is never overwritten', async () => {
    const p = await read('Marking.md'); const before = await readFile(probe, 'Marking.md');
    await highlight(p, 'K', 'V'); assert.match(await p.locator('#toast').innerText(), /can't be highlighted/); assert.equal(await readFile(probe, 'Marking.md'), before);
    await writeFile('Marking.md', before + '\nAdded in Obsidian.\n'); await highlight(p, 'over the');
    assert.match(await p.locator('#toast').innerText(), /changed somewhere else/); assert.equal(await readFile(probe, 'Marking.md'), before + '\nAdded in Obsidian.\n');
});
test('older Readwise files and hostile files are shown safely', async () => {
    await writeFile('Old.md', '# Old\n\n![rw-book-cover](https://pics.example/c.jpg)\n\n## Metadata\n- Author: [[Someone]]\n- Full Title: An old one\n- URL: https://example.com/x\n\n## Full Document\n![](https://pics.example/a.jpg)\nFirst line here.\n\n<img src=x onerror="window.pwned=1"> [bad](javascript:alert(1)) <script>window.pwned=1</script> ![](../../secret.png)\n');
    const seen = []; context.on('request', r => { if (r.url().includes('pics.example')) seen.push(r.url()); });
    const p = await read('Old.md');
    assert.equal(await p.locator('#title').innerText(), 'An old one'); assert.match(await p.locator('#by').innerText(), /Someone.*example\.com/);
    assert.ok(!/Metadata|Full Title/.test(await p.locator('#text').innerText()));
    assert.equal(await p.evaluate(() => window.pwned), undefined); assert.equal(await p.locator('#text a').count(), 0);
    assert.deepEqual(seen, [], 'nothing contacts the website until asked');
    await p.goto(url()); await p.reload(); await p.locator('#list').waitFor();
    assert.ok(!(await p.locator('#rows').innerText()).includes('An old one')); await p.click('[data-tab=all]'); assert.ok((await p.locator('#rows').innerText()).includes('An old one'));
});
test('two reader tabs keep each other\'s marks', async () => {
    await press('/plain'); await press('/cover');
    const a = await read('Plain article.md'), b = await read('Cover picture.md');
    await a.click('#done'); await a.locator('#list').waitFor(); await b.evaluate(() => scrollTo(0, 99)); await b.waitForTimeout(700); await b.click('#done'); await b.locator('#list').waitFor();
    await b.click('[data-tab=read]'); const rows = await b.locator('#rows').innerText(); assert.ok(rows.includes('Plain article') && rows.includes('Cover picture'), rows);
});
test('the button opens the reader on a blank tab', async () => {
    const newest = () => probe.evaluate(async () => (await chrome.tabs.query({})).sort((a, b) => a.id - b.id).at(-1).id);
    const p = await context.newPage(); await pressTab({ id: await newest(), index: 0, url: 'chrome://newtab/' });
    await p.waitForURL(/reader\.html/, { timeout: 6000 }); await p.locator('#list').waitFor();
    // If Chrome doesn't say what the tab is, the reader opens beside it
    await context.newPage(); const opened = context.waitForEvent('page'); await pressTab({ id: await newest(), index: 0 }); await (await opened).waitForURL(/reader\.html/, { timeout: 6000 });
});
