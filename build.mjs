// Bundles src/ into dist-next/. "--release" builds dist/ instead, the folder Chrome runs, so unfinished work never reaches it.
// "--test" also makes a copy that automated tests can drive.
import { build } from 'esbuild';
import { cp, rm, mkdir, readFile, writeFile } from 'node:fs/promises';

async function make(out, forTests) {
    await rm(out, { recursive: true, force: true });
    await mkdir(out, { recursive: true });
    await build({ entryPoints: ['src/background.js', 'src/offscreen.js', 'src/save.js', 'src/reader.js'], bundle: true, format: 'esm', target: 'chrome122', outdir: out, legalComments: 'linked', charset: 'utf8', define: { __TEST__: String(forTests) } });
    await build({ entryPoints: ['src/card.js'], outdir: out, target: 'chrome122', charset: 'utf8', define: { __TEST__: String(forTests) } });
    for (const f of ['snapshot.js', 'kit.js', 'kit.css', 'save.css', 'save.html', 'reader.css', 'reader.html', 'offscreen.html', 'favicon.svg', 'kuttappan.jpg', 'icon-16.png', 'icon-48.png', 'icon-128.png']) await cp(`src/${f}`, `${out}/${f}`);
    await cp('src/fonts', `${out}/fonts`, { recursive: true });
    const manifest = JSON.parse(await readFile('src/manifest.json'));
    // Tests can't press the toolbar button, which is what normally grants access to a page
    if (forTests) manifest.host_permissions = ['http://*/*', 'https://*/*'];
    await writeFile(`${out}/manifest.json`, JSON.stringify(manifest, null, 2));
}
await make(process.argv.includes('--release') ? 'dist' : 'dist-next', false);
if (process.argv.includes('--test')) await make('dist-test', true);
