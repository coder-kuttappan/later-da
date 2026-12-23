// The saved card going away by itself, and the reader's wide view
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { context, home, press } from './browser.mjs';

test('a plain Saved card goes away, but stays while pointed at', async () => {
    const { tab } = await press('/marks');
    assert.equal(await tab.locator('.card button', { hasText: 'Later' }).count(), 0);
    await tab.locator('.card').hover(); await tab.waitForTimeout(9000);
    assert.equal(await tab.locator('.card').count(), 1, 'went away while pointed at');
    await tab.mouse.move(1, 1); await tab.locator('.card').waitFor({ state: 'detached', timeout: 11000 });
});
test('Wide view is wider and stays chosen', async () => {
    const saved = await press('/signup'); const p = await context.newPage(); await p.setViewportSize({ width: 1400, height: 800 });
    await p.goto(home.replace('offscreen.html', `reader.html?id=${saved.id}`)); await p.locator('#text p').first().waitFor();
    const width = () => p.locator('.sheet').evaluate(e => e.getBoundingClientRect().width);
    const narrow = await width(); await p.click('#width');
    assert.ok(await width() > narrow + 400); assert.equal(await p.locator('#width').innerText(), 'Narrow');
    await p.reload(); await p.locator('#text p').first().waitFor(); assert.ok(await width() > narrow + 400);
    for (const colorScheme of ['dark', 'light']) { await p.emulateMedia({ colorScheme }); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/wide-${colorScheme}.png` }); }
    await p.setViewportSize({ width: 390, height: 800 }); assert.equal(await p.locator('#width').isVisible(), false);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await p.setViewportSize({ width: 1400, height: 800 }); await p.click('#width'); assert.equal(await width(), narrow);
});
