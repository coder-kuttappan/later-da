// The saved card going away by itself, and the reader's wide view
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { context, home, press, useFolder, writeFile } from './browser.mjs';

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
    const narrow = await width(); await p.click('#wide');
    assert.ok(await width() > narrow + 400); assert.equal(await p.locator('#wide').getAttribute('aria-pressed'), 'true');
    await p.reload(); await p.locator('#text p').first().waitFor(); assert.ok(await width() > narrow + 400);
    for (const colorScheme of ['dark', 'light']) { await p.emulateMedia({ colorScheme }); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/wide-${colorScheme}.png` }); }
    await p.setViewportSize({ width: 390, height: 800 }); assert.equal(await p.locator('#wide').isVisible(), false);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await p.setViewportSize({ width: 1400, height: 800 }); await p.click('#narrow'); assert.equal(await width(), narrow);
});
test('changing width or text size halfway down keeps your place', async () => {
    const saved = await press('/marks'); const p = await context.newPage(); await p.setViewportSize({ width: 1400, height: 500 });
    await p.goto(home.replace('offscreen.html', `reader.html?id=${saved.id}`)); await p.locator('#text p').first().waitFor();
    await p.evaluate(() => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) / 2));
    const here = () => p.evaluate(() => { const all = [...document.querySelectorAll('#text > *')]; const i = all.findIndex(e => e.getBoundingClientRect().bottom > 80); return [i, Math.round(all[i].getBoundingClientRect().top)]; });
    for (const button of ['#wide', '#narrow', '#bigger', '#smaller']) {
        const [i, top] = await here(); await p.click(button); await p.waitForTimeout(150);
        const now = await p.evaluate(i => Math.round(document.querySelectorAll('#text > *')[i].getBoundingClientRect().top), i);
        assert.ok(Math.abs(now - top) < 40, `${button}: the paragraph moved from ${top} to ${now}`);
    }
});
test('with five or more waiting, Kuttappan asks when', async () => {
    await useFolder('nag'); const p = await context.newPage();
    for (const n of [1, 2, 3, 4]) await writeFile(`Waiting ${n}.md`, `---\nsource: "https://example.com/${n}"\ncaptured: 2026-12-20\n---\n\n# Waiting ${n}\n\nText.\n`, 'nag');
    await p.goto(home.replace('offscreen.html', 'reader.html')); await p.locator('#rows li').nth(3).waitFor();
    assert.equal(await p.locator('#nag').isVisible(), false);
    await writeFile('Waiting 5.md', '---\nsource: "https://example.com/5"\ncaptured: 2026-12-20\n---\n\n# Waiting 5\n\nText.\n', 'nag');
    await p.reload(); await p.locator('#rows li').nth(4).waitFor();
    assert.equal(await p.locator('#nag').innerText(), 'Like when, da?');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/nag.png` });
    await p.click('[data-tab=read]'); assert.equal(await p.locator('#nag').isVisible(), false);
    await useFolder('one');
});
