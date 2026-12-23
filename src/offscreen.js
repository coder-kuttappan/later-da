// A page nobody sees. The background part can't read HTML or keep a folder open, so it asks this one.
import { processArticle } from './core.js';
import { keepFromPage } from './pictures.js';

chrome.runtime.onMessage.addListener((m, _, reply) => {
    if (m.to !== 'offscreen') return;
    (async () => {
        if (m.type === 'keep') await keepFromPage(m.id, m.items);
        return processArticle(m.id, (n, all) => chrome.runtime.sendMessage({ to: 'background', type: 'progress', tab: m.tab, n, all }).catch(() => {}));
    })().then(reply, e => { console.error(e); reply({ state: 'failed', message: e.message }); });
    return true;
});
