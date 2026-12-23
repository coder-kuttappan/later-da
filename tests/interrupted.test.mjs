// The button was pressed, then Chrome closed before the article was taken out of the page
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words, press, list, probe } from './browser.mjs';

const pageCopy = id => probe.evaluate(id => new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => { const q = r.result.transaction('pictures').objectStore('pictures').get([id, '#page']); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; }), id);

test('an article left half-saved when Chrome closed is saved later, and its page copy goes', async () => {
    const html = `<!doctype html><html><head><title>Cut short</title></head><body><article><h1>Cut short</h1>${[1, 2, 3, 4, 5, 6].map(n => `<p>${words(n)}</p>`).join('')}</article></body></html>`;
    await probe.evaluate(html => new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => {
        const t = r.result.transaction(['articles', 'pictures'], 'readwrite');
        t.objectStore('articles').put({ id: 'cut-short', captured: '2026-12-24', savedAt: Date.now() - 120000, status: 'new', pageUrl: 'https://example.com/cut-short' });
        t.objectStore('pictures').put({ article: 'cut-short', url: '#page', page: { url: 'https://example.com/cut-short', canonical: '', title: 'Cut short', paywalled: false, html } });
        t.oncomplete = () => { r.result.close(); ok(); };
    }; }), html);
    const r = await press('/plain');
    assert.match(r.text, /Also saved 1 article/);
    assert.ok((await list(probe, '')).includes('Cut short.md'));
    assert.equal(await pageCopy('cut-short'), undefined);
});
