// A saved note draws nothing live from the page: no links or styles inside formulas, no diagrams
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toMarkdown } from '../src/markdown.js';

const note = content => toMarkdown({ captured: '2026-12-24', article: { source: 'https://example.com/', title: 'T', content } });
const formula = (tex, block) => note(`<p>Before <span data-latex="${tex.replace(/"/g, '&quot;')}"${block ? ' data-block=""' : ''}>x</span> after.</p>`);

test('formulas keep their maths but lose links, styles and other page commands', () => {
    const nasty = ['\\href{javascript:alert(1)}{click}', '\\href{obsidian://open?vault=x}{open}', '\\url{https://evil.example}', '\\style{position:fixed;top:0;left:0;width:100vw;height:100vh}{x}',
        '\\class{cm-url}{x}', '\\cssId{app}{x}', '\\data{a=1}{x}', '\\require{html}', '\\unicode{x1F600}', '\\mmlToken{mi}[href="javascript:x"]{x}', '\\href {https://a.example/{b}}{text}'];
    for (const tex of nasty) for (const block of [false, true]) {
        const out = formula(tex, block);
        assert.doesNotMatch(out, /\\(href|url|style|class|cssId|data|require|unicode|mmlToken)(?![a-zA-Z])/, out);
        assert.doesNotMatch(out, /javascript:|obsidian:/, out);
    }
    // A command can't be smuggled in under another name: the name itself goes
    assert.doesNotMatch(formula('\\let\\h=\\href \\h{https://a.example}{y}'), /\\href(?![a-zA-Z])/);
    assert.doesNotMatch(formula('\\hr\\href ef{javascript:x}{y}'), /\\href(?![a-zA-Z])|javascript:/);
    assert.match(formula('E = mc^2'), /\$E = mc\^2\$/);
    assert.match(formula('\\href{https://a.example}{E} = mc^2'), /\$\{E\} = mc\^2\$/);
    assert.match(formula('\\frac{a}{b} + \\hrefx'), /\\frac\{a\}\{b\} \+ \\hrefx/, 'a longer command that only starts the same is left alone');
});
test('a diagram block from a page is kept as plain code', () => {
    const out = note('<p>Intro.</p><pre><code data-lang="mermaid">graph LR; A--&gt;B</code></pre><pre><code data-lang="js">let a = 1;</code></pre>');
    assert.match(out, /```\ngraph LR; A-->B\n```/);
    assert.match(out, /```js\nlet a = 1;\n```/);
});
