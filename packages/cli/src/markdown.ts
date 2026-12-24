// archdeck md: ```dg blocks in a Markdown file -> SVG files + image links, for README files and docs that GitHub,
// VS Code preview or any Markdown viewer shows without running anything. Two ways:
//   md a.md            another file (a.out.md) with images in place of the blocks, like mermaid-cli's Markdown mode
//   md a.md --write    the same file: the image goes above its block, which stays, folded. Run it again after an edit
import { readText } from './files.js';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative } from 'node:path';
import { type BuildResult, buildDeck, type Diagnostic, figureSVG } from 'archdeck-core';
import './packs.js';

export const isMarkdown = (path: string) => /\.(md|markdown)$/i.test(path);

interface Block { start: number; end: number; info: string; text: string; closed: boolean }
const FENCE = /^\s{0,3}(`{3,}|~{3,})(.*)$/;

/** Fenced blocks whose language is dg or archdeck. start/end are 0-based line indexes of the fences.
 *  Blocks of other languages are stepped over whole, so a ```dg shown inside a ````md example is not one. */
export function dgBlocks(md: string): Block[] {
  const lines = md.split('\n');
  const out: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = lines[i].match(FENCE);
    if (!open || (open[1][0] === '`' && open[2].includes('`'))) continue; // ```x``` on one line is inline code
    const close = new RegExp(`^\\s{0,3}${open[1][0]}{${open[1].length},}\\s*$`);
    let j = i + 1;
    while (j < lines.length && !close.test(lines[j])) j++;
    const dg = open[2].match(/^\s*(?:dg|archdeck|arch-deck)\b(.*)$/);
    if (dg) out.push({ start: i, end: j, info: dg[1].trim(), text: lines.slice(i + 1, j).join('\n'), closed: j < lines.length });
    i = j;
  }
  return out;
}

interface Built { r: BuildResult; id?: string; problems: Diagnostic[] }

/** One block on its own. Problems carry the lines of the .md; links to other figures cannot be judged here. */
function buildBlock(b: Block, name: string): Built {
  const r = buildDeck({ 'deck.json': JSON.stringify({ title: '', lang: /[가-힣]/.test(b.text) ? 'ko' : 'en' }), 'diagrams/block.dg': b.text });
  // diagnostics count lines inside the block; the fence is line b.start + 1 (1-based) of the .md
  const problems = r.diagnostics.filter((d) => d.file.startsWith('diagrams/') && !d.link).map((d) => ({ ...d, file: name, line: b.start + 1 + (d.line ?? 0) }));
  const want = b.info.match(/(?:^|\s)fig=(\S+)/)?.[1];
  const ids = Object.keys(r.figures);
  const id = want ?? ids[0];
  const found = id !== undefined && id in r.figures;
  if (!found && !problems.some((d) => d.severity === 'error')) problems.push({ severity: 'error', file: name, line: b.start + 1, message: want ? `no figure or view ${want} (have: ${ids.join(', ') || 'none'})` : 'no figure: start the block with fig id "Title"' });
  return { r, id: found ? id : undefined, problems };
}

/** All ```dg blocks of a Markdown text, judged like a .dg file. */
export function checkMarkdown(text: string, name: string): Pick<BuildResult, 'diagnostics' | 'metrics'> {
  const diagnostics: Diagnostic[] = [], metrics: BuildResult['metrics'] = {};
  for (const b of dgBlocks(text.replace(/\r\n?/g, '\n'))) {
    const { r, problems } = buildBlock(b, name);
    diagnostics.push(...problems);
    for (const [id, m] of Object.entries(r.metrics)) {
      let key = id, k = 2;
      while (key in metrics) key = `${id}-${k++}`;
      metrics[key] = m;
    }
  }
  return { diagnostics, metrics };
}

/** The text of the block that holds a figure or view; without an id the first block, with the figure it names. */
export function findBlock(text: string, fig?: string): { text: string; fig?: string } | undefined {
  for (const b of dgBlocks(text.replace(/\r\n?/g, '\n'))) {
    const { r, id } = buildBlock(b, '');
    if (fig === undefined ? id : fig in r.figures) return { text: b.text, fig: fig ?? id };
  }
  return undefined;
}

type Font = (doc: string) => string;
interface Image { block: Block; file: string; title: string; svg: string }

/** Draws every block. Null when one has an error: then nothing may be written. */
function draw(blocks: Block[], input: string, dir: string, font: Font, log: (m: string) => void): Image[] | null {
  const used = new Set<string>(), images: Image[] = [];
  let errors = 0;
  for (const b of blocks) {
    const { r, id, problems } = buildBlock(b, input);
    for (const d of problems) { if (d.severity === 'error') errors++; log(`${d.severity} ${d.file}:${d.line}: ${d.message}`); }
    if (id === undefined) continue;
    const f = r.figures[id];
    let name = id, k = 2;
    while (used.has(name)) name = `${id}-${k++}`;
    used.add(name);
    images.push({ block: b, file: join(dir, `${name}.svg`), title: f.title || id, svg: font(figureSVG(f, { logos: r.logos.ratios, logoUris: r.logos.uris, lang: r.config.lang, background: r.background ?? '#ffffff' })) });
  }
  if (errors) { log(`${errors} error${errors === 1 ? '' : 's'}: nothing written`); return null; }
  return images;
}

const imageLink = (im: Image, md: string) => `![${im.title.replace(/[[\]]/g, '')}](${encodeURI(relative(dirname(md), im.file).split('\\').join('/')).replace(/\(/g, '%28').replace(/\)/g, '%29')})`;

export function markdown(input: string, out: string | undefined, assets: string | undefined, font: Font): number {
  const md = readText(input).replace(/\r\n?/g, '\n');
  const stem = basename(input, extname(input));
  const outFile = out ?? join(dirname(input), `${stem}.out.md`);
  const dir = assets ?? join(dirname(outFile), `${stem}-diagrams`);
  if (outFile === input) { console.error('--out is the input file: the ```dg sources would be lost; use --write, which keeps them, or write to another file'); return 2; }
  const blocks = dgBlocks(md);
  if (!blocks.length) { console.error(`no \`\`\`dg blocks in ${input}`); return 1; }
  const images = draw(blocks, input, dir, font, (m) => console.error(m));
  if (!images) return 1;
  const lines = md.split('\n');
  mkdirSync(dir, { recursive: true });
  for (const im of images) { writeFileSync(im.file, im.svg); console.log(im.file); }
  // replace from the end so earlier line numbers stay valid
  for (const im of [...images].reverse()) lines.splice(im.block.start, im.block.end - im.block.start + 1, imageLink(im, outFile));
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, lines.join('\n'));
  console.log(outFile);
  return 0;
}

// ---- --write ----
const MARK = ['<!-- archdeck:figure -->', '<!-- /archdeck:figure -->'] as const;

/** The line of the opening mark when this block was wrapped before, else -1. */
function wrappedAt(lines: string[], b: Block): number {
  for (let i = b.start - 1; i >= 0; i--) {
    const l = lines[i].trim();
    if (l === MARK[0]) return i;
    if (l === MARK[1] || FENCE.test(lines[i])) return -1;
  }
  return -1;
}

export interface WriteOptions { assets?: string; font: Font; /** Only look: report what is out of date. */ check?: boolean; log?: (m: string) => void }
export interface WriteResult { /** Files written, or out of date with check. */ changed: string[]; blocks: number; ok: boolean }

/** Puts the picture of every ```dg block above it, in the same file. Only what differs is written. */
export function writeInPlace(input: string, o: WriteOptions): WriteResult {
  const log = o.log ?? ((m: string) => console.error(m));
  const raw = readText(input), md = raw.replace(/\r\n?/g, '\n');
  const blocks = dgBlocks(md), changed: string[] = [];
  if (!blocks.length) return { changed, blocks: 0, ok: true };
  const open = blocks.find((b) => !b.closed);
  if (open) { log(`error ${input}:${open.start + 1}: the block is not closed`); return { changed, blocks: blocks.length, ok: false }; }
  const images = draw(blocks, input, o.assets ?? join(dirname(input), `${basename(input, extname(input))}-diagrams`), o.font, log);
  if (!images) return { changed, blocks: blocks.length, ok: false };
  for (const im of images) {
    if (existsSync(im.file) && readFileSync(im.file, 'utf8') === im.svg) continue;
    changed.push(im.file);
    if (!o.check) { mkdirSync(dirname(im.file), { recursive: true }); writeFileSync(im.file, im.svg); }
  }
  const lines = md.split('\n');
  for (const im of [...images].reverse()) {
    const { start, end } = im.block, link = imageLink(im, input), at = wrappedAt(lines, im.block);
    if (at < 0) {
      lines.splice(start, end - start + 1, MARK[0], link, '', '<details><summary>dg</summary>', '', ...lines.slice(start, end + 1), '', '</details>', MARK[1]);
      continue;
    }
    // wrapped before: only the image line is ours to change, so a summary or an <img> written by hand stays
    const i = lines.findIndex((l, n) => n > at && n < start && /^!\[.*\]\(.*\)\s*$/.test(l));
    if (i >= 0) lines[i] = link;
  }
  const next = lines.join('\n');
  if (next !== md) {
    changed.push(input);
    if (!o.check) writeFileSync(input, raw.includes('\r\n') ? next.replace(/\n/g, '\r\n') : next);
  }
  return { changed, blocks: blocks.length, ok: true };
}

const SKIP = new Set(['node_modules', 'dist', '.git']);
const markdownFiles = (path: string): string[] => (statSync(path).isDirectory()
  ? readdirSync(path, { withFileTypes: true }).filter((e) => !SKIP.has(e.name) && (e.isDirectory() || (e.isFile() && isMarkdown(e.name)))).flatMap((e) => markdownFiles(join(path, e.name)))
  : [path]);

/** archdeck md <file|folder>... --write [--check]: one changed file per line on stdout. */
export function writeAll(paths: string[], o: WriteOptions): number {
  let blocks = 0, bad = 0, stale = 0;
  for (const f of paths.flatMap(markdownFiles)) {
    const r = writeInPlace(f, o);
    blocks += r.blocks;
    if (!r.ok) bad++;
    stale += r.changed.length;
    for (const c of r.changed) console.log(c);
  }
  if (!blocks) console.error('no ```dg blocks found');
  if (o.check && stale) console.error('out of date: run archdeck md with --write');
  return bad || (o.check && stale) ? 1 : 0;
}
