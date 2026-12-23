import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words, press, readFile, list } from './browser.mjs';

test('saves a plain article with its details and nothing else', async () => {
    const { saver, name } = await press('/plain');
    assert.equal(name, 'Plain article.md');
    const md = await readFile(saver, name);
    for (let i = 1; i <= 6; i++) assert.ok(md.includes(words(i)));
    assert.match(md, /^---\ncaptured: \d{4}-\d\d-\d\d\ntype: reading\nsource: "http/);
    assert.ok(!/Home|Contact/.test(md));
});
test('awkward titles make safe filenames and valid details', async () => {
    const { saver, name } = await press('/title');
    assert.equal(name, 'He said - It\'s 50% done 1.md');
    assert.ok((await readFile(saver, name)).includes('title: "He said: \\"It\'s 50% / done\\" #1?"'));
});
test('pictures that had not loaded are saved as real files', async () => {
    const { saver, name, text } = await press('/lazy');
    const md = await readFile(saver, name), images = await list(saver, 'images/Lazy pictures');
    const links = [...md.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)];
    assert.equal(links.length, 4, md);
    for (const l of links.slice(0, 3)) assert.ok(images.includes(l[2].replace('images/Lazy%20pictures/', '')), l[2]);
    assert.ok(images.includes('lazy-pictures-1.png') && images.length <= 3);
    assert.ok(links[3][2].endsWith('/missing.png'));
    assert.match(text, /3 of 4 pictures saved/);
});
test('tables, code and awkward text survive, and nothing becomes live in Obsidian', async () => {
    const { saver, name } = await press('/rich');
    const md = await readFile(saver, name);
    assert.ok(md.includes('| Name | Amount |\n| --- | --- |\n| Tea \\| coffee | \\$5 |'), md);
    assert.ok(md.includes('```js\nif (a < b) {\n    run("<\u200b% x %>");\n}\n```'), md);
    assert.ok(md.includes('```\ndv.pages()') && !md.includes('dataviewjs'));
    assert.ok(md.includes('1 &lt; 2') && !md.includes('<iframe') && md.includes('\\#prose') && !md.includes('[[a') && !md.includes('==this'));
    assert.ok(/- +First thing/.test(md));
});
test('the cover picture stays in the article', async () => {
    const { saver, name } = await press('/cover');
    assert.match(await readFile(saver, name), /!\[Cover\]\(images\//);
});
test('two articles that share an official address are both kept', async () => {
    const a = await press('/same-a'), b = await press('/same-b');
    assert.deepEqual([a.name, b.name], ['First of two.md', 'Second of two.md']);
    assert.ok((await readFile(b.saver, a.name)).includes(words(1)) && (await readFile(b.saver, b.name)).includes(words(11)));
});
test('footnotes come through with nothing added', async () => {
    const { saver, name } = await press('/footnotes'); const md = await readFile(saver, name);
    assert.ok(md.includes('The first note.') && !md.includes('keep.') && !md.includes('\u2063'), md);
});
test('odd titles still give working picture links, and twins stay apart', async () => {
    let r = await press('/percent'); let md = await readFile(r.saver, r.name);
    const link = md.match(/!\[One\]\(([^)]+)\)/)[1], path = decodeURIComponent(link).split('/');
    assert.ok((await list(r.saver, path.slice(0, 2).join('/'))).includes(path[2]), link);
    const a = await press('/twin-a'), b = await press('/twin-b');
    assert.deepEqual([a.name, b.name], ['Twins.md', 'Twins 2.md']);
    assert.ok((await readFile(b.saver, b.name)).includes('(images/Twins%202/twins-1.png)'));
});
