// Adds the page website/ai and the links to it to a built copy of the site (the gh-pages branch).
//   node website/apply.mjs <folder with the built site>
// The site is a static export: its HTML and its scripts hold the same text, so both change together. A place that is not
// found stops the run before anything is written. Running it again changes nothing.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '..');
const site = process.argv[2] && resolve(process.argv[2]);
if (!site || !existsSync(join(site, 'index.html'))) { console.error('usage: node website/apply.mjs <folder with the built site>'); process.exit(2); }

const list = (dir, end) => readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(end)).map((f) => join(dir, f));
const html = list(site, '.html').filter((f) => f !== join(site, 'ai', 'index.html')), js = list(join(site, '_next/static/chunks'), '.js');
const text = new Map([...html, ...js].map((f) => [f, readFileSync(f, 'utf8')])), out = new Map();

/** Replaces `from` by `to` in every one of the files that holds it. */
function put(what, files, from, to) {
  let n = 0;
  for (const f of files) {
    const s = out.get(f) ?? text.get(f);
    if (s.includes(to)) { n++; continue; }
    if (!s.includes(from)) continue;
    out.set(f, s.replace(from, () => to));
    n++;
  }
  if (!n) { console.error(`not found: ${what}. The site changed; look at website/apply.mjs`); process.exit(1); }
}

// the menu
const navJs = '["/grammar/","문법","Grammar"]].map(([d,e,g])=>(0,b.jsx)(c.default,{href:d,"aria-current":f===d?"page":void 0,children:"ko"===a?e:g},d))';
put('menu (script)', js, `children:[${'["/editor/","편집기","Editor"],["/gallery/","갤러리","Gallery"],'}${navJs}`,
  `children:[[${'["/editor/","편집기","Editor"],["/gallery/","갤러리","Gallery"],'}${navJs},(0,b.jsx)("a",{href:"/archdeck/ai/",children:"ko"===a?"AI 연결":"AI tools"},"ai")]`);
for (const f of html) {
  const s = out.get(f) ?? text.get(f);
  if (s.includes('class="site-h"') && !s.includes('href="/archdeck/ai/">AI 연결</a></nav>')) out.set(f, s.replace(/(<a [^>]*href="\/archdeck\/grammar\/"[^>]*>문법<\/a>)(<\/nav>)/, '$1<a href="/archdeck/ai/">AI 연결</a>$2'));
}
// the section on the first page
const home = [join(site, 'index.html')], link = (ko) => `<p class="actions" style="margin-top:28px"><a class="btn big" href="/archdeck/ai/">${ko}</a></p>`;
put('AI section (script)', js, 'children:"llms-full.txt"})]})]})]})]}),(0,b.jsxs)("section",', 'children:"llms-full.txt"})]})]})]}),(0,b.jsx)("p",{className:"actions",style:{marginTop:"28px"},children:(0,b.jsx)("a",{className:"btn big",href:"/archdeck/ai/",children:(0,b.jsx)(p.T,{ko:"MCP, 스킬, 훅 설치 방법",en:"Set up MCP, skill and hook"})})})]}),(0,b.jsxs)("section",');
put('AI section (page)', home, 'llms-full.txt</a></dd></div></dl></section>', `llms-full.txt</a></dd></div></dl>${link('MCP, 스킬, 훅 설치 방법')}</section>`);

for (const [f, s] of out) writeFileSync(f, s);
mkdirSync(join(site, 'ai'), { recursive: true });
copyFileSync(join(here, 'ai/index.html'), join(site, 'ai/index.html'));
for (const l of ['ko', 'en']) execFileSync(process.execPath, [join(root, 'packages/cli/dist/cli.js'), 'render', '-i', join(here, `ai/flow.${l}.dg`), '-o', join(site, `ai/flow.${l}.svg`)], { stdio: ['ignore', 'ignore', 'inherit'] });
const full = join(site, 'llms-full.txt'), web = '- Web editor: paste the text into the code panel; problems are listed with line numbers.\n';
const guide = readFileSync(join(root, 'packages/core/assets/ai-guide.md'), 'utf8');
if (!guide.includes('\n- Command line:')) { console.error('not found: "- Command line:" in ai-guide.md'); process.exit(1); }
writeFileSync(full, guide.replace(/(\n- Claude Code: [^\n]*\n)/, (m) => m + web));
const llms = join(site, 'llms.txt'), page = '- [AI tools](ai/): set up the MCP server, the skill and the hook; diagrams in a README\n', old = readFileSync(llms, 'utf8');
if (!old.includes(page)) writeFileSync(llms, `${old.trimEnd()}\n${page}`);
console.log(`${out.size} files changed, ai/ added`);
