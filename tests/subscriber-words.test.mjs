// Ordinary articles mention subscribers, members and prices. None of that is a paywall unless the page is really selling this article.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { context, probe, words, readFile } from './browser.mjs';

const many = (tag, from, to) => Array.from({ length: to - from + 1 }, (_, i) => `<p>${tag} ${words(from + i)}</p>`).join('');
const PAID = '<script type="application/ld+json">{"@type":"NewsArticle","isAccessibleForFree":false}</script>';
const page = (title, body, head = '') => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${head}<style>.rest { display: none }</style></head><body><article><h1>${title}</h1>${body}</article></body></html>`;
const plan = 'The company announced a new plan for subscribers on Monday.';
const price = 'The new plan for subscribers costs $12 a month, up from $9.';
const access = 'A premium membership now costs $12 a month and gives unlimited access to the gym.';
const news = '<div><h3>Get our newsletter</h3><p>Delivered to your inbox.</p><button>Subscribe</button></div>';
const whole = {
    'Short mention': [`${many('Open', 1, 3)}<p>${plan}</p>${many('Open', 4, 6)}`, [plan]],
    'Linked mention': [`${many('Open', 1, 3)}<p>${words(7)} It has <a href="/x">a new plan for subscribers</a> this year.</p>${many('Open', 4, 6)}`, [words(7), 'a new plan for subscribers']],
    'Mention with price': [`${many('Open', 1, 3)}<p>${price}</p>${many('Open', 4, 6)}`, ['The new plan for subscribers costs', '12 a month, up from']],
    'Members only club': [`${many('Open', 1, 3)}<p>He joined a members-only club in the rest of this story about membership.</p>${many('Open', 4, 6)}`, ['members-only club']],
    'Beside a newsletter': [`${many('Open', 1, 3)}<div><p>${plan}</p><p>It starts in June.</p><p>Nobody asked for it.</p>${news}</div>${many('Open', 4, 6)}`, [plan, 'It starts in June', 'Nobody asked for it']],
    'Beside a plain button': [`${many('Open', 1, 3)}<div><p>${plan}</p><p>It starts in June.</p><button>Subscribe</button></div>${many('Open', 4, 6)}`, [plan, 'It starts in June']],
    'Paid and signed in': [`${many('Open', 1, 3)}<p>${plan}</p>${many('Open', 4, 6)}`, [plan], PAID],
    'Folded with mention': [`${many('Open', 1, 3)}<p>${plan}</p><p>${access}</p><h2>Questions</h2><div class="rest">${many('Folded', 10, 15)}</div>${many('Open', 4, 6)}`, [plan, 'unlimited access to the gym', `Folded ${words(10)}`, `Folded ${words(15)}`]],
};
const locked = {
    'Story with an offer': '<div><h3>This story is for subscribers</h3><p>Support our reporting.</p><button>Subscribe</button></div>',
    'Label for members': '<div><strong>For members only</strong><p>Join today for the price of a coffee.</p><a href="/join">Join now</a></div>',
    'Signed out line': '<div><p>This article is exclusive to paying subscribers. <a href="/in">Sign in</a></p></div>',
    'Label and hidden text': `<div class="rest">${many('Hidden', 10, 15)}</div><div><h3>Subscriber-only story</h3><p>Plans from $5 a month.</p><button>See plans</button></div>`,
};
locked['Offer in two boxes'] = '<div><div><h3>This article is for subscribers only</h3><button>Subscribe</button></div><p>Subscribe from $5 a month.</p></div>';
locked['Cut short'] = '<div><h3>Want the rest of this story?</h3><p>Plans from $5 a month.</p><button>Subscribe</button></div>';
const pages = {};
const at = title => '/' + title.toLowerCase().replaceAll(' ', '-');
for (const [t, [body, , head]] of Object.entries(whole)) pages[at(t)] = page(t, body, head);
for (const [t, offer] of Object.entries(locked)) pages[at(t)] = page(t, many('Open', 1, 3) + offer);
const server = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(pages[q.url] || 'no'); });
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());
async function save(title) {
    const tab = await context.newPage(), url = base + at(title); await tab.goto(url);
    await context.serviceWorkers()[0].evaluate(async url => { const t = (await chrome.tabs.query({})).find(t => t.url === url); chrome.action.onClicked.dispatch(t); }, url);
    await tab.waitForFunction(() => { const c = [...document.documentElement.children].at(-1)?.shadowRoot?.querySelector('strong'); return c && c.textContent !== 'Saving...'; }, null, { timeout: 8000 });
    const card = await tab.locator('.card').innerText(); await tab.close();
    return { card, md: await readFile(probe, `${title}.md`) };
}
for (const [title, [, kept]] of Object.entries(whole)) test(`kept whole: ${title}`, async () => {
    const { card, md } = await save(title);
    assert.doesNotMatch(card, /Saved part of it|paywall/); assert.ok(!md.includes('paywalled: true'), md);
    for (const text of [...kept, words(1), words(6)]) assert.ok(md.includes(text), `lost: ${text}\n${md}`);
});
for (const title of Object.keys(locked)) test(`still a paywall: ${title}`, async () => {
    const { card, md } = await save(title);
    assert.match(card, /Saved part of it/); assert.match(md, /paywalled: true/);
    assert.ok(md.includes(words(1)) && md.includes(words(3)), md);
    assert.ok(!/Hidden|for subscribers|members only|paying subscribers|Subscriber-only|rest of this|Join now|\$5/.test(md), md);
});
