import { test } from 'node:test';
import assert from 'node:assert/strict';
import { context, home, words, press, readFile, list, setFolder } from './browser.mjs';

test('a malicious page gets nothing through', async () => {
    const { saver, name } = await press('/evil');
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
test('a page with no article says so', async () => { assert.match((await press('/short')).text, /couldn't find an article/); });
