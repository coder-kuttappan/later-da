// Makes the file to upload: store/later-da-<version>.zip. Same code as dist, plus the licences (its own and the libraries'), minus the development "key".
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = await mkdtemp(join(tmpdir(), 'article-saver-store-'));
await cp('dist', out, { recursive: true });
const manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'));
if (manifest.host_permissions) throw new Error('This is the test build');
delete manifest.key;
await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));

// Every library that ends up in the code, with its licence
const { metafile } = await build({ entryPoints: ['offscreen', 'reader', 'save', 'background'].map(f => `src/${f}.js`), bundle: true, write: false, outdir: 'x', metafile: true, format: 'esm', define: { __TEST__: 'false' } });
const names = [...new Set(Object.values(metafile.outputs).flatMap(o => Object.entries(o.inputs)).filter(([, v]) => v.bytesInOutput).map(([p]) => p.match(/.*node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[0]).filter(Boolean))].sort();
let text = 'Later, da uses these open-source projects. Thank you.\n';
for (const dir of names) {
    const p = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    const file = (await readdir(dir)).find(f => /^licen[sc]e/i.test(f));
    if (!file) throw new Error(`No licence file for ${p.name}`);
    text += `\n${'='.repeat(70)}\n${p.name} ${p.version} (${p.license})\n\n${(await readFile(join(dir, file), 'utf8')).trim()}\n`;
}
text += `\n${'='.repeat(70)}\nAnek Latin font (OFL-1.1)\n\n${(await readFile('licences/Anek-Latin-OFL.txt', 'utf8')).trim()}\n`;
await writeFile(join(out, 'THIRD-PARTY.txt'), text);
await cp('LICENSE', join(out, 'LICENSE.txt'));
const zip = `${process.cwd()}/store/later-da-${manifest.version}.zip`;
if (existsSync(zip)) await rm(zip);
execFileSync('zip', ['-qrX', zip, '.', '-x', '.DS_Store'], { cwd: out });
await rm(out, { recursive: true });
console.log(zip, '\nlibraries:', names.map(n => n.split('node_modules/').pop()).join(', '));
