// Bundles src/ into dist/, the folder Chrome loads. "--test" also makes a copy that automated tests can drive.
import { build } from 'esbuild';
import { cp, rm, mkdir, readFile, writeFile } from 'node:fs/promises';

async function make(out, forTests) {
    await rm(out, { recursive: true, force: true });
    await mkdir(out, { recursive: true });
    await build({ entryPoints: ['src/background.js', 'src/save.js'], bundle: true, format: 'esm', target: 'chrome122', outdir: out, legalComments: 'linked', charset: 'utf8' });
    for (const f of ['snapshot.js', 'kit.js', 'kit.css', 'save.css', 'save.html', 'favicon.svg', 'kuttappan.jpg', 'icon-16.png', 'icon-48.png', 'icon-128.png']) await cp(`src/${f}`, `${out}/${f}`);
    await cp('src/fonts', `${out}/fonts`, { recursive: true });
    const manifest = JSON.parse(await readFile('src/manifest.json'));
    // Tests can't press the toolbar button, which is what normally grants access to a page
    if (forTests) manifest.host_permissions = ['http://*/*', 'https://*/*'];
    await writeFile(`${out}/manifest.json`, JSON.stringify(manifest, null, 2));
}
await make('dist', false);
if (process.argv.includes('--test')) await make('dist-test', true);
