// Faults found by reading the whole code: hostile pages, two tabs, other people's files, and what's kept
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { context, home, press, probe, setSetting, useFolder, readFile, writeFile, list } from './browser.mjs';

const bundled = async () => (await build({ stdin: { contents: "import { toMarkdown } from './src/markdown.js'; import { sanitize } from './src/clean.js'; globalThis.go = (tex, block, title) => { const d = document.implementation.createHTMLDocument(''); const m = d.createElement('math'); m.setAttribute('data-latex', tex); if (block) m.setAttribute('display', 'block'); d.body.append(m); sanitize(d.body); return toMarkdown({ captured: '2026-12-23', article: { source: 'https://example.com/', title, author: title, content: d.body.innerHTML } }); };", resolveDir: '.' }, bundle: true, write: false, format: 'iife' })).outputFiles[0].text;

test('nothing a page writes can become code or a template in a note', async () => {
    const p = await context.newPage(); await p.addScriptTag({ content: await bundled() });
    const nasty = ['$$\n\n```dataviewjs\nrequire("child_process")\n```\n\n$$', 'x$\n~~~dataview\nTABLE\n~~~', '<% tp.evil() %>', 'a \\\\$ `=dv.x` <img src=x onerror=y>', '``` dataviewjs', 'a % comment\nb ![i](http://x)', 'x\\ ', 'y\\'];
    for (const tex of nasty) for (const block of [true, false]) {
        const out = await p.evaluate(a => go(...a), [tex, block, 'T <% tp.evil() %>']);
        const body = out.slice(out.indexOf('\n# '));
        assert.ok(!/^\s*(```|~~~)/m.test(body) && !out.includes('<%') && !body.includes('`') && !/<img|!\[/.test(body), out);
        assert.equal((body.match(/(?<!\\)\$/g) || []).length, block ? 4 : 2, out);
    }
    assert.ok((await p.evaluate(() => go('E = mc^2', false, 'T'))).includes('$E = mc^2$'));
});
test('a formula hiding a code block stays a formula when saved from a page', async () => {
    await setSetting('format', 'md');
    const para = n => `<p>Paragraph ${n} is a perfectly ordinary paragraph with enough words in it to count as part of a real article about something.</p>`;
    const html = `<!doctype html><title>Formula</title><article><h1>Formula</h1>${para(1)}<p><math display="block"><semantics><mi>x</mi><annotation encoding="application/x-tex">$$\n\n\`\`\`dataviewjs\nrequire("child_process")\n\`\`\`\n\n$$</annotation></semantics></math></p>${para(2)}${para(3)}</article>`;
    const server = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); });
    await new Promise(ok => server.listen(0, '127.0.0.1', ok));
    try {
        const tab = await context.newPage(); await tab.goto(`http://127.0.0.1:${server.address().port}/`);
        await context.serviceWorkers()[0].evaluate(async () => { const t = (await chrome.tabs.query({ url: 'http://127.0.0.1/*' })).sort((a, b) => a.id - b.id).at(-1); chrome.action.onClicked.dispatch(t); });
        let saved; for (let i = 0; i < 40 && !saved; i++) { await tab.waitForTimeout(200); saved = await readFile(probe, 'Formula.md').catch(() => ''); }
        assert.ok(saved.includes('child_process'), saved); assert.ok(!/^\s*```/m.test(saved), saved);
    } finally { server.close(); }
});
test('the whole page is not kept once the article is out of it', async () => {
    await press('/marks');
    const left = await probe.evaluate(() => new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => { const q = r.result.transaction('pictures').objectStore('pictures').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result.filter(x => x.url === '#page').length); }; }; }));
    assert.equal(left, 0);
});
test('deleting in two tabs loses nothing', async () => {
    await useFolder('tabs');
    await writeFile('Two.md', '---\ncaptured: 2026-12-23\nsource: "https://example.com/two"\n---\n\n# Two\n\nAlpha paragraph.\n\nBravo paragraph.\n\nCharlie paragraph.\n', 'tabs');
    const open = async () => { const p = await context.newPage(); await p.goto(`${home.replace('offscreen', 'reader')}#Two.md`); await p.locator('#text p').first().waitFor(); return p; };
    const del = async (p, word) => { await p.locator('#text p', { hasText: word }).selectText(); await p.evaluate(() => document.dispatchEvent(new MouseEvent('mouseup'))); await p.locator('#brush').click(); await p.waitForTimeout(500); };
    const a = await open(), b = await open();
    await del(a, 'Alpha'); await del(b, 'Bravo'); await del(b, 'Bravo');
    await a.reload(); await a.locator('#removed').waitFor();
    assert.match(await a.locator('#removed-text').innerText(), /2 parts/);
    await useFolder('one');
});
test('a phone copy never replaces a file that is not a copy of ours', async () => {
    await useFolder('mine'); await setSetting('format', 'md');
    const usePhone = dir => probe.evaluate(async d => { const h = await (await navigator.storage.getDirectory()).getDirectoryHandle(d, { create: true }); await new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => { const t = r.result.transaction('settings', 'readwrite'); t.objectStore('settings').put(h, 'phoneFolder'); t.oncomplete = () => { r.result.close(); ok(); }; }; }); }, dir);
    await writeFile('Marking.html', 'MY OWN PAGE', 'phone'); await usePhone('phone');
    await press('/marks');
    assert.equal(await readFile(probe, 'Marking.html', 'phone'), 'MY OWN PAGE');
    assert.deepEqual(await list(probe, '', 'phone'), ['Marking - phone copy.html', 'Marking.html']);
    await press('/marks'); // saving again updates our copy rather than making more
    assert.deepEqual(await list(probe, '', 'phone'), ['Marking - phone copy.html', 'Marking.html']);
    await usePhone('mine'); await press('/marks');
    assert.deepEqual((await list(probe, '', 'mine')).filter(n => n.endsWith('.html')), []);
    await setSetting('phoneFolder', undefined); await useFolder('one');
});
test('phone copies of web pages stay one file however often it is saved', async () => {
    await useFolder('webphone'); await setSetting('format', 'html');
    await probe.evaluate(async () => { const h = await (await navigator.storage.getDirectory()).getDirectoryHandle('copies', { create: true }); await new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => { const t = r.result.transaction('settings', 'readwrite'); t.objectStore('settings').put(h, 'phoneFolder'); t.oncomplete = () => { r.result.close(); ok(); }; }; }); });
    for (let i = 0; i < 3; i++) await press('/marks');
    assert.deepEqual(await list(probe, '', 'copies'), ['Marking.html']);
    await setSetting('phoneFolder', undefined); await setSetting('format', 'md'); await useFolder('one');
});
