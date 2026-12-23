// dist/: main.js, manifest.json and styles.css, the three files Obsidian loads. Fonts go into main.js, since a plugin has no other files.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => join(root, ...p);
const dir = at('../core/fonts/pretendard/woff2-dynamic-subset');
const fonts = {
  name: 'archdeck-fonts',
  setup(b) {
    b.onResolve({ filter: /^archdeck-fonts$/ }, (a) => ({ path: a.path, namespace: 'fonts' }));
    b.onLoad({ filter: /.*/, namespace: 'fonts' }, () => ({ loader: 'json', contents: JSON.stringify(Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.woff2')).map((f) => [f, readFileSync(join(dir, f)).toString('base64')]))) }));
  },
};
rmSync(at('dist'), { recursive: true, force: true });
mkdirSync(at('dist'));
await build({ entryPoints: [at('src/main.ts')], outfile: at('dist/main.js'), bundle: true, minify: true, platform: 'browser', format: 'cjs', target: 'es2022', external: ['obsidian'], plugins: [fonts], legalComments: 'eof', logLevel: 'warning' });
for (const f of ['manifest.json', 'styles.css']) cpSync(at(f), at('dist', f));
