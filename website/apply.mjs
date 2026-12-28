// Adds the page website/ai and the links to it to a built copy of the site (the gh-pages branch).
//   node website/apply.mjs <folder with the built site>
// The site is a static export: its HTML and its scripts hold the same text, so both change together. A place that is not
// found stops the run before anything is written. Running it again changes nothing.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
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

// The site was built with 0.1.0, whose renderer put some values of a .dg into the markup as written (escaped since 0.1.3),
// and its editor opens shared links. Until it is built again, they are escaped on the way in.
const draw = 'return function(c){', draw2 = 'let e={},g="sketch"===c.style;';
put('renderer (script)', js, draw + draw2, `${draw}c={...c,id:c.id&&f(c.id),zones:(c.zones||[]).map(a=>({...a,kind:f(a.kind)})),nodes:c.nodes.map(a=>({...a,st:f(a.st)})),edges:(c.edges||[]).map(a=>({...a,k:a.k&&f(a.k),anc:a.anc&&f(a.anc)})),legend:c.legend&&{...c.legend,lines:(c.legend.lines||[]).map(([a,b])=>[f(a),b]),st:(c.legend.st||[]).map(([a,b])=>[f(a),b])}};${draw2}`);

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

// where a .dg shows up: GitHub, Obsidian and VS Code, on the first page after the live example and on ai/
const PLACES = [
  ['github', 'https://github.com/dj258255/archdeck#readme', 'GitHub README', 'GitHub README', '블록을 적고 push하면 그림이 들어감', 'Write the block and push: the picture goes in'],
  ['obsidian', 'https://community.obsidian.md/plugins/archdeck', '옵시디언', 'Obsidian', '노트 안에 바로 그림', 'Drawn right in the note'],
  ['vscode', 'https://marketplace.visualstudio.com/items?itemName=archdeck.archdeck-vscode', 'VS Code', 'VS Code', '코드를 고치면 옆의 그림도 바뀜', 'Edit the code, the picture beside it follows'],
];
const TITLE = ['적은 곳에서 바로 그림으로', 'A picture wherever you write it'], TEXT = ['깃허브, 옵시디언, VS Code에서 같은 그림. 밝은 화면과 어두운 화면에 각각 맞춤.', 'The same diagram in GitHub, Obsidian and VS Code, each in its light or dark theme.'];
const src = (id, l, t) => `/archdeck/places/${id}.${l}.${t}.webp`;
const CSS = '.places{list-style:none;margin:28px 0 0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:32px 24px}.places li:first-child{grid-column:1/-1}.places a{display:block;color:inherit;text-decoration:none}.places img{display:block;width:100%;height:auto;margin-bottom:12px;border:1px solid var(--rule);border-radius:12px}.places a:hover b{text-decoration:underline;text-underline-offset:3px}.places small{display:block;color:var(--sub);font-size:15px;line-height:1.6}@media(max-width:700px){.places{grid-template-columns:minmax(0,1fr)}}';
const size = (id) => (id === 'github' ? [1680, 864] : [1400, 720]);
const pic = (id, l, alt) => `<picture><source media="(prefers-color-scheme:dark)" srcSet="${src(id, l, 'dark')}"/><img src="${src(id, l, 'light')}" alt="${alt}" width="${size(id)[0]}" height="${size(id)[1]}" loading="lazy"/></picture>`;
const placesHTML = `<section><style>${CSS}</style><h2>${TITLE[0]}</h2><p>${TEXT[0]}</p><ul class="places">${PLACES.map(([id, url, ko, , sub]) => `<li><a href="${url}">${pic(id, 'ko', ko)}<b>${ko}</b><small>${sub}</small></a></li>`).join('')}</ul></section>`;
const J = JSON.stringify, two = ([ko, en]) => `"ko"===a?${J(ko)}:${J(en)}`;
const placesJS = `(0,b.jsxs)("section",{children:[(0,b.jsx)("style",{dangerouslySetInnerHTML:{__html:${J(CSS)}}}),(0,b.jsx)("h2",{children:${two(TITLE)}}),(0,b.jsx)("p",{children:${two(TEXT)}}),(0,b.jsx)("ul",{className:"places",children:${J(PLACES)}.map(d=>(0,b.jsx)("li",{children:(0,b.jsxs)("a",{href:d[1],children:[(0,b.jsxs)("picture",{children:[(0,b.jsx)("source",{media:"(prefers-color-scheme:dark)",srcSet:"/archdeck/places/"+d[0]+"."+("ko"===a?"ko":"en")+".dark.webp"}),(0,b.jsx)("img",{src:"/archdeck/places/"+d[0]+"."+("ko"===a?"ko":"en")+".light.webp",alt:"ko"===a?d[2]:d[3],width:"github"===d[0]?1680:1400,height:"github"===d[0]?864:720,loading:"lazy"})]}),(0,b.jsx)("b",{children:"ko"===a?d[2]:d[3]}),(0,b.jsx)("small",{children:"ko"===a?d[4]:d[5]})]})},d[0]))})]}),`;
// the link before the plugin was in the Obsidian directory
for (const f of [...html, ...js]) { const s = out.get(f) ?? text.get(f), t = s.replaceAll('https://github.com/dj258255/archdeck/tree/main/packages/obsidian', PLACES[1][1]); if (t !== s) out.set(f, t); }
const aiHead = '(0,b.jsxs)("section",{children:[(0,b.jsx)("h2",{children:(0,b.jsx)(p.T,{ko:"AI 연결"';
put('places (script)', js, aiHead, placesJS + aiHead);
put('places (page)', home, '<section><h2>AI 연결</h2>', `${placesHTML}<section><h2>AI 연결</h2>`);

for (const [f, s] of out) writeFileSync(f, s);
mkdirSync(join(site, 'ai'), { recursive: true });
copyFileSync(join(here, 'ai/index.html'), join(site, 'ai/index.html'));
cpSync(join(here, 'places'), join(site, 'places'), { recursive: true });
for (const l of ['ko', 'en']) execFileSync(process.execPath, [join(root, 'packages/cli/dist/cli.js'), 'render', '-i', join(here, `ai/flow.${l}.dg`), '-o', join(site, `ai/flow.${l}.svg`)], { stdio: ['ignore', 'ignore', 'inherit'] });
const full = join(site, 'llms-full.txt'), web = '- Web editor: paste the text into the code panel; problems are listed with line numbers.\n';
const guide = readFileSync(join(root, 'packages/core/assets/ai-guide.md'), 'utf8');
if (!guide.includes('\n- Command line:')) { console.error('not found: "- Command line:" in ai-guide.md'); process.exit(1); }
writeFileSync(full, guide.replace(/(\n- Claude Code: [^\n]*\n)/, (m) => m + web));
const llms = join(site, 'llms.txt'), page = '- [AI tools](ai/): set up the MCP server, the skill and the hook; diagrams in a README\n', old = readFileSync(llms, 'utf8');
if (!old.includes(page)) writeFileSync(llms, `${old.trimEnd()}\n${page}`);
console.log(`${out.size} files changed, ai/ added`);
