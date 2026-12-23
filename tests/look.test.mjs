// The save page in light and dark, on a computer and a phone-sized window
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { press } from './browser.mjs';

test('the save page fits, reads clearly and has no errors', async () => {
    const { saver } = await press('/lazy');
    const problems = [];
    saver.on('pageerror', e => problems.push(e.message));
    saver.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) problems.push(m.text()); });
    for (const colorScheme of ['light', 'dark']) for (const width of [390, 1200]) {
        await saver.setViewportSize({ width, height: 800 });
        await saver.emulateMedia({ colorScheme });
        await saver.reload();
        await saver.waitForFunction(() => document.getElementById('status')?.textContent === 'Saved');
        assert.equal(await saver.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `sideways scrolling at ${width}`);
        if (process.env.SHOTS) await saver.screenshot({ path: `${process.env.SHOTS}/${colorScheme}-${width}.png`, fullPage: true });
    }
    assert.deepEqual(problems, []);
});
