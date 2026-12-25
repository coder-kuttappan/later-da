// Text a paywall hides is never saved, even when the page doesn't label itself as paid; a folded-away section on a free page is kept
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { context, probe, words, readFile } from './browser.mjs';

const para = (n, tag) => `<p>${tag} ${words(n)}</p>`;
const many = (tag, from, to) => Array.from({ length: to - from + 1 }, (_, i) => para(from + i, tag)).join('');
const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>.rest, .answer { display: none }</style></head><body><article><h1>${title}</h1>${body}</article></body></html>`;
const passing = 'The new editor is rolling out for Plus subscribers this week.';
const pages = {
    '/mention': page('Passing mention', `${many('Open', 1, 3)}<p>${passing}</p><p>${words(4)} It is <a href="/x">rolling out for Plus subscribers</a> now.</p>`),
    '/premium': page('Premium story', `${many('Open', 1, 3)}<div class="rest">${many('Hidden', 4, 9)}</div><div><h3>This story is for Premium members</h3><p>Subscribe now for $5 a month.</p><button>Subscribe</button></div>`),
    '/unlimited': page('Unlimited story', `${many('Open', 1, 3)}<div class="rest">${many('Hidden', 4, 9)}</div><div><p>Get unlimited access for $1 a week.</p><button>Subscribe</button></div>`),
    '/folded': page('Folded story', `${many('Open', 1, 3)}<h2>Questions</h2><div class="answer">${many('Folded', 4, 9)}</div><div><h3>Get our newsletter</h3><p>Subscribe for free, delivered to your inbox every week.</p><form><input type="email"><button>Sign up</button></form></div>${para(10, 'Open')}`),
};
let server, base;
async function save(path) {
    const tab = await context.newPage(); await tab.goto(base + path);
    await context.serviceWorkers()[0].evaluate(async url => { const t = (await chrome.tabs.query({})).filter(t => t.url === url).sort((a, b) => a.id - b.id).at(-1); chrome.action.onClicked.dispatch(t); }, base + path);
    await tab.waitForFunction(() => { const c = [...document.documentElement.children].at(-1)?.shadowRoot?.querySelector('strong'); return c && c.textContent !== 'Saving...'; }, null, { timeout: 8000 });
    return tab.locator('.card').innerText();
}
test('hidden paid text is left out, with the offer, and the card says so', async () => {
    server = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(pages[q.url] || 'no'); });
    await new Promise(ok => server.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${server.address().port}`;
    for (const [path, title] of [['/premium', 'Premium story'], ['/unlimited', 'Unlimited story']]) {
        assert.match(await save(path), /Saved part of it/, path);
        const md = await readFile(probe, `${title}.md`);
        assert.ok(md.includes(words(1)) && !md.includes('Hidden'), md);
        assert.ok(!/Premium members|unlimited access/.test(md), md);
        assert.match(md, /paywalled: true/);
    }
});
test('a folded-away section beside a newsletter box is kept, with no paywall note', async () => {
    try {
        assert.doesNotMatch(await save('/folded'), /Saved part of it|paywall/);
        const md = await readFile(probe, 'Folded story.md');
        assert.ok(md.includes(`Folded ${words(4)}`) && md.includes(`Folded ${words(9)}`), md);
        assert.ok(!md.includes('paywalled: true'));
    } finally { server.close(); }
});

test('an article that only mentions subscribers is saved whole', async () => {
    const again = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(pages[q.url] || 'no'); });
    await new Promise(ok => again.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${again.address().port}`;
    try {
        assert.doesNotMatch(await save('/mention'), /Saved part of it|paywall/);
        const md = await readFile(probe, 'Passing mention.md');
        assert.ok(md.includes(passing) && md.includes(words(4).slice(0, 30)) && !md.includes('paywalled: true'), md);
    } finally { again.close(); }
});
