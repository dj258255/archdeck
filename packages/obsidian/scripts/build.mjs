// dist/: main.js, manifest.json and styles.css, the three files Obsidian loads. Fonts and icons go into main.js, since a
// plugin has no other files. Obsidian Sync leaves out files over 5 MB on its Standard plan, so the icon packs are deflated
// and the font comes without its rarest syllables, which the system font draws.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { piecesFor } from 'archdeck-core';
import { logo } from 'archdeck-core/packs/logo';
import { lucide } from 'archdeck-core/packs/lucide';
import { tabler } from 'archdeck-core/packs/tabler';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => join(root, ...p);
const dir = at('../core/fonts/pretendard/woff2-dynamic-subset');
const LIMIT = 5e6;
// pieces 1-63 of the font hold syllables Korean text hardly uses, except these of loanwords (챗봇, 뎁스, 숏폼)
const loan = new Set(piecesFor('챗뎁햅듦숏쉘밈섀뤼쥬넵팸뷸'));
const keep = (f) => { const n = Number(/\.(\d+)\.woff2$/.exec(f)?.[1]); return n === 0 || n > 63 || loan.has(f); };
const data = {
  name: 'archdeck-data',
  setup(b) {
    b.onResolve({ filter: /^archdeck-(fonts|icons)$/ }, (a) => ({ path: a.path, namespace: 'data' }));
    b.onLoad({ filter: /icons/, namespace: 'data' }, () => ({ loader: 'json', contents: JSON.stringify(deflateRawSync(JSON.stringify([lucide, tabler, logo]), { level: 9 }).toString('base64')) }));
    b.onLoad({ filter: /fonts/, namespace: 'data' }, () => ({ loader: 'json', contents: JSON.stringify(Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.woff2') && keep(f)).map((f) => [f, readFileSync(join(dir, f)).toString('base64')]))) }));
  },
};
rmSync(at('dist'), { recursive: true, force: true });
mkdirSync(at('dist'));
await build({ entryPoints: [at('src/main.ts')], outfile: at('dist/main.js'), bundle: true, minify: true, platform: 'browser', format: 'cjs', target: 'es2022', external: ['obsidian'], plugins: [data], legalComments: 'eof', logLevel: 'warning', tsconfigRaw: { compilerOptions: { strict: true } } });
for (const f of ['manifest.json', 'styles.css']) cpSync(at(f), at('dist', f));
const size = statSync(at('dist/main.js')).size;
if (size > LIMIT) { console.error(`main.js is ${size} bytes, over the ${LIMIT} Obsidian Sync takes`); process.exit(1); }
