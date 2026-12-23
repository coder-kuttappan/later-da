// Runs the real extension in a throwaway browser, saving into a private browser folder. Never touches real files.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, readdir, readFile as readDisk } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

async function browserPath() {
    if (process.env.CHROMIUM) return process.env.CHROMIUM;
    const cache = join(homedir(), 'Library/Caches/ms-playwright');
    const dir = (await readdir(cache)).filter(d => /^chromium-\d+$/.test(d)).sort().pop();
    const app = join(cache, dir, 'chrome-mac-arm64');
    const name = (await readdir(app)).find(f => f.endsWith('.app'));
    return join(app, name, 'Contents/MacOS', name.replace('.app', ''));
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP4z8CABzGMSjNgCRYAt8pjnQuW3PMAAAAASUVORK5CYII=', 'base64');
export const words = n => `Paragraph ${n} says something that only paragraph ${n} says, and it goes on for long enough that any sensible reader would call it part of the article. It has a second sentence, too.`;
const paras = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => `<p>${words(a + i)}</p>`).join('\n');
const page = (title, body, head = '') => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${head}</head><body><nav><a href="/">Home</a></nav><article><h1>${title}</h1>${body}</article><footer>Contact</footer></body></html>`;
const pages = {
    '/plain': page('Plain article', paras(1, 6)),
    '/title': page('He said: &quot;It\'s 50% / done&quot; #1?', paras(1, 6)),
    '/lazy': page('Lazy pictures', `${paras(1, 3)}
        <p><img class="lazy" width="600" height="400" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-src="/pic/one.jpg" alt="First [photo]"></p>${paras(4, 5)}
        <p><img width="600" height="400" src="/pic/placeholder.png" data-srcset="/pic/small 400w, /pic/two?url=x.jpg&amp;w=1200 1200w, /pic/huge 5000w" alt="Second"></p>${paras(6, 7)}
        <p><img width="600" height="400" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Third"><noscript><img src="/pic/three" alt="Third"></noscript></p>${paras(8, 9)}
        <p><img width="600" height="400" src="/missing.png" alt="Gone"></p>${paras(10, 11)}`),
    '/rich': page('Rich article', `${paras(1, 3)}<h2>A table</h2><table><tr><th>Name</th><th>Amount</th></tr><tr><td>Tea | coffee</td><td>$5</td></tr></table>${paras(4, 5)}
        <pre><code class="language-js">if (a &lt; b) {\n    run("&lt;% x %&gt;");\n}</code></pre>${paras(6, 7)}<pre><code class="language-dataviewjs">dv.pages()</code></pre>
        <p>Compare 1 &lt; 2 and write &lt;iframe src="https://evil.example"&gt; in #prose, or [[a link]] and ==this==. ${words(20)}</p>
        <ul><li>First thing in the list</li><li>Second thing in the list</li></ul>${paras(8, 9)}`),
    '/evil': page('Evil article', `${paras(1, 4)}<p onclick="window.pwned=1">${words(21)} <a href="javascript:window.pwned=1">bad link</a> <a href="obsidian://open?vault=x">app link</a></p>
        <img src="x" onerror="window.pwned=1"><iframe src="https://evil.example/"></iframe><form action="https://evil.example"><input name="q"></form><svg onload="window.pwned=1"></svg>
        <p><img src="http://192.168.1.1/logo.png" width="500" height="300" alt="router"></p>${paras(5, 8)}<script>window.ran = (window.ran || 0) + 1</script>`),
    '/pagination': `<!doctype html><html><head><title>Three Cases</title></head><body><main class="main"><article><header><h1>Three Cases</h1></header><div class="article-body pagination-first">${paras(1, 6)}</div></article></main></body></html>`,
    '/postlist': page('Post list', `<div class="section-content">${paras(1, 3)}<ul class="postList"><li class="graf--li">Lack of mentorship for new writers and editors</li><li class="graf--li">No editor or position specific to the web</li></ul>${paras(4, 6)}</div>`),
    '/author': page('Author photo', `${paras(1, 3)}<p><img src="/pic/author/portrait-425.jpg" width="425" height="300" alt="Portrait"></p>${paras(4, 6)}`),
    '/shortlist': page('Short list', `${paras(1, 7)}<ul><li>Two cups of rice</li><li>Salt</li></ul>${paras(8, 9)}`),
    '/cover': page('Cover picture', `<p><img src="/pic/cover.jpg" width="725" height="480" alt="Cover"></p>${paras(1, 6)}`, '<meta property="og:image" content="/pic/cover.jpg">'),
    '/same-a': page('First of two', paras(1, 6), '<link rel="canonical" href="/same">'),
    '/same-b': page('Second of two', paras(11, 16), '<link rel="canonical" href="/same">'),
    '/footnotes': page('Footnotes', `${paras(1, 5)}<p>${words(30)}<sup id="fnref1"><a href="#fn1">1</a></sup></p><ol class="footnotes"><li id="fn1"><p>The first note.</p></li><li id="fn2"><p>Another note</p></li></ol>`),
    '/slow': page('Slow picture', `${paras(1, 3)}<p><img src="/pic/slow" width="600" height="400" alt="Slow"></p>${paras(4, 6)}`),
    '/percent': page('100% of (this) [title] മലയാളം', `${paras(1, 3)}<p><img src="/pic/a.jpg" width="600" height="400" alt="One"></p>${paras(4, 6)}`),
    '/twin-a': page('Twins', `${paras(1, 3)}<p><img src="/pic/a.jpg" width="600" height="400" alt="A"></p>${paras(4, 6)}`),
    '/twin-b': page('Twins', `${paras(31, 33)}<p><img src="/pic/b.jpg" width="600" height="400" alt="B"></p>${paras(34, 36)}`),
    '/marks': page('Marking', `<p>The quick <strong>brown fox jumps</strong> over the <a href="https://example.com/a_(b)">lazy dog</a> &amp; runs, then the quick brown bird, costing $5 &lt; $6 and snake_case too.</p>${paras(1, 5)}<ul><li>A list item that has quite a few words in it, to be kept.</li><li>Another list item that also has enough words, to be kept.</li></ul>${paras(6, 7)}<table><tr><th>K</th><th>V</th></tr><tr><td>a</td><td>b</td></tr></table>${paras(8, 9)}`),
    '/paywall': `<!doctype html><html><head><title>Paid article</title><script type="application/ld+json">{"@type":"NewsArticle","isAccessibleForFree":"False","hasPart":{"@type":"WebPageElement","isAccessibleForFree":"False","cssSelector":".paywall-locker"}}</script></head><body><header>Already a subscriber? Sign in</header><article><h1>Paid article</h1><div class="article__body paywall-locker">${paras(1, 2)}<div class="hidden-part" style="display:none">${paras(3, 9)}</div><div><img src="/pic/logo.png" width="200" height="60" alt="Site Pro"><h2>Read the full article with Site Pro</h2><p>Join Site Pro for unlimited, ad-free article reading.</p><div><img src="/pic/i.png" width="200" height="200"><span>Exclusive content</span></div><p>Monthly</p><p>$3 for first 90 days</p><button>Subscribe now</button></div><p>The author is a professor who writes about many things, and this short biography is long enough that it has to count as real text on the page, because it goes on and on for rather more than two hundred letters altogether.</p></div></article></body></html>`,
    '/subscriber': page('Paid and signed in', `<header>Already a subscriber? Sign in to continue reading</header>${paras(1, 9)}<p>Subscribe to our newsletter for $0 a month.</p>`, '<script type="application/ld+json">{"@type":"NewsArticle","isAccessibleForFree":false}</script>'),
    '/about-paywalls': page('About paywalls', `${paras(1, 4)}<p>Sites often say "subscribe to continue reading", and charge $5 a month for it, which this writer thinks is perfectly fair, since writing costs money and somebody has to pay for all of those words, whether through adverts, through donations or through a subscription.</p>${paras(5, 8)}`),
    '/signup': page('Signup box', `<div class="body">${paras(1, 3)}<div><div><h3>Want more Letters?</h3><p>Sign up to get our best articles emailed to you.</p></div><div><div class="marketo--form-wrapper"><div>Loading form...</div><h4>Thanks for signing up.</h4><form></form></div></div></div>${paras(4, 6)}<p>By the way, our newsletter is mentioned in this sentence and it is part of the article.</p></div>`),
    '/signup-tight': page('Signup beside text', `<div class="body">${paras(1, 3)}<div><p>This short but real sentence of the article sits in the very same wrapper as the sign-up form, and it must survive the clean up.</p><form><h3>Subscribe</h3><p>Sign up by email.</p></form></div>${paras(4, 6)}</div>`),
    '/short': '<!doctype html><title>Menu</title><nav><a href="/">Home</a></nav>',
};
let server, worker, profile;
export let probe;
export let context, home, base;
before(async () => {
    server = createServer((req, res) => {
        const path = req.url.split('?')[0];
        if (path === '/pic/slow') return void setTimeout(() => { res.end(PNG); }, 2500);
        if (path.startsWith('/pic/')) { res.setHeader('content-type', 'application/octet-stream'); return res.end(PNG); }
        res.statusCode = pages[path] ? 200 : 404;
        res.setHeader('content-type', 'text/html'); res.end(pages[path] || 'no');
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;
    profile = await mkdtemp(join(tmpdir(), 'article-saver-test-'));
    const ext = new URL(`../${process.env.EXT || 'dist-test'}`, import.meta.url).pathname;
    context = await chromium.launchPersistentContext(profile, { executablePath: await browserPath(), headless: false, timeout: 20000, args: ['--headless=new', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
    context.setDefaultTimeout(10000);
    // The manifest's fixed key decides the extension's address
    const { key } = JSON.parse(await readDisk(`${ext}/manifest.json`));
    const id = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32).replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16)));
    home = `chrome-extension://${id}/offscreen.html`;
    const p = await context.newPage();
    for (let i = 0; ; i++) try { await p.goto(home); break; } catch (e) { if (i > 20) throw e; await new Promise(r => setTimeout(r, 250)); }
    await p.evaluate(setFolder, 'one');
    for (let i = 0; !(worker = context.serviceWorkers()[0]); i++) { if (i > 40) throw new Error('the background part never started'); await new Promise(r => setTimeout(r, 250)); }
    probe = p;
});
after(async () => { await context?.close(); server?.close(); if (profile) await rm(profile, { recursive: true, force: true }); });

async function setFolder(name) {
    const root = await navigator.storage.getDirectory();
    const handle = name && await root.getDirectoryHandle(name, { create: true });
    await new Promise((ok, no) => {
        const r = indexedDB.open('article-saver', 1);
        r.onsuccess = () => { const tx = r.result.transaction('settings', 'readwrite'); const s = tx.objectStore('settings'); handle ? s.put(handle, 'folder') : s.delete('folder'); s.put(name || '', 'folderId'); tx.oncomplete = () => { r.result.close(); ok(); }; tx.onerror = no; };
    });
}
// Presses the button on a page. "saver" is an extension page for looking at files; "tab" is the article, with the card on it.
export async function press(path, finish = true) {
    const tab = await context.newPage();
    await tab.goto(base + path, { waitUntil: 'load' });
    const before = await tab.content();
    await worker.evaluate(async url => { const t = (await chrome.tabs.query({ url: url + '*' })).filter(t => t.url === url).sort((a, b) => a.id - b.id).at(-1); chrome.action.onClicked.dispatch(t); }, base + path);
    if (finish === 'twice') await worker.evaluate(async url => { const t = (await chrome.tabs.query({ url: url + '*' })).find(t => t.url === url); chrome.action.onClicked.dispatch(t); chrome.action.onClicked.dispatch(t); }, base + path);
    if (!finish) return { tab, saver: probe };
    await tab.waitForFunction(() => { const c = [...document.documentElement.children].at(-1)?.shadowRoot?.querySelector('strong'); return c && c.textContent !== 'Saving...'; }, null, { timeout: 8000 });
    const text = await tab.locator('.card').innerText();
    assert.equal(await tab.evaluate(() => { const c = document.documentElement.cloneNode(true); c.lastElementChild.remove(); return '<!DOCTYPE html>' + c.outerHTML; }), before, 'the live page was changed');
    const url = base + path;
    const record = await probe.evaluate(url => new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => { const q = r.result.transaction('articles').objectStore('articles').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result.filter(a => a.pageUrl === url).sort((a, b) => b.savedAt - a.savedAt).map(a => ({ id: a.id, file: a.file, status: a.status }))[0]); }; }; }), url);
    return { tab, saver: probe, text, id: record?.id, status: record?.status, name: record?.file?.name };
}
export const setSetting = (k, v) => probe.evaluate(([k, v]) => new Promise(ok => { const r = indexedDB.open('article-saver', 1); r.onsuccess = () => { const t = r.result.transaction('settings', 'readwrite'); t.objectStore('settings').put(v, k); t.oncomplete = () => { r.result.close(); ok(); }; }; }), [k, v]);
export const writeFile = (name, text, dir = 'one') => probe.evaluate(async ([n, t, d]) => { const f = await (await (await navigator.storage.getDirectory()).getDirectoryHandle(d, { create: true })).getFileHandle(n, { create: true }); const w = await f.createWritable(); await w.write(t); await w.close(); }, [name, text, dir]);
export const pressTab = tab => worker.evaluate(tab => { chrome.action.onClicked.dispatch(tab); }, tab);
export const useFolder = name => probe.evaluate(setFolder, name);
export const readFile = (p, name, dir = 'one') => p.evaluate(async ([n, d]) => (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle(d)).getFileHandle(n)).getFile()).text(), [name, dir]);
export const list = (p, sub, dir = 'one') => p.evaluate(async ([s, d]) => { let f = await (await navigator.storage.getDirectory()).getDirectoryHandle(d); for (const x of (s || '').split('/').filter(Boolean)) f = await f.getDirectoryHandle(x); const out = []; for await (const k of f.keys()) out.push(k); return out.sort(); }, [sub, dir]);

