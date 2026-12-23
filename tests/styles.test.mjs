import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probe } from './browser.mjs';

// Pages being read carry their own inline styles. Refusing them filled Chrome's error list and hid from the extractor what was hidden.
test('a page being read can say what is hidden, without Chrome objecting', async () => {
    const seen = await probe.evaluate(async () => {
        const refused = []; addEventListener('securitypolicyviolation', e => refused.push(e.violatedDirective));
        const doc = new DOMParser().parseFromString('<style>p{color:red}</style><p style="display:none">x</p>', 'text/html');
        const hidden = doc.querySelector('p').style.display; doc.body.cloneNode(true);
        await new Promise(r => setTimeout(r, 200));
        return { hidden, refused };
    });
    assert.deepEqual(seen, { hidden: 'none', refused: [] });
});
