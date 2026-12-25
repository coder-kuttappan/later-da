// Saving an article again never throws away paragraphs the earlier copy had
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { context, probe, words, list, readFile } from './browser.mjs';

const page = (from, to) => `<!doctype html><html><head><meta charset="utf-8"><title>Saved twice</title><link rel="canonical" href="/saved-twice"></head><body><article><h1>Saved twice</h1>${Array.from({ length: to - from + 1 }, (_, i) => `<p>${words(from + i)}</p>`).join('')}</article></body></html>`;
const pages = { '/all': page(1, 6), '/fewer': page(1, 5), '/more': page(1, 7) };
async function save(base, path) {
    const tab = await context.newPage(); await tab.goto(base + path);
    await context.serviceWorkers()[0].evaluate(async url => { const t = (await chrome.tabs.query({})).filter(t => t.url === url).sort((a, b) => a.id - b.id).at(-1); chrome.action.onClicked.dispatch(t); }, base + path);
    await tab.waitForFunction(() => { const c = [...document.documentElement.children].at(-1)?.shadowRoot?.querySelector('strong'); return c && c.textContent !== 'Saving...'; }, null, { timeout: 8000 });
    return tab.locator('.card').innerText();
}
test('a second save that is missing a paragraph keeps both copies, and says so', async () => {
    const server = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(pages[q.url] || 'no'); });
    await new Promise(ok => server.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
        await save(base, '/all');
        const md = async () => (await list(probe, '')).filter(n => n.startsWith('Saved twice'));
        assert.deepEqual(await md(), ['Saved twice.md']);
        assert.match(await save(base, '/fewer'), /missing parts of your earlier one/);
        assert.deepEqual(await md(), ['Saved twice 2.md', 'Saved twice.md']);
        assert.ok((await readFile(probe, 'Saved twice.md')).includes(words(6)), 'the earlier copy still has paragraph 6');
        // A copy with everything the earlier one had, and more, still updates it
        await save(base, '/more');
        assert.ok((await readFile(probe, 'Saved twice.md')).includes(words(7)));
        assert.deepEqual(await md(), ['Saved twice 2.md', 'Saved twice.md']);
    } finally { server.close(); }
});

test('short lines are not thrown away by a much shorter copy', async () => {
    const lines = n => `<!doctype html><html><head><meta charset="utf-8"><title>Short lines</title><link rel="canonical" href="/short-lines"></head><body><article><h1>Short lines</h1>${Array.from({ length: n }, (_, i) => `<p>Short line number ${i + 1} of the poem.</p>`).join('')}</article></body></html>`;
    const server = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(lines(q.url === '/all' ? 20 : 7)); });
    await new Promise(ok => server.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
        await save(base, '/all'); await save(base, '/half');
        assert.ok((await readFile(probe, 'Short lines.md')).includes('number 20 '));
        assert.deepEqual((await list(probe, '')).filter(n => n.startsWith('Short lines')), ['Short lines 2.md', 'Short lines.md']);
    } finally { server.close(); }
});
