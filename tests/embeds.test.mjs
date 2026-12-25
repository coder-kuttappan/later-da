// A tweet the article quotes is saved as a quote, with who posted it
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { context, probe, words, readFile } from './browser.mjs';

const tweet = '<blockquote class="twitter-tweet"><p lang="en" dir="ltr">The river turned orange overnight and nobody upstream will say why <a href="https://t.co/abc">pic.twitter.com/abc</a></p>&mdash; River Watch (@riverwatch) <a href="https://twitter.com/riverwatch/status/1?ref_src=twsrc%5Etfw">November 18, 2019</a></blockquote><script async src="https://platform.twitter.com/widgets.js"></script>';
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Orange river</title></head><body><article><h1>Orange river</h1><p>${words(1)}</p><p>${words(2)}</p><div class="social-media-embed">${tweet}</div><p>${words(3)}</p><p>${words(4)}</p></article></body></html>`;

test('an embedded tweet between paragraphs keeps its words and its author', async () => {
    const server = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); });
    await new Promise(ok => server.listen(0, '127.0.0.1', ok));
    try {
        const url = `http://127.0.0.1:${server.address().port}/river`;
        const tab = await context.newPage(); await tab.goto(url);
        await context.serviceWorkers()[0].evaluate(async url => { const t = (await chrome.tabs.query({})).filter(t => t.url === url).sort((a, b) => a.id - b.id).at(-1); chrome.action.onClicked.dispatch(t); }, url);
        await tab.waitForFunction(() => { const c = [...document.documentElement.children].at(-1)?.shadowRoot?.querySelector('strong'); return c && c.textContent !== 'Saving...'; }, null, { timeout: 8000 });
        const md = await readFile(probe, 'Orange river.md');
        assert.match(md, /^> The river turned orange overnight and nobody upstream will say why/m, md);
        assert.match(md, /^> — River Watch \(@riverwatch\)$/m, md);
        assert.ok(md.indexOf('turned orange') > md.indexOf(words(2)) && md.indexOf('turned orange') < md.indexOf(words(3)), 'the quote sits where it was');
    } finally { server.close(); }
});
