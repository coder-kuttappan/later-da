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
test('any name with a home or local address written into it is refused', () => {
    for (const host of ['192.168.1.1.example.com', 'pics.10.0.0.5.example.net', '127.0.0.1.anything.org', '169.254.169.254.metadata.example', '172.16.0.9.cdn.example',
        '10-0-0-1.example.com', 'ip-192-168-0-10.example.net', 'x.127-0-0-1.example.org', 'host-172-31-255-1.example', '100-64-0-1.example.com'])
        assert.equal(allowed(`http://${host}/pic.png`, page), false, host);
});
test('names with ordinary numbers in them still work', () => {
    for (const host of ['cdn10.example.com', '2024.example.com', 'img1.10news.com', 'photos-2024-12-25.example.com', '8.8.8.8.example.com', '1-2-3-4.example.com',
        'v1.2.3.example.com', 'a.192.168.example.com', '300-10-0-1.example.com', 'img-2010-0-0-1.example.com', '192.168.1.1000.example.com'])
        assert.equal(allowed(`https://${host}/pic.png`, page), true, host);
});
