// The small card on the article. It lives in a closed box, so the page can't read it and its styles can't leak either way.
(() => {
    if (globalThis.articleSaverCard) return;
    let host, box, finished = false;
    const css = `
        :host { all: initial; }
        .card { position: fixed; z-index: 2147483647; top: 16px; right: 16px; width: min(340px, calc(100vw - 32px)); box-sizing: border-box; background: #fff; color: #151515;
            border: 4px solid #151515; border-left: 14px solid #ffd400; outline: 1px solid rgba(255,255,255,.7); padding: 14px 16px 16px; font: 400 15px/1.4 system-ui, sans-serif; text-align: left; }
        .top { display: flex; justify-content: space-between; align-items: start; gap: 10px; }
        strong { font-size: 21px; line-height: 1.2; font-weight: 800; }
        p { margin: 5px 0 0; overflow-wrap: anywhere; }
        .title { font-weight: 600; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .row { display: flex; gap: 8px; margin-top: 13px; }
        button { font: 700 15px/1.2 system-ui, sans-serif; min-height: 44px; padding: 8px 14px; border: 3px solid #151515; background: #fff; color: #151515; cursor: pointer; border-radius: 0; }
        button.main { background: #151515; color: #ffd400; flex: 1; }
        button:hover { background: #efede4; } button.main:hover { background: #b01d17; color: #fff; }
        button.link { border: 0; min-height: 0; padding: 0; background: none; text-decoration: underline; text-underline-offset: 3px; font-weight: 600; }
        button.x { min-width: 32px; min-height: 32px; padding: 0; border: 0; font-size: 22px; line-height: 1; margin: -5px -7px 0 0; }
        button:focus-visible { outline: 3px solid #1d4ed8; outline-offset: 2px; }
        @media (prefers-color-scheme: dark) {
            .card { background: #0b0b0b; color: #e6e2d9; border-color: #45413b; border-left-color: #e2b400; outline-color: rgba(255,255,255,.35); }
            button { background: #1d1c1a; color: #e6e2d9; border-color: #45413b; } button.link, button.x { background: none; } button.main { background: #151515; color: #ffd400; } button:hover { background: #33302b; }
        }
        @media (prefers-reduced-motion: no-preference) { .card.new { animation: in .25s cubic-bezier(.16,1,.3,1); } @keyframes in { from { transform: translateX(30px); opacity: 0; } } }
        @media print { .card { display: none; } }`;
    const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
    let fade, hovered = false;
    const close = () => { clearTimeout(fade); host?.remove(); host = null; hovered = false; };
    // Counts down only while nobody is pointing at the card or using it from the keyboard
    const countdown = () => { clearTimeout(fade); if (box?.dataset.fades && !hovered && !box.matches(':focus-within')) fade = setTimeout(close, 8000); };
    const open = (where, id) => () => { chrome.runtime.sendMessage({ to: 'background', type: 'open', where, id }); close(); };
    const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

    globalThis.articleSaverCard = s => {
        // Picture counts can arrive late. They mustn't replace the result, or reopen a card that was closed.
        if (s.n && (finished || !host)) return;
        finished = s.state !== 'saving';
        if (!host) {
            host = document.createElement('div');
            const root = host.attachShadow({ mode: __TEST__ ? 'open' : 'closed' });
            const sheet = new CSSStyleSheet(); sheet.replaceSync(css); root.adoptedStyleSheets = [sheet];
            box = el('div', '', 'card new'); box.setAttribute('role', 'status'); root.append(box);
            box.onpointerenter = () => { hovered = true; countdown(); }; box.onpointerleave = () => { hovered = false; countdown(); };
            box.onfocusin = countdown; box.onfocusout = () => setTimeout(countdown);
            document.documentElement.append(host);
        }
        const top = el('div', '', 'top'), row = el('div', '', 'row'), parts = [];
        const add = (label, act, cls) => { const b = el('button', label, cls); b.onclick = act; row.append(b); };
        const heading = { saving: 'Saving...', saved: s.outcome === 'kept' ? 'Already saved' : s.paywalled ? 'Saved part of it' : 'Saved', folder: 'Almost saved', allow: 'One click needed', none: 'No article found', failed: 'That didn\'t save' }[s.state] || 'That didn\'t save';
        const x = el('button', '×', 'x'); x.setAttribute('aria-label', 'Close'); x.onclick = close;
        top.append(el('strong', heading), x);
        if (s.title) parts.push(el('p', s.title, 'title'));
        if (s.state === 'saving') parts.push(el('p', s.all ? `Getting pictures: ${s.n} of ${s.all}` : 'Finding the article'));
        if (s.state === 'saved') {
            const said = [];
            if (s.paywalled) said.push('This one is behind a paywall, so I saved only what you can see.');
            if (s.pictures) said.push(s.got === s.pictures ? count(s.got, 'picture', 'pictures') + ' saved.' : `${s.got} of ${count(s.pictures, 'picture', 'pictures')} saved.`);
            if (s.outcome === 'kept') said.push('Your highlights and edits are safe.');
            else if (s.removed > 4 && !s.paywalled) said.push(`${s.removed} bits of junk left behind.`);
            if (s.outcome === 'taken') said.push(`Another file had that name, so this one is "${s.name}".`);
            if (s.shorter) said.push('This copy is much shorter than your earlier one, so I kept both.');
            if (s.messy) said.push('The page was a messy one, so have a quick look.');
            if (s.alsoSaved) said.push(`Also saved ${count(s.alsoSaved, 'article', 'articles')} that had been waiting.`);
            if (said.length) parts.push(el('p', said.join(' ')));
            if (s.blocked?.length) { const b = el('button', `Get the other ${count(s.blocked.length, 'picture', 'pictures')}`, 'link'); b.onclick = open('finish', s.id); const p = el('p'); p.append(b); parts.push(p); }
            add('Read now', open('read', s.id), 'main');
        }
        if (s.state === 'folder') { parts.push(el('p', 'Choose where your articles should live. This happens once.')); add('Choose a folder', open('finish', s.id), 'main'); }
        if (s.state === 'allow') { parts.push(el('p', 'Chrome wants you to allow your folder again. The article is safe until then.')); add('Finish saving', open('finish', s.id), 'main'); }
        if (s.state === 'none') parts.push(el('p', 'If the page is still loading, wait for the text and press the button again.'));
        if (s.state === 'failed') { parts.push(el('p', s.gone ? `The folder "${s.folder}" has moved or been deleted.` : s.message || 'Something went wrong.')); if (s.id) add('Fix it', open('finish', s.id), 'main'); }
        box.replaceChildren(top, ...parts, ...(row.children.length ? [row] : []));
        const needsReading = s.paywalled || s.blocked?.length || s.shorter || s.messy || s.outcome === 'taken' || (s.pictures && s.got < s.pictures);
        box.dataset.fades = s.state === 'saved' && !needsReading ? '1' : '';
        countdown();
        if (s.state !== 'saving') setTimeout(() => box?.classList.remove('new'), 400);
    };
})();
