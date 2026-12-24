// Deleting a paragraph never loses it, even if storing the deleted part fails midway
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { context, home, readFile, writeFile } from './browser.mjs';

test('a paragraph whose deleted copy cannot be stored stays in the file', async () => {
    await writeFile('Kept.md', '---\ncaptured: 2026-12-24\nsource: "https://example.com/kept"\n---\n\n# Kept\n\nAlpha paragraph.\n\nBravo paragraph.\n\nCharlie paragraph.\n');
    const p = await context.newPage(); await p.goto(`${home.replace('offscreen', 'reader')}#Kept.md`); await p.locator('#text p').first().waitFor();
    // Storage refuses the deleted part, as it would when Chrome closes or the disk is full at that moment
    await p.evaluate(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (String(k).startsWith('removed:')) throw new DOMException('The disk is full', 'QuotaExceededError'); return put.call(this, v, k); }; });
    await p.locator('#text p', { hasText: 'Bravo' }).selectText(); await p.evaluate(() => document.dispatchEvent(new MouseEvent('mouseup')));
    await p.locator('#brush').click(); await p.locator('#toast').waitFor();
    assert.match(await p.locator('#toast').innerText(), /didn't save/);
    assert.ok((await readFile(p, 'Kept.md')).includes('Bravo paragraph.'));
});
