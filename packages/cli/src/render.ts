// archdeck render: one .dg file (or stdin, or a Markdown file) to one picture, no deck folder.
// Same shape as mermaid-cli: `mmdc -i in.mmd -o out.svg` ↔ `archdeck render -i in.dg -o out.svg`.
// Also the Node API: import { run } from 'archdeck'; await run('in.dg', 'out.png').
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, resolve } from 'node:path';
import { buildDeck, convert, type ConvertFormat, figureSVG, parse, svgSize, themeOf, viewSpec } from 'archdeck-core';
import { Browser, BrowserError, findBrowser, svgPDF, svgPNG } from './chrome.js';
import { readText, withPretendard } from './files.js';
import { markdown } from './markdown.js';
import './packs.js';

export const RENDER_FORMATS = ['svg', 'png', 'pdf', 'excalidraw', 'drawio', 'mermaid', 'd2', 'plantuml'] as const;
export type RenderFormat = (typeof RENDER_FORMATS)[number];
const EXT: Record<string, RenderFormat> = { svg: 'svg', png: 'png', pdf: 'pdf', excalidraw: 'excalidraw', drawio: 'drawio', mmd: 'mermaid', d2: 'd2', puml: 'plantuml' };

export interface RenderOptions {
  /** Output format; default from the output file's extension, else svg. */
  format?: RenderFormat;
  /** Figure or view id; default the first figure. */
  fig?: string;
  /** Page colour behind the figure: a CSS colour or "transparent". Default white. */
  background?: string;
  /** PNG pixel scale. Default 2. */
  scale?: number;
  /** en or ko for words the renderer adds. Default: ko when the text has Hangul. */
  lang?: string;
  /** Look when the figure names none: clean, sketch, mono or blueprint. */
  style?: string;
  /** false leaves the Pretendard pieces out of SVG output. */
  font?: boolean;
  browserPath?: string;
  /** Where messages go. Default console.error. */
  log?: (m: string) => void;
}

/** Renders input ("-" for stdin text passed as `text`) to output ("-" for stdout). Returns an exit code. */
export async function run(input: string, output: string | undefined, o: RenderOptions = {}, text?: string): Promise<number> {
  const log = o.log ?? ((m: string) => console.error(m));
  const font = o.font === false ? (d: string) => d : withPretendard;
  if (input !== '-' && /\.(md|markdown)$/i.test(input)) return markdown(resolve(input), output ? resolve(output) : undefined, undefined, font);
  const src = text ?? readText(input === '-' ? 0 : input);
  const name = input === '-' ? 'stdin.dg' : basename(input);
  const fmt: RenderFormat | undefined = o.format ?? (output && output !== '-' ? EXT[extname(output).slice(1).toLowerCase()] : undefined) ?? 'svg';
  if (!RENDER_FORMATS.includes(fmt)) { log(`unknown format ${fmt} (${RENDER_FORMATS.join(', ')})`); return 2; }
  const out = output ?? (input === '-' ? '-' : input.replace(/\.[^./\\]*$/, '') + '.' + (Object.entries(EXT).find(([, f]) => f === fmt)?.[0] ?? fmt));
  if ((fmt === 'png' || fmt === 'pdf') && out === '-') { log(`${fmt} needs an output file (-o)`); return 2; }
  const lang = o.lang ?? (/[가-힣]/.test(src) ? 'ko' : 'en');
  const r = buildDeck({ 'deck.json': JSON.stringify({ title: '', lang, ...(o.style ? { style: o.style } : {}) }), [`diagrams/${name}`]: src });
  const badStyle = r.diagnostics.find((d) => d.file === 'deck.json' && d.message.startsWith('style'));
  if (badStyle) { log(badStyle.message); return 2; }
  let errors = 0;
  for (const d of r.diagnostics.filter((x) => x.file.startsWith('diagrams/') && !x.link)) {
    if (d.severity === 'error') errors++;
    log(`${d.severity} ${input === '-' ? 'stdin' : input}${d.line ? ':' + d.line : ''}: ${d.message}`);
  }
  if (errors) return 1;
  const ids = Object.keys(r.figures);
  const id = o.fig ?? ids[0];
  const F = id ? r.figures[id] : undefined;
  if (!F) { log(o.fig ? `no figure or view ${o.fig} (have: ${ids.join(', ') || 'none'})` : 'no figure: start with fig id "Title"'); return 1; }
  const write = (data: string | Buffer) => {
    if (out === '-') { process.stdout.write(data); return; }
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(out, data);
    log(resolve(out));
  };
  if (fmt === 'svg' || fmt === 'png' || fmt === 'pdf') {
    const bg = o.background ?? r.background ?? '#ffffff';
    const svg = font(figureSVG(F, { logos: r.logos.ratios, logoUris: r.logos.uris, lang, background: bg, themeCSS: (o.background ? themeOf({ colors: { bg } }, () => {})[1] : '') + r.themeCSS, still: fmt !== 'svg' }));
    if (fmt === 'svg') { write(svg); return 0; }
    let b: Browser | null = null;
    try {
      b = await Browser.launch(findBrowser(o.browserPath));
      const { w, h } = svgSize(svg);
      write(fmt === 'png' ? await svgPNG(b, svg, w, h, o.scale ?? 2, bg === 'transparent') : await svgPDF(b, svg, w, h));
      return 0;
    } catch (e) {
      if (e instanceof BrowserError) { log(e.message); return 1; }
      throw e;
    } finally { await b?.close(); }
  }
  const S = parse(src, name);
  if (!S.id) S.id = name.replace(/\.dg$/, '');
  const spec = id === S.id ? S : viewSpec(S, S.views.find((v) => v.id === id)!);
  const c = convert(spec, fmt as ConvertFormat, F);
  write(c.text);
  for (const m of new Set(c.lost)) log(`  note: ${m}`);
  return 0;
}
