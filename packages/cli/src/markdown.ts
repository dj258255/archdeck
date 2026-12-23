// archdeck md: ```dg blocks in a Markdown file -> SVG files + image links, for README files and docs that GitHub,
// VS Code preview or any Markdown viewer shows without running anything. Like mermaid-cli's Markdown mode.
import { readText } from './files.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative } from 'node:path';
import { buildDeck, figureSVG } from 'archdeck-core';
import './packs.js';

interface Block { start: number; end: number; info: string; text: string }

/** Fenced blocks whose language is dg or archdeck. start/end are 0-based line indexes of the fences. */
export function dgBlocks(md: string): Block[] {
  const lines = md.split('\n');
  const out: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = lines[i].match(/^(\s{0,3})(`{3,}|~{3,})\s*(dg|archdeck|arch-deck)\b(.*)$/);
    if (!open) continue;
    const fence = open[2];
    const close = new RegExp(`^\\s{0,3}${fence[0] === '`' ? '`' : '~'}{${fence.length},}\\s*$`);
    let j = i + 1;
    while (j < lines.length && !close.test(lines[j])) j++;
    out.push({ start: i, end: j, info: open[4].trim(), text: lines.slice(i + 1, j).join('\n') });
    i = j;
  }
  return out;
}

export function markdown(input: string, out: string | undefined, assets: string | undefined, font: (doc: string) => string): number {
  const md = readText(input).replace(/\r\n?/g, '\n');
  const stem = basename(input, extname(input));
  const outFile = out ?? join(dirname(input), `${stem}.out.md`);
  const dir = assets ?? join(dirname(outFile), `${stem}-diagrams`);
  if (outFile === input) { console.error('--out is the input file: the ```dg sources would be lost; write to another file'); return 2; }
  const blocks = dgBlocks(md);
  if (!blocks.length) { console.error(`no \`\`\`dg blocks in ${input}`); return 1; }
  const lines = md.split('\n');
  const used = new Set<string>();
  const images: { block: Block; file: string; title: string; svg: string }[] = [];
  let errors = 0;
  for (const b of blocks) {
    const r = buildDeck({ 'deck.json': '{"title":""}', 'diagrams/block.dg': b.text });
    // diagnostics count lines inside the block; the fence is line b.start + 1 (1-based) of the .md
    for (const d of r.diagnostics.filter((x) => x.file.startsWith('diagrams/') && !x.link)) {
      if (d.severity === 'error') errors++;
      console.error(`${d.severity} ${input}${d.line ? ':' + (b.start + 1 + d.line) : `:${b.start + 1}`}: ${d.message}`);
    }
    const want = b.info.match(/(?:^|\s)fig=(\S+)/)?.[1];
    const ids = Object.keys(r.figures);
    const id = want ?? ids[0];
    const f = id ? r.figures[id] : undefined;
    if (!f) {
      if (!r.diagnostics.some((d) => d.severity === 'error')) { errors++; console.error(`error ${input}:${b.start + 1}: ${want ? `no figure or view ${want} (have: ${ids.join(', ') || 'none'})` : 'no figure: start the block with fig id "Title"'}`); }
      continue;
    }
    let name = id, k = 2;
    while (used.has(name)) name = `${id}-${k++}`;
    used.add(name);
    images.push({ block: b, file: join(dir, `${name}.svg`), title: f.title || id, svg: font(figureSVG(f, { logos: r.logos.ratios, logoUris: r.logos.uris, background: r.background ?? '#ffffff' })) });
  }
  if (errors) { console.error(`${errors} errors: nothing written`); return 1; }
  mkdirSync(dir, { recursive: true });
  for (const im of images) { writeFileSync(im.file, im.svg); console.log(im.file); }
  // replace from the end so earlier line numbers stay valid
  for (const im of [...images].reverse()) {
    const rel = relative(dirname(outFile), im.file).split('\\').join('/');
    lines.splice(im.block.start, im.block.end - im.block.start + 1, `![${im.title.replace(/[[\]]/g, '')}](${encodeURI(rel)})`);
  }
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, lines.join('\n'));
  console.log(outFile);
  return 0;
}
