// The page for anything that needs a click on the extension's own ground: choosing a folder, Chrome's Allow, picture access.
import { getSetting, putSetting } from './db.js';
import { processArticle, finishWaiting, currentFolder, canUse } from './core.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
let id = params.get('id'), blocked = [], welcoming = params.has('welcome');
const SITES = { origins: ['https://*/*', 'http://*/*'] };
const ALL = ['choose', 'allow', 'retry', 'read', 'pictures-all', 'pictures', 'skip'];

function buttons(...on) { for (const b of ALL) $(b).classList.toggle('hidden', !on.includes(b)); }
function status(text, detail = '') { $('status').textContent = text; $('detail').textContent = detail; }
function note(text) { const li = document.createElement('li'); li.textContent = text; $('notes').append(li); }

async function askFolder() {
    status('Where should your articles live?', 'You choose once. Every article goes there as a normal file that you own.');
    $('how-to').classList.remove('hidden'); $('format').classList.remove('hidden'); buttons('choose'); say('Pick a folder. I\'ll wait.');
}
async function offerPictures() {
    if (await chrome.permissions.contains(SITES)) return finish();
    status('One more thing: pictures', 'Pictures often live on a different website from the article. To save them, I need permission to download from other sites.');
    note('Chrome will say this lets me "read and change all your data on all websites". That\'s its only wording for it. I use it to download pictures from articles you save, and nothing else.');
    note('If you skip this, the words still save, and some pictures stay as links. You can change your mind in the reader\'s settings.');
    buttons('pictures-all', 'skip'); say('It sounds dramatic. It\'s for the pictures.');
}
function finish() {
    welcoming = false; $('notes').replaceChildren();
    if (id) return save();
    status('You\'re ready', 'Open any article and press the Article Saver button. Press it on a blank tab to read what you\'ve saved.');
    note('Can\'t see the button? Click the puzzle piece next to Chrome\'s address bar, then the pin beside Article Saver.');
    buttons('read'); $('read').textContent = 'Open my reader'; say('Go on, find something worth keeping.');
}

async function save() {
    buttons(); $('notes').replaceChildren(); $('how-to').classList.add('hidden'); $('format').classList.add('hidden');
    status('Saving...');
    const r = await processArticle(id, (n, all) => { $('status').textContent = `Getting the pictures: ${n} of ${all}`; });
    if (r.id) { id = r.id; history.replaceState(null, '', `?id=${id}`); }
    if (r.title) {
        $('title').textContent = r.title;
        $('byline').textContent = [r.author, r.published, new URL(r.source).hostname.replace(/^www\./, '')].filter(Boolean).join(' · ');
    }
    blocked = r.blocked || [];
    if (r.state === 'folder') { welcoming = true; return askFolder(); }
    if (r.state === 'allow') { status('Chrome wants a yes from you', `It sometimes asks this again. Press the button, choose Allow, and I'll save into "${r.folder}".`); buttons('allow'); return say('One click. It\'s Chrome\'s rule, not mine.'); }
    if (r.state === 'failed') {
        status('That didn\'t save', r.gone ? `The folder "${r.folder}" has moved or been deleted. Choose it again.` : `Chrome said: ${r.message}`);
        buttons(r.gone ? 'choose' : 'retry'); return say('The article is safe here. The folder is the problem.');
    }
    if (r.state !== 'saved') { status('Nothing to save here', 'Open an article and press the button there.'); buttons('read'); $('read').textContent = 'Open my reader'; return say('I looked. It\'s all menu.'); }
    status(r.outcome === 'kept' ? 'Already saved' : 'Saved', r.name);
    if (r.pictures) note(`${r.got} of ${r.pictures} ${r.pictures === 1 ? 'picture' : 'pictures'} saved.`);
    if (r.failed) note(`${r.failed} couldn't be downloaded, so the file links to ${r.failed === 1 ? 'it' : 'them'} instead.`);
    if (r.paywalled) note('This article is behind a paywall, so only the part you could see was saved.');
    if (r.outcome === 'kept') note('You had highlighted or edited this file, so I left your version alone.');
    if (r.outcome === 'taken') note('A file with that name was already there, so I left it alone and used a new name.');
    if (r.alsoSaved) note(`Also saved ${r.alsoSaved} earlier ${r.alsoSaved === 1 ? 'article' : 'articles'} that had been waiting.`);
    if (blocked.length) {
        const hosts = [...new Set(blocked.map(u => new URL(u).host))];
        note(`${blocked.length} ${blocked.length === 1 ? 'picture is' : 'pictures are'} only linked for now. ${blocked.length === 1 ? 'It lives' : 'They live'} on ${hosts.length > 2 ? `${hosts.length} other sites` : hosts.join(' and ')}, and Chrome needs your permission to download from there.`);
    }
    buttons('read', ...(blocked.length ? ['pictures-all', 'pictures'] : []));
    $('read').textContent = 'Read now';
    say(blocked.length ? 'The words are home. The pictures need a permission slip.' : 'Saved. You own it now. The website may do what it likes.');
}

$('choose').onclick = $('change').onclick = async () => {
    let picked;
    try { picked = await showDirectoryPicker({ id: 'articles', mode: 'readwrite', startIn: 'documents' }); }
    catch (e) { if (e.name !== 'AbortError') status('Chrome couldn\'t open that folder', `${e.message} Try a folder inside Documents instead.`); return; }
    const { folder } = await currentFolder();
    // Asked once, with the first folder. Settings in the reader changes it.
    if (welcoming) await putSetting('format', document.querySelector('[name=format]:checked').value);
    if (!folder || !await folder.isSameEntry(picked)) { await putSetting('folder', picked); await putSetting('folderId', crypto.randomUUID()); }
    await showFolder(); $('how-to').classList.add('hidden'); $('format').classList.add('hidden');
    if (welcoming) await offerPictures(); else if (id) await save(); else { await finishWaiting(); finish(); }
};
$('allow').onclick = $('retry').onclick = async () => {
    const { folder } = await currentFolder();
    if (__TEST__) await putSetting('lapsed', false);
    if (await folder.requestPermission({ mode: 'readwrite' }) === 'granted') await save();
};
$('pictures-all').onclick = async () => { if (await chrome.permissions.request(SITES)) await finish(); };
$('pictures').onclick = async () => { if (await chrome.permissions.request({ origins: [...new Set(blocked.map(u => `${new URL(u).origin}/*`))] })) await save(); };
$('skip').onclick = () => finish();
$('read').onclick = () => { location.href = id ? `reader.html?id=${encodeURIComponent(id)}` : 'reader.html'; };

async function showFolder() {
    const folder = await getSetting('folder');
    $('where').classList.toggle('hidden', !folder);
    if (folder) $('folder').textContent = folder.name || 'chosen';
}
(async () => {
    await showFolder();
    if (id) return save();
    const { folder } = await currentFolder();
    if (!folder) { welcoming = true; return askFolder(); }
    if (params.has('change')) { status('Change your folder', 'Articles you\'ve already saved stay where they are. New ones go to the folder you choose.'); say('Moving house? The old place keeps its things.'); return buttons('choose'); }
    if (await canUse(folder)) await finishWaiting();
    finish();
})().catch(e => { console.error(e); status('Something broke', e.message); });
