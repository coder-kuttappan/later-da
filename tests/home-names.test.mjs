// A page can't send the picture downloader to a device at home through a public name that leads back there
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowed } from '../src/pictures.js';

const page = 'https://news.example/story';
test('names that lead to home or local addresses are refused', () => {
    for (const host of ['192.168.1.1.nip.io', 'router.10.0.0.1.nip.io', 'nip.io', '10.0.0.1.sslip.io', 'sslip.io', 'localtest.me', 'a.localtest.me', 'lvh.me', 'app.lvh.me', '127.0.0.1.xip.io', 'NIP.IO', '192.168.1.1.nip.io.'])
        assert.equal(allowed(`http://${host}/pic.png`, page), false, host);
});
test('ordinary sites, and names that only look alike, still work', () => {
    for (const host of ['cdn.example.com', 'images.nytimes.com', 'notnip.io', 'nip.io.example.com', 'mylvh.me', 'sslip.io.cdn.example'])
        assert.equal(allowed(`https://${host}/pic.png`, page), true, host);
    assert.equal(allowed('http://192.168.1.1/pic.png', page), false);
});
