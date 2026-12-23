// The button. Take a copy of the page, store it, then open the save page, which does the rest.
import { putArticle } from './db.js';

chrome.action.onClicked.addListener(async tab => {
    let where = 'save.html?problem=page';
    try {
        // Straight away: a stuck advert must not hold up the button
        const [{ result: page }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['snapshot.js'], injectImmediately: true });
        if (page?.html) {
            const id = crypto.randomUUID();
            await putArticle({ id, captured: today(), savedAt: Date.now(), status: 'new', page });
            where = `save.html?id=${id}`;
        }
    } catch (e) { console.warn('Could not read this page', e); }
    chrome.tabs.create({ url: where, index: tab.index + 1, openerTabId: tab.id });
});
function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
