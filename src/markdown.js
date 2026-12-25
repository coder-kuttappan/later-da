// Turns the cleaned article into Markdown that Obsidian shows properly and can't be tricked by.
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';

const LANGS = new Set(('applescript asm awk bash bat c clojure cmake console cpp cs csharp css csv dart diff docker dockerfile elixir elm erlang fish fortran go gradle graphql '
    + 'groovy haskell hcl html http ini java javascript js json json5 jsonc jsx julia kotlin kt latex less lisp lua makefile markdown matlab md nginx nim nix '
    + 'objectivec ocaml perl php plaintext powershell prolog protobuf ps1 py python r rb regex rs ruby rust sass scala scheme scss sh shell solidity sql svelte swift '
    + 'terraform tex text toml ts tsx txt typescript vb verilog vhdl vim vue wasm xml yaml yml zig zsh').split(' '));
// Not mermaid: Obsidian draws those, links and all, so a page's diagram stays plain code.
// Some Obsidian plugins run commands found in a note. An invisible space stops them recognising one in saved code.
const defuse = code => code.replace(/<%/g, '<\u200b%');

// Commands that make a formula a link, a style or a loader in renderers like MathJax. Each goes with its first argument; what it shows stays.
const RISKY = /\\(href|url|class|cssId|style|data|require|unicode|mmlToken)(?![a-zA-Z])\s*(\[[^\]]*\]\s*)?(\{(?:[^{}]|\{[^{}]*\})*\})?(\s*\[[^\]]*\])?/g;
const unrisky = tex => { for (let was; was !== tex;) { was = tex; tex = tex.replace(RISKY, ''); } return tex; };
// A formula goes into the note as it is, and the page wrote it. So it's kept to one line, with nothing that could
// end the maths early or start a code block, a template, a picture or a tag.
const safeTex = tex => unrisky(tex).replace(/(?<!\\)%.*$/gm, '').replace(/\s+/g, ' ').replace(/`/g, "'").replace(/~{3,}/g, '~')
    .replace(/\\*\$/g, '\\$').replace(/</g, '\\lt{}').replace(/!\[/g, '! [').replace(/[\\\s]+$/, '').trim();

const pct = c => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0');
export const linkTo = path => path.replace(/[%\s()<>#?"\\]/g, pct); // a file in the folder
export const remoteLink = src => src.replace(/[()\s<>]/g, pct);

function service(pictures) {
    const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*', hr: '---' });
    td.use(gfm);
    const basic = td.escape.bind(td);
    td.escape = text => basic(text)
        .replace(/</g, '&lt;').replace(/\$/g, '\\$').replace(/==/g, '\\=\\=').replace(/%%/g, '\\%\\%').replace(/~~/g, '\\~\\~')
        .replace(/(^|\s)#(?=[\p{L}\p{N}_])/gu, '$1\\#');

    td.addRule('code', {
        filter: n => n.nodeName === 'PRE',
        replacement: (_, n) => {
            const code = n.querySelector('code');
            const lang = (code?.getAttribute('data-lang') || '').toLowerCase();
            const text = defuse(n.textContent.replace(/\n+$/, ''));
            const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(m => m[0].length + 1)));
            return `\n\n${fence}${LANGS.has(lang) ? lang : ''}\n${text}\n${fence}\n\n`;
        },
    });
    td.addRule('inlineCode', {
        filter: n => n.nodeName === 'CODE' && !n.closest('pre'),
        replacement: (_, n) => {
            const text = defuse(n.textContent.replace(/\s+/g, ' ')).replace(/^(\s*)(\$?=)/, '$1\u200b$2');
            if (!text.trim()) return '';
            const tick = '`'.repeat(Math.max(0, ...[...text.matchAll(/`+/g)].map(m => m[0].length)) + 1);
            const pad = /^`|`$/.test(text) ? ' ' : '';
            return tick + pad + text + pad + tick;
        },
    });
    td.addRule('picture', {
        filter: 'img',
        replacement: (_, n) => {
            const src = n.getAttribute('src') || '';
            const saved = pictures[src];
            if (!saved && /^data:/i.test(src)) return '';
            const alt = (n.getAttribute('alt') || '').replace(/\s+/g, ' ').replace(/[\[\]|<>\\`$]/g, ' ').trim();
            return `![${alt}](${saved ? linkTo(saved) : remoteLink(src)})`;
        },
    });
    td.addRule('link', {
        filter: 'a',
        replacement: (content, n) => {
            const href = n.getAttribute('href') || '';
            const text = content.trim();
            if (!text) return '';
            if (!href || href.startsWith('#')) return content;
            const url = remoteLink(href);
            if (/\n/.test(text)) return n.querySelector('img') ? content : `[${text.replace(/\s*\n\s*/g, ' ')}](${url})`;
            return `[${text}](${url})`;
        },
    });
    td.addRule('caption', { filter: 'figcaption', replacement: c => c.trim() ? `\n\n*${c.trim().replace(/\s*\n\s*/g, ' ').replace(/(?<!\\)\*/g, '')}*\n\n` : '' });
    td.addRule('highlight', { filter: 'mark', replacement: c => c.trim() ? `==${c}==` : c });
    td.addRule('math', {
        filter: n => n.nodeName === 'SPAN' && n.hasAttribute('data-latex'),
        replacement: (_, n) => {
            const tex = safeTex(n.getAttribute('data-latex'));
            return tex ? (n.hasAttribute('data-block') ? `\n\n$$\n${tex}\n$$\n\n` : `$${tex}$`) : td.escape(n.textContent);
        },
    });
    td.addRule('noteMark', {
        filter: n => n.nodeName === 'SUP' && /^fnref:/.test(n.id),
        replacement: (_, n) => `[^${(n.querySelector('a')?.getAttribute('href') || n.id).replace(/^#?fn(ref)?:/, '').replace(/[^\w-]/g, '')}]`,
    });
    td.addRule('notes', {
        filter: n => n.nodeName === 'DIV' && n.id === 'footnotes',
        replacement: (_, n) => '\n\n' + [...n.querySelectorAll('li[id^="fn:"]')].map(li => {
            const copy = li.cloneNode(true);
            copy.querySelectorAll('a[href^="#fnref"]').forEach(a => a.remove());
            return `[^${li.id.slice(3).replace(/[^\w-]/g, '')}]: ${td.turndown(copy.innerHTML).trim().replace(/\n/g, '\n    ')}`;
        }).join('\n\n') + '\n\n',
    });
    td.addRule('callout', {
        filter: n => n.nodeName === 'DIV' && n.hasAttribute('data-callout'),
        replacement: (c, n) => `\n\n> [!${n.getAttribute('data-callout').replace(/[^\w-]/g, '') || 'note'}]\n${c.trim().replace(/^/gm, '> ')}\n\n`,
    });
    td.addRule('table', {
        filter: 'table',
        replacement: (_, table) => {
            const rows = [];
            for (const tr of table.querySelectorAll('tr')) {
                if (tr.closest('table') !== table) continue;
                const row = [];
                for (const cell of tr.children) {
                    const text = td.turndown(cell.innerHTML).trim().replace(/\|/g, '\\|').replace(/\s*\n+\s*/g, '<br>');
                    row.push(text, ...Array(Math.min(50, Math.max(0, (+cell.getAttribute('colspan') || 1) - 1))).fill(''));
                }
                if (row.length) rows.push(row);
            }
            if (!rows.length) return '';
            const width = Math.max(...rows.map(r => r.length));
            if (width === 1) return '\n\n' + rows.map(r => r[0].replace(/<br>/g, '\n\n')).join('\n\n') + '\n\n';
            const print = r => `| ${[...r, ...Array(width - r.length).fill('')].join(' | ')} |`;
            const caption = table.querySelector('caption')?.textContent.trim();
            return `\n\n${caption ? td.escape(caption) + '\n\n' : ''}${print(rows[0])}\n|${' --- |'.repeat(width)}\n${rows.slice(1).map(print).join('\n')}\n\n`;
        },
    });
    return td;
}

const yaml = s => JSON.stringify(defuse(String(s))); // a double-quoted YAML string is written like a JSON one

export function toMarkdown(record) {
    const a = record.article;
    const body = service(record.pictures || {}).turndown(a.content).replace(/[ \t]+\n/g, m => m.startsWith('  ') ? '  \n' : '\n').replace(/\n{3,}/g, '\n\n').trim();
    return ['---', `captured: ${record.captured}`, 'type: reading', `source: ${yaml(a.source)}`, `title: ${yaml(a.title)}`,
        ...(a.author ? [`author: ${yaml(a.author)}`] : []), ...(a.published ? [`published: ${a.published}`] : []),
        ...(a.paywalled ? ['paywalled: true'] : []), `tags: [${(a.tags || []).map(yaml).join(', ')}]`, '---', '', `# ${defuse(a.title).replace(/([\\`*_\[\]<])/g, '\\$1')}`, '',
        ...(a.paywalled ? ['> [!warning] Behind a paywall', `> Only the part you could see was saved. [Open the original](${remoteLink(a.source)})`, ''] : []), body, ''].join('\n');
}

export function fileName(title) {
    let name = title.normalize('NFC').replace(/\s*[:|]\s+/g, ' - ').replace(/[\\/:*?"<>|#^\[\]\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, ' ')
        .replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '');
    name = [...name].slice(0, 100).join('').trim();
    if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) name += ' article'; // Windows won't accept these
    while (new TextEncoder().encode(name).length > 180) name = [...name].slice(0, -1).join('').trim();
    return name.replace(/[.\s]+$/, '') || 'Untitled article';
}
