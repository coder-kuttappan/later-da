// Every screen in light and dark, on a computer and in a phone-sized window
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { context, home, press } from './browser.mjs';
const at = p => home.replace('offscreen.html', p);

test('the screens fit and have no errors', async () => {
    const saved = await press('/marks'); await press('/lazy');
    const shot = async (p, n) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); };
    await saved.tab.setViewportSize({ width: 1000, height: 500 }); await shot(saved.tab, 'card');
    const views = { welcome: at('save.html?welcome=1&change=1'), list: at('reader.html'), article: at(`reader.html?id=${saved.id}`), saved: at(`save.html?id=${saved.id}`) };
    const ready = { welcome: '#choose', list: '#rows a', article: '#text p', saved: '#read' };
    await Promise.all(Object.entries(views).map(async ([name, url]) => {
        const p = await context.newPage(), problems = [];
        p.on('pageerror', e => problems.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) problems.push(m.text()); });
        for (const colorScheme of ['light', 'dark']) for (const width of [390, 1200]) {
            await p.setViewportSize({ width, height: 800 }); await p.emulateMedia({ colorScheme }); await p.goto(url); await p.locator(ready[name]).first().waitFor();
            assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${name} scrolls sideways at ${width}`);
            await shot(p, `${name}-${colorScheme}-${width}`);
        }
        if (name === 'article') { for (let i = 0; i < 9; i++) await p.locator('#bigger').click({ force: true }).catch(() => {}); await p.setViewportSize({ width: 390, height: 800 }); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'largest text scrolls sideways'); await shot(p, 'article-largest'); }
        if (name === 'list') { await p.click('#settings-button'); await p.locator('#settings').waitFor(); await shot(p, 'settings'); }
        assert.deepEqual(problems, []);
    }));
});
