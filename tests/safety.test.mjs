import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words, press, readFile, probe } from './browser.mjs';

test('a malicious page gets nothing through', async () => {
    const { saver, name, tab } = await press('/evil');
    const md = await readFile(saver, name);
    assert.ok(!/javascript:|obsidian:|onclick|onerror|<iframe|<form|<svg|<script/i.test(md), md);
    assert.equal(await saver.evaluate(() => window.pwned ?? window.ran), undefined);
    assert.ok(md.includes(words(5)));
});
test('the three known Defuddle bugs are worked around', async () => {
    let r = await press('/pagination'); let md = await readFile(r.saver, r.name);
    for (let i = 1; i <= 6; i++) assert.ok(md.includes(words(i)));
    r = await press('/postlist'); assert.ok((await readFile(r.saver, r.name)).includes('Lack of mentorship'));
    r = await press('/author'); assert.match(await readFile(r.saver, r.name), /!\[Portrait\]\(images\//);
});
test('a short list near the end is kept, with nothing added', async () => {
    const { saver, name } = await press('/shortlist'); const md = await readFile(saver, name);
    assert.match(md, /- +Two cups of rice\n- +Salt\n/); assert.ok(!md.includes('keep.') && !md.includes('\u2063'));
});
test('a page with no article says so', async () => { assert.match((await press('/short')).text, /No article found/); });
test('a late picture count never replaces the result', async () => {
    const { tab } = await press('/plain');
    await probe.evaluate(async url => { const t = (await chrome.tabs.query({})).find(t => t.url === url); await chrome.scripting.executeScript({ target: { tabId: t.id }, func: () => globalThis.articleSaverCard({ state: 'saving', n: 3, all: 4 }) }); }, tab.url());
    assert.match(await tab.locator('.card').innerText(), /^Saved/);
});
