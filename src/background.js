// The button. On an article it saves; on a blank tab it opens the reader.
import { putArticle, putPage } from './db.js';

const page = path => chrome.runtime.getURL(path);
const BLANK = /^(about:blank|(chrome|edge|brave|vivaldi|opera):\/\/(newtab|new-tab-page|startpage|vivaldi-webui\/startpage).*)$/;

chrome.action.onClicked.addListener(tab => press(tab));
chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === 'install') chrome.tabs.create({ url: page('save.html?welcome=1') }); });

async function press(tab) {
    const url = tab.url || tab.pendingUrl || '';
    if (BLANK.test(url) || url.startsWith(page(''))) return chrome.tabs.update(tab.id, { url: page('reader.html') });
    let copy;
    try {
        // Straight away: a stuck advert must not hold up the button
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['card.js'], injectImmediately: true });
        copy = (await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['snapshot.js'], injectImmediately: true }))[0].result;
    } catch (e) { console.warn('Could not read this page', e); }
    if (!copy?.html) return chrome.tabs.create({ url: page(`reader.html${url ? '?problem=page' : ''}`), index: tab.index + 1 });

    await card(tab.id, { state: 'saving' });
    const id = crypto.randomUUID();
    await putArticle({ id, captured: today(), savedAt: Date.now(), status: 'new', pageUrl: copy.url });
    await putPage(id, copy);
    let result = await ask({ type: 'save', id, tab: tab.id });
    // Pictures on the article's own site: the page may fetch those without any extra permission
    const own = (result.blocked || []).filter(u => new URL(u).origin === new URL(copy.url).origin);
    if (own.length) {
        try {
            const [{ result: items }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: fetchInPage, args: [own], injectImmediately: true });
            if (items?.length) result = { ...await ask({ type: 'keep', id: result.id, tab: tab.id, items }), outcome: result.outcome };
        } catch (e) { console.warn('The page is gone', e); }
    }
    await card(tab.id, result);
    if (result.state === 'folder' || result.state === 'allow') chrome.tabs.create({ url: page(`save.html?id=${result.id}`), index: tab.index + 1, openerTabId: tab.id });
}

async function ask(message) {
    try {
        if (!(await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length) {
            await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['DOM_PARSER', 'BLOBS'], justification: 'Reads the saved copy of the article and writes it to the chosen folder.' })
                .catch(e => { if (!/single offscreen/i.test(e.message)) throw e; });
        }
        return await chrome.runtime.sendMessage({ to: 'offscreen', ...message }) || { state: 'failed', message: 'No answer' };
    } catch (e) { console.error(e); return { state: 'failed', id: message.id, message: e.message }; }
}
const card = (tabId, state) => chrome.scripting.executeScript({ target: { tabId }, func: s => globalThis.articleSaverCard?.(s), args: [state], injectImmediately: true }).catch(() => {});

// Runs in the article's page
async function fetchInPage(urls) {
    const out = []; let total = 0;
    for (const url of urls) try {
        const r = await fetch(url, { signal: AbortSignal.timeout(15000), cache: 'force-cache' });
        const blob = r.ok && await r.blob();
        if (!blob || blob.size > 25e6 || (total += blob.size) > 40e6) continue;
        const data = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.onerror = no; f.readAsDataURL(blob); });
        out.push({ url, data });
    } catch { /* leave it linked */ }
    return out;
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (m.to !== 'background' || sender.id !== chrome.runtime.id) return;
    if (m.type === 'can-reach') { chrome.permissions.contains({ origins: [m.origin] }).then(reply); return true; }
    if (m.type === 'progress') card(m.tab, { state: 'saving', n: m.n, all: m.all });
    if (m.type === 'open' && sender.tab) {
        const where = { read: `reader.html?id=${encodeURIComponent(m.id)}`, list: 'reader.html', finish: `save.html?id=${encodeURIComponent(m.id)}` }[m.where];
        if (where) chrome.tabs.create({ url: page(where), index: sender.tab.index + 1, openerTabId: sender.tab.id });
    }
});
function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
