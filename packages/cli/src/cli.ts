#!/usr/bin/env node
// archdeck CLI. Every command works on a deck folder (see README "Deck folder").
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, watch, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, dirname, join, resolve } from 'node:path';
import { diagramPaths, openBoxes, type BuildResult, AI_GUIDE, buildDeck, type BuildOptions, deckPage, convert, decodeDeck, svgSize, importDiagram, type ConvertFormat, deckText, Diagnostic, exportDeck, figureSVG, parse, starterDeck, viewSpec, type DeckFiles } from 'archdeck-core';
import { checkResult, checkText, findIcons, hook, mcp } from './ai.js';
import { Browser, BrowserError, findBrowser, pagePDF, svgPDF, svgPNG } from './chrome.js';
import { documentHTML } from './document.js';
import { checkMarkdown, isMarkdown, markdown, writeAll } from './markdown.js';
import { RENDER_FORMATS, type RenderFormat, run as renderRun } from './render.js';
import { readDeck, readText, withPretendard, writeDeck } from './files.js';
import { rename, tree } from './tree.js';
import { init } from './init.js';
import './packs.js';

const HELP = `archdeck <command> [options]

  render -i <file.dg|file.md|-> [-o <file>] [-e svg|png|pdf|excalidraw|drawio|mermaid|d2|plantuml]
         [--fig <id>] [--style clean|sketch|mono|blueprint] [-b <colour>|transparent] [-s <scale>]
                                                one figure, no deck folder (like mermaid-cli mmdc).
                                                Format from -e or the -o extension (default svg next to the input);
                                                -i - reads stdin, -o - writes stdout. A .md input works like md
  init [project folder] [--dir docs/architecture] [--lang en|ko] [--title "Title"] [--command "npx archdeck"]
                                                add diagrams to a project and connect AI assistants: a deck folder,
                                                a section in AGENTS.md, the MCP server in .mcp.json, and for Claude
                                                Code a skill and a hook. What is already there is kept.
                                                --command: how the project starts archdeck
  new <dir> [--title "Title"] [--lang en|ko]   create a deck folder from the starter
  build <dir> [--out <dir>] [--strict] [--no-font]
                                                every figure in one page, <out>/index.html (default <dir>/dist):
                                                pick a figure, click a box with view= to open it in
                                                place, double-click to go in, zoom
  serve <dir> [--port 0] [--host 127.0.0.1]     build on every change and reload the browser
  export <dir> [--format html|svg|png|pdf|drawio|excalidraw|mermaid|d2|plantuml] [--out <path>]
                                                html: the page of build as one shareable file,
                                                      stops on ban-pattern hits (deck.json share.ban)
                                                svg:  one standalone SVG per figure
                                                png:  one PNG per figure [--scale 2]
                                                pdf:  one PDF (vector): the overview, then every detail below it;
                                                      a click on a box jumps to its detail. --each: a PDF per figure
                                                --open all | <box>,<box>: svg and png with these boxes open in
                                                      place (a box inside an open one: order.cart)
                                                png and pdf use an installed Chrome, Edge or Chromium
                                                (--browser-path <file> or CHROME_PATH to choose; Node 22+;
                                                ARCHDECK_NO_SANDBOX=1 where the browser has no sandbox)
                                                drawio, excalidraw: one file per figure, with this layout
                                                mermaid, d2, plantuml: one text file per figure and view;
                                                      the target tool lays it out again, what it cannot
                                                      hold is printed as a note
  tree [dir] [--json]                           the figures as they open each other (view=), with their files. Files may
                                                lie in any folder under diagrams/; the links go by figure id
  rename <old id> <new id> [dir] [--dry-run]    a new id for a figure: its fig line, every view= that opens it, and
                                                its file name when that was the id
  check <dir | file.dg | file.md | -> [--strict] [--json] print diagnostics; exit 1 on errors (or warnings with --strict).
                                                --json: {ok, diagnostics, figures} on stdout, for scripts and AI
  md <file.md> [--out <file.md>] [--assets <dir>]
                                                \`\`\`dg blocks in a Markdown file become SVG images (with fonts) and
                                                image links in --out (default <name>.out.md, images in <name>-diagrams/);
                                                \`\`\`dg fig=<id> picks a figure or view of the block. Errors give .md lines
  md <file.md | folder>... --write [--check]    the same file instead: each picture goes above its \`\`\`dg block, which stays,
                                                folded. Run it again after an edit; only what differs is written.
                                                --check writes nothing and exits 1 when a picture is out of date
  pack <dir> [--out <file.archdeck.json>]       the deck folder as one file the web editor opens (Open)
  unpack <file.archdeck.json | share link> <dir>
                                                a web editor download or share link (…#d=…) as a deck folder
  import <file.sql|file.mmd|file.drawio> [--out <file.dg>] [--id <figure id>]
                                                SQL CREATE TABLE as an ERD, a Mermaid flowchart or erDiagram,
                                                or draw.io, as diagram grammar (stdout, or --out);
                                                what does not carry over is printed as a note

  Without <dir>, build, serve, export, check, pack, tree and rename use this folder when it has diagrams/,
  else docs/architecture.

  With AI assistants:
  guide                                         the diagram grammar on one page, to paste into a prompt or AGENTS.md
  icons [word]                                  icon names for icon= (no word: the built-in ones)
  mcp                                           MCP server over stdio with the tools guide, check, render, icons
  hook                                          for a PostToolUse hook of Claude Code: checks the .dg file just edited

  build, serve and export take --theme <file.css>: a shared theme applied before the deck's own theme.css.
  build, serve and export embed the Pretendard pieces (OFL-1.1) the deck uses, so it looks the same
  without the font installed. --no-font leaves them out (smaller file, falls back to system fonts).
`;

function args(argv: string[]) {
  const pos: string[] = [];
  const opt: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--') || /^-[iobes]$/.test(a)) {
      const k = a.startsWith('--') ? a.slice(2) : ({ i: 'input', o: 'out', b: 'background', e: 'format', s: 'scale' } as Record<string, string>)[a[1]];
      const v = argv[i + 1];
      if (v !== undefined && (!v.startsWith('-') || v === '-') && !['strict', 'help', 'no-font', 'json', 'each', 'dry-run', 'write', 'check'].includes(k)) { opt[k] = v; i++; } else opt[k] = true;
    } else pos.push(a);
  }
  return { pos, opt };
}

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

function report(ds: Diagnostic[]) {
  for (const d of ds) console.error(`${d.severity} ${d.file}${d.line ? ':' + d.line : ''}: ${d.message}`);
  const e = ds.filter((d) => d.severity === 'error').length;
  console.error(`${many(e, 'error')}, ${many(ds.length - e, 'warning')}`);
  return e;
}

const figLine = (id: string, m: { crossings: number; edge_through_node: number; zone_label_on_line: number }) =>
  `figure ${id}: crossings ${m.crossings}, edges through boxes ${m.edge_through_node}, zone labels on lines ${m.zone_label_on_line}`;

/** Without a folder argument: this folder when it holds diagrams, else the place archdeck init uses. */
const hereDeck = (): string | undefined => ['.', 'docs/architecture'].find((d) => existsSync(join(d, 'diagrams')));

function deckDir(p: string | undefined): string {
  const d = resolve(p ?? hereDeck() ?? '');
  if (!p && !hereDeck()) { console.error('no diagram folder here: name one, or run archdeck init'); process.exit(2); }
  if (!existsSync(d)) { console.error(`no such folder: ${d}`); process.exit(2); }
  return d;
}

export function main(argv: string[]): number | Promise<number> {
  const { pos, opt } = args(argv);
  const [cmd, target] = pos;
  if (!cmd || opt.help) { console.log(HELP); return 0; }
  const font = opt['no-font'] ? (doc: string) => doc : withPretendard;
  if (opt.theme === true || (typeof opt.theme === 'string' && !existsSync(opt.theme))) { console.error(`--theme needs an existing .css file${typeof opt.theme === 'string' ? ': ' + opt.theme : ''}`); return 2; }
  const bo = { themeCSS: typeof opt.theme === 'string' ? readText(opt.theme) : undefined };
  const pageFont = (html: string, files: DeckFiles, lang?: string) => font(html, deckText(files, lang));
  if (cmd === 'guide') { process.stdout.write(AI_GUIDE); return 0; }
  if (cmd === 'icons') {
    const l = findIcons(target ?? '');
    if (!l.length) { console.error(`no icon for ${target}`); return 1; }
    console.log(l.join('\n'));
    return 0;
  }
  if (cmd === 'mcp') return mcp(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  if (cmd === 'hook') return hook(readText(0));
  if (cmd === 'render') {
    const input = typeof opt.input === 'string' ? opt.input : target;
    if (!input) { console.error(HELP); return 2; }
    if (input !== '-' && !existsSync(input)) { console.error(`no such file: ${input}`); return 2; }
    const scale = typeof opt.scale === 'string' ? Number(opt.scale) : undefined;
    if (scale !== undefined && !(scale > 0 && scale <= 8)) { console.error('-s must be a number in (0, 8]'); return 2; }
    if (typeof opt.format === 'string' && !RENDER_FORMATS.includes(opt.format as RenderFormat)) { console.error(`unknown format ${opt.format} (${RENDER_FORMATS.join(', ')})`); return 2; }
    return renderRun(input, typeof opt.out === 'string' ? opt.out : undefined, {
      format: typeof opt.format === 'string' ? (opt.format as RenderFormat) : undefined, fig: typeof opt.fig === 'string' ? opt.fig : undefined,
      background: typeof opt.background === 'string' ? opt.background : undefined, scale, style: typeof opt.style === 'string' ? opt.style : undefined, lang: typeof opt.lang === 'string' ? opt.lang : undefined,
      font: !opt['no-font'], browserPath: typeof opt['browser-path'] === 'string' ? opt['browser-path'] : undefined,
    });
  }
  if (cmd === 'md') {
    if (opt.write || opt.check) {
      const paths = pos.slice(1), none = paths.find((p) => !existsSync(p));
      if (!paths.length || none) { console.error(none ? `no such file: ${none}` : HELP); return 2; }
      if (opt.out) { console.error('--write changes the file itself: leave --out out'); return 2; }
      if (opt.assets && (paths.length > 1 || statSync(paths[0]).isDirectory())) { console.error('--assets with --write takes one file: figures of two files may share a name'); return 2; }
      return writeAll(paths.map((p) => resolve(p)), { assets: typeof opt.assets === 'string' ? resolve(opt.assets) : undefined, font, check: !!opt.check });
    }
    if (!target || !existsSync(target)) { console.error(target ? `no such file: ${target}` : HELP); return 2; }
    return markdown(resolve(target), typeof opt.out === 'string' ? resolve(opt.out) : undefined, typeof opt.assets === 'string' ? resolve(opt.assets) : undefined, font);
  }
  if (cmd === 'tree') return tree(readDeck(deckDir(target)), !!opt.json);
  if (cmd === 'rename') {
    const [, from, to, dir] = pos;
    if (!from || !to) { console.error('rename needs the old and the new id: archdeck rename <old> <new> [dir]'); return 2; }
    const d = deckDir(dir);
    return rename(d, readDeck(d), from, to, !!opt['dry-run']);
  }
  if (cmd === 'pack') {
    const d = deckDir(target);
    const files = readDeck(d);
    const packed: Record<string, string | { b64: string }> = {};
    for (const [k, v] of Object.entries(files)) packed[k] = typeof v === 'string' ? v : { b64: Buffer.from(v).toString('base64') };
    const out = resolve(typeof opt.out === 'string' ? opt.out : `${d.replace(/[\\/]+$/, '')}.archdeck.json`);
    writeFileSync(out, JSON.stringify({ format: 'archdeck', version: 1, files: packed }, null, 1));
    console.log(`${out} (${Object.keys(files).length} files)`);
    return 0;
  }
  if (cmd === 'unpack') {
    const dest = pos[2];
    if (!target || !dest) { console.error(HELP); return 2; }
    if (existsSync(dest) && readdirSync(dest).length) { console.error(`folder is not empty: ${resolve(dest)}`); return 1; }
    return (async () => {
      let files: DeckFiles;
      const code = target.match(/[#&]d=([A-Za-z0-9_-]+)/)?.[1];
      try {
        if (code) files = await decodeDeck(code);
        else {
          if (!existsSync(target)) { console.error(`no such file: ${target}`); return 2; }
          const j = JSON.parse(readText(target));
          if ((j.format !== 'archdeck' && j.format !== 'arch-deck') || !j.files) { console.error(`not an archdeck bundle: ${target}`); return 1; }
          files = {};
          for (const [k, v] of Object.entries(j.files as Record<string, string | { b64: string }>)) files[k] = typeof v === 'string' ? v : new Uint8Array(Buffer.from(v.b64, 'base64'));
        }
      } catch (e) { console.error(`could not read ${code ? 'the share link' : target}: ${e instanceof Error ? e.message : e}`); return 1; }
      // a bundle is data from elsewhere: only plain relative paths inside the folder
      const bad = Object.keys(files).filter((k) => k.startsWith('/') || k.split('/').includes('..') || k.includes('\\') || /^[A-Za-z]:/.test(k));
      if (bad.length) { console.error(`refused paths outside the folder: ${bad.slice(0, 3).join(', ')}`); return 1; }
      writeDeck(resolve(dest), files);
      console.log(`${resolve(dest)} (${Object.keys(files).length} files)\nnext: archdeck serve ${dest}`);
      return 0;
    })();
  }
  if (cmd === 'import') {
    if (!target || !existsSync(target)) { console.error(target ? `no such file: ${target}` : HELP); return 2; }
    const id = typeof opt.id === 'string' ? opt.id : target.replace(/^.*[\\/]|\.[^.]*$/g, '') || 'imported';
    const text = readText(target);
    return (async () => {
      let r;
      try { r = await importDiagram(text, id); } catch (err) { console.error((err as Error).message); return 1; }
      for (const l of r.lost) console.error(`  note: ${l}`);
      if (!r.dg) return 1;
      if (typeof opt.out === 'string') { writeFileSync(opt.out, r.dg); console.log(resolve(opt.out)); } else process.stdout.write(r.dg);
      return 0;
    })();
  }
  if (cmd === 'init') {
    const at = target ?? '.';
    if (!existsSync(at)) { console.error(`no such folder: ${resolve(at)}`); return 2; }
    const word = (k: string) => (typeof opt[k] === 'string' ? opt[k] : undefined);
    const dir = word('dir') ?? 'docs/architecture';
    try { console.log(init(at, { dir, lang: word('lang'), title: word('title'), command: word('command') }).join('\n')); } catch (e) { console.error((e as Error).message); return 2; }
    console.log(`next: ${word('command') ?? 'npx archdeck'} serve ${dir}`);
    return 0;
  }
  if (cmd === 'new') {
    if (!target) { console.error(HELP); return 2; }
    const d = resolve(target);
    if (existsSync(d) && readdirSync(d).length) { console.error(`folder is not empty: ${d}`); return 1; }
    writeDeck(d, starterDeck(typeof opt.title === 'string' ? opt.title : 'New architecture', typeof opt.lang === 'string' ? opt.lang : 'en'));
    console.log(`created ${d}\nnext: archdeck serve ${target}`);
    return 0;
  }
  if (cmd === 'check') {
    if (target && target !== '-' && !existsSync(target)) { console.error(`no such file or folder: ${target}`); return 2; }
    const one = target !== undefined && (target === '-' || statSync(target).isFile());
    const r = one && target !== '-' && isMarkdown(target) ? checkMarkdown(readText(target), basename(target)) : one ? checkText(readText(target === '-' ? 0 : target), target === '-' ? 'stdin' : basename(target)) : buildDeck(readDeck(deckDir(target)), bo);
    if (opt.json) console.log(JSON.stringify(checkResult(r), null, 1));
    else for (const [id, m] of Object.entries(r.metrics)) console.error(figLine(id, m));
    const errors = opt.json ? r.diagnostics.filter((d) => d.severity === 'error').length : report(r.diagnostics);
    return errors || (opt.strict && r.diagnostics.length) ? 1 : 0;
  }
  if (cmd === 'build') {
    const d = deckDir(target);
    const files = readDeck(d);
    const r = buildDeck(files, bo);
    for (const [id, m] of Object.entries(r.metrics)) console.error(figLine(id, m));
    const errors = report(r.diagnostics);
    const out = resolve(typeof opt.out === 'string' ? opt.out : join(d, 'dist'));
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'index.html'), pageFont(deckPage(r), files, r.config.lang));
    console.log(`${join(out, 'index.html')} (${many(Object.keys(r.figures).length, 'figure')})`);
    return errors || (opt.strict && r.diagnostics.length) ? 1 : 0;
  }
  if (cmd === 'export') {
    const d = deckDir(target);
    const files = readDeck(d);
    const format = typeof opt.format === 'string' ? opt.format : 'html';
    if (format === 'svg') {
      const r = opened(buildDeck(files, bo), opt.open);
      const out = resolve(typeof opt.out === 'string' ? opt.out : join(d, 'dist', 'svg'));
      mkdirSync(out, { recursive: true });
      for (const [id, f] of Object.entries(r.figures)) {
        writeFileSync(join(out, `${id}.svg`), font(figureSVG(f, { logos: r.logos.ratios, logoUris: r.logos.uris, lang: r.config.lang, background: r.background ?? '#ffffff', themeCSS: r.themeCSS })));
        console.log(join(out, `${id}.svg`));
      }
      return report(r.diagnostics) ? 1 : 0;
    }
    // figpdf: the name pdf had while decks were slides
    if (format === 'pdf' || format === 'png' || format === 'figpdf') return viaBrowser(d, files, format === 'png' ? 'png' : 'pdf', opt, font, bo);
    if (['drawio', 'excalidraw', 'mermaid', 'd2', 'plantuml'].includes(format)) {
      const r = buildDeck(files, bo);
      if (report(r.diagnostics)) return 1;
      const out = resolve(typeof opt.out === 'string' ? opt.out : join(d, 'dist', format));
      mkdirSync(out, { recursive: true });
      for (const p of diagramPaths(files)) {
        const spec = parse(String(files[p]), p);
        if (!spec.id) spec.id = p.replace(/^.*\/|\.dg$/g, '');
        for (const s of [spec, ...spec.views.map((v) => viewSpec(spec, v))]) {
          const c = convert(s, format as ConvertFormat, r.figures[s.id!]);
          const f = join(out, `${s.id}.${c.ext}`);
          writeFileSync(f, c.text);
          console.log(f);
          for (const m of new Set(c.lost)) console.error(`  note: ${m}`);
        }
      }
      return 0;
    }
    if (format !== 'html') { console.error(`unknown format ${format}`); return 2; }
    const r = exportDeck(files, [], bo);
    const errors = report(r.diagnostics);
    if (r.banHits.length) {
      for (const h of r.banHits.slice(0, 20)) console.error(`ban ${h.pattern}: ${h.match}`);
      console.error(`not written: ${r.banHits.length} ban-pattern hits`);
      return 1;
    }
    const out = resolve(typeof opt.out === 'string' ? opt.out : join(d, 'dist', 'share.html'));
    mkdirSync(resolve(out, '..'), { recursive: true });
    const html = pageFont(r.html, files, r.config.lang);
    writeFileSync(out, html);
    console.log(`${out} (${(Buffer.byteLength(html) / 1e6).toFixed(2)} MB)`);
    return errors ? 1 : 0;
  }
  if (cmd === 'serve') {
    const d = deckDir(target);
    const host = typeof opt.host === 'string' ? opt.host : '127.0.0.1';
    const port = typeof opt.port === 'string' ? Number(opt.port) : 0;
    let rev = 0;
    let html = '';
    const inject = `(()=>{let r=null;setInterval(async()=>{try{const t=await (await fetch('/__rev',{cache:'no-store'})).text();if(r!==null&&t!==r)location.reload();r=t}catch(e){}},700)})();`;
    const rebuild = () => {
      const files = readDeck(d);
      const r = buildDeck(files, bo);
      html = pageFont(deckPage(r, inject), files, r.config.lang);
      rev++;
      report(r.diagnostics);
    };
    rebuild();
    let timer: NodeJS.Timeout | null = null;
    watch(d, { recursive: true }, (_e, f) => {
      if (f && /(^|[\\/])(dist|node_modules|\.git)([\\/]|$)/.test(String(f))) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(rebuild, 120);
    });
    const srv = createServer((req, res) => {
      if (req.url === '/__rev') { res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); res.end(String(rev)); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(html);
    });
    srv.listen(port, host, () => {
      const a = srv.address();
      console.log(`serving ${d} at http://${host}:${typeof a === 'object' && a ? a.port : port}/ (Ctrl+C to stop)`);
    });
    return -1;
  }
  console.error(`unknown command ${cmd}\n\n${HELP}`);
  return 2;
}

/** --open: pictures with boxes already open. */
function opened(r: BuildResult, open: string | boolean | undefined): BuildResult {
  return open === undefined || open === false ? r : openBoxes(r, open === true || open === 'all' ? 'all' : open.split(','));
}

/** export --format pdf|png: each figure rendered in a headless browser. */
async function viaBrowser(d: string, files: DeckFiles, format: 'pdf' | 'png', opt: Record<string, string | boolean>, font: (doc: string) => string, bo: BuildOptions): Promise<number> {
  const scale = typeof opt.scale === 'string' ? Number(opt.scale) : 2;
  if (!(scale > 0 && scale <= 8)) { console.error('--scale must be a number in (0, 8]'); return 2; }
  let browser: Browser | null = null;
  try {
    browser = await Browser.launch(findBrowser(typeof opt['browser-path'] === 'string' ? opt['browser-path'] : undefined));
    const r = opened(buildDeck(files, bo), opt.open);
    if (format === 'pdf' && !opt.each) {
      const file = resolve(typeof opt.out === 'string' ? (/\.pdf$/i.test(opt.out) ? opt.out : join(opt.out, `${basename(d)}.pdf`)) : join(d, 'dist', `${basename(d)}.pdf`));
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, await pagePDF(browser, font(documentHTML(r))));
      console.log(`${file} (${many(Object.keys(r.figures).length, 'figure')})`);
      return report(r.diagnostics) ? 1 : 0;
    }
    const out = resolve(typeof opt.out === 'string' ? opt.out : join(d, 'dist', format));
    mkdirSync(out, { recursive: true });
    for (const [id, f] of Object.entries(r.figures)) {
      const svg = font(figureSVG(f, { logos: r.logos.ratios, logoUris: r.logos.uris, lang: r.config.lang, background: r.background ?? '#ffffff', themeCSS: r.themeCSS, still: true }));
      const { w, h } = svgSize(svg);
      writeFileSync(join(out, `${id}.${format}`), format === 'png' ? await svgPNG(browser, svg, w, h, scale, r.background === 'transparent') : await svgPDF(browser, svg, w, h));
      console.log(join(out, `${id}.${format}`));
    }
    return report(r.diagnostics) ? 1 : 0;
  } catch (e) {
    if (e instanceof BrowserError) { console.error(e.message); return 1; }
    throw e;
  } finally {
    await browser?.close();
  }
}

// a reader that stops early (| head) is not an error
process.stdout.on('error', (e: NodeJS.ErrnoException) => { if (e.code === 'EPIPE') process.exit(0); throw e; });
void Promise.resolve(main(process.argv.slice(2))).then((code) => { if (code >= 0) process.exitCode = code; });
