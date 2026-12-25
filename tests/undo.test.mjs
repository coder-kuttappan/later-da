// Deleting and undoing must give back the file exactly, even when the paragraph sits next to a line that appears more than once
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { removeLines, restore } from '../src/cleanup.js';

const file = blocks => `---\ntitle: "T"\n---\n\n# T\n\n${blocks.join('\n\n')}\n`;
const lineOf = (text, words) => text.split('\n').indexOf(words);
const undo = (text, words, earlier = []) => {
    const at = lineOf(text, words);
    const { text: after, pieces: taken } = removeLines(text, [[at, at + 1]], earlier);
    const pieces = taken.map(p => ({ ...p, id: `${words} ${earlier.length}` })); // the reader gives every piece an id
    return { after, pieces, back: pieces.reduce((t, p) => restore(t, p), after) };
};

test('undo puts a paragraph back between two dividers', () => {
    const text = file(['Intro paragraph.', '---', 'Middle paragraph.', '---', 'Last paragraph.']);
    assert.equal(undo(text, 'Middle paragraph.').back, text);
});
test('undo puts a paragraph back beside repeated lines', () => {
    const text = file(['---', 'First paragraph.', '---', 'Advertisement', 'Second paragraph.', 'Advertisement', 'Third paragraph.']);
    for (const words of ['First paragraph.', 'Second paragraph.', 'Third paragraph.']) assert.equal(undo(text, words).back, text, words);
});
test('bringing back two deletions, newest first, gives the file as it was', () => {
    const text = file(['* * *', 'One.', '* * *', 'Two.', '* * *', 'Three.']);
    const first = undo(text, 'Two.'), second = undo(first.after, 'One.', first.pieces);
    const back = [...first.pieces, ...second.pieces].reverse().reduce((t, p) => restore(t, p), second.after);
    assert.equal(back, text);
});
test('bringing back the older deletion first gives the file as it was', () => {
    const text = file(['---', 'Paragraph 1.', 'Paragraph 2.']);
    const first = undo(text, 'Paragraph 2.'), second = undo(first.after, 'Paragraph 1.', first.pieces);
    const back = [...first.pieces, ...second.pieces].reduce((t, p) => restore(t, p), second.after);
    assert.equal(back, text);
});
