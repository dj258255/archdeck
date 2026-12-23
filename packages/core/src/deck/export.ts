// Exports: one HTML page with every figure (and its ban-word check), standalone SVG of a figure,
// and a compact URL-safe encoding of a whole deck (for "share by link" without a server).
import { creditComment } from '../dg/icons.js';
import { PAGE_CSS, PAGE_HTML, PAGE_JS, STYLES_CSS } from '../assets.generated.js';
import type { DgNode } from '../dg/parse.js';
import { makeFigSVG } from '../figsvg.generated.js';
import { PAGE_ENGINE } from '../page-engine.generated.js';
import type { PageData } from '../page-engine.js';
import type { Figure } from '../dg/layout.js';
import { buildDeck, BuildOptions, BuildResult, DeckFiles } from './build.js';
import { strings } from './l10n.js';
import { b64, bytes, text } from './bytes.js';

/** Always checked before writing a share file: local paths, kube config, DB password variables, JWT-looking tokens. */
export const DEFAULT_BAN = [String.raw`\.\./\.\./`, String.raw`~/\.kube`, 'PGPASSWORD', String.raw`eyJ[A-Za-z0-9_-]{20,}\.eyJ`, String.raw`/Users/[^/\s"]+`, String.raw`/home/[^/\s"]+/`];

export interface ShareResult extends BuildResult {
  html: string;
  banHits: { pattern: string; match: string }[];
}

const xesc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Every figure of a build as one self-contained HTML page: pick a figure, click a view= box to go in, zoom.
 *  inject: an extra script (live reload in `archdeck serve`). */
/** The script that opens boxes in place, or nothing when no box has a detail. Text of a box that is not drawn stays out. */
function pageEngine(r: BuildResult, words: Record<string, string>): string {
  const figs = Object.values(r.figures);
  if (!figs.some((f) => f.nodes.some((n) => n.vw && String(n.vw) in r.specs))) return '';
  const used = new Set(figs.flatMap((f) => f.nodes.map((n) => String(n.lg ?? ''))));
  const pick = <T>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => used.has(k)));
  const data: PageData = {
    figs: Object.fromEntries(Object.entries(r.specs).map(([id, s]) => {
      const nodes = [...s.nodes].map(([k, n]): [string, DgNode] => { const o = { ...n }; for (const x of ['ev', 'dv', 'alt']) delete o[x]; return [k, o]; });
      return [id, { ...s, nodes, look: r.figures[id]?.style }];
    })),
    icons: Object.assign({}, ...figs.map((f) => f.icons ?? {})), ratios: pick(r.logos.ratios), uris: pick(r.logos.uris), dark: r.logos.dark, words,
  };
  return `${PAGE_ENGINE}\nconst archdeckOpen=archdeckPage.start(${JSON.stringify(data).replace(/</g, '\\u003c')});\n`;
}

export function deckPage(r: BuildResult, inject = ''): string {
  const L = strings(r.config.lang);
  const draw = makeFigSVG(r.logos.ratios, r.logos.uris, L, r.logos.dark);
  // the theme's own comments are work notes and stay out of a page that may be shared
  const css = [r.fontCSS, STYLES_CSS, PAGE_CSS, r.themeCSS.replace(/\/\*[\s\S]*?\*\//g, '')].filter(Boolean).join('\n').replace(/<\/style/gi, '<\\/style');
  const figures = Object.values(r.figures).map((f) => {
    const title = xesc(f.title || f.id);
    return `<section class="fig" data-fig="${xesc(f.id)}" data-title="${title}"><h1 class="path">${title}</h1><div class="pic">${draw(f)}</div></section>`;
  }).join('\n');
  const credits = [...new Set(Object.values(r.figures).flatMap((f) => f.credits ?? []))];
  const parts: Record<string, string> = {
    '{{LANG}}': xesc(r.config.lang ?? 'en') + (r.mode ? `" data-theme="${r.mode}` : ''),
    '{{TITLE}}': xesc(r.config.title || 'Architecture'),
    '<!--STYLES-->': (credits.length ? creditComment(credits) : '') + `<style>\n${css}</style>`,
    '<!--FIGURES-->': figures,
    '<!--SCRIPT-->': pageEngine(r, L) + PAGE_JS + inject,
  };
  // one pass, so a figure text that looks like a placeholder stays as it is
  return PAGE_HTML.replace(/\{\{([A-Za-z.]+)\}\}|<!--[A-Z]+-->/g, (m, k: string | undefined) => parts[m] ?? (k && k in L ? xesc(L[k]) : m));
}

/** Build the page and check it against ban patterns (DEFAULT_BAN + deck.json share.ban). */
export function exportDeck(files: DeckFiles, extraBan: string[] = [], opts: BuildOptions = {}): ShareResult {
  const r = buildDeck(files, opts);
  const html = deckPage(r);
  const ban = [...DEFAULT_BAN, ...(r.config.share?.ban ?? []), ...extraBan];
  const scan = html.replace(/data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+/g, '');
  const banHits: ShareResult['banHits'] = [];
  for (const p of ban) {
    let re: RegExp;
    try { re = new RegExp(p, 'g'); } catch { r.diagnostics.push({ file: 'deck.json', message: `bad ban pattern ${p}`, severity: 'error' }); continue; }
    for (const m of scan.matchAll(re)) banHits.push({ pattern: p, match: m[0] });
  }
  return { ...r, html, banHits };
}

/** Inline-styled CSS for standalone SVGs: light theme variables + every rule that targets svg (of the built-in styles, or of `source`). */
export function svgCSS(source = STYLES_CSS): string {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) {
        const rule = css.slice(start, i + 1).trim();
        start = i + 1;
        const sel = rule.slice(0, rule.indexOf('{')).trim();
        if (sel === '@keyframes fflow' || sel.startsWith('@keyframes fmarch')) out.push(rule); // flowing dots and dashes keep moving in a standalone SVG
        if (sel.startsWith('@')) continue;
        // on the figure only: icons are nested <svg> and would reset to these values, undoing a look's colours
        if (sel === ':root' || sel === ':root[data-theme="light"]') out.push('svg.ifig' + rule.slice(rule.indexOf('{')));
        else if (/svg|\.ifig|\.fl\b|\.fst\b/.test(sel)) out.push(rule);
      }
    }
  }
  return out.join('\n');
}

const STILL_FLOW = /<path class="fflow[^"]*" d="[^"]*"\/>/g;

export interface SvgOptions { logos?: Record<string, number>; logoUris?: Record<string, string>; lang?: string; /** a colour, or "transparent" */ background?: string; /** BuildResult.themeCSS: deck theme colors (light) */ themeCSS?: string; /** PNG · PDF: a still picture, so no flowing dots */ still?: boolean; /** false leaves the legend out (default: drawn where fig … legend= or deck.json says) */ legend?: boolean }

/** Rough text width at 15px (Pretendard): wide for Hangul and CJK, narrower for Latin. Only places legend items. */
const legendTextW = (t: string) => [...t].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 15 : /[A-Z]/.test(c) ? 10 : /[ .,·:;|il]/.test(c) ? 4.5 : 8.4), 0);

/** The figure's legend as SVG, and the frame that holds both: x and y are negative when it sits left or on top, so the
 *  figure keeps its own coordinates. */
function svgLegend(fig: Figure, T: Record<string, string>): { g: string; x: number; y: number; w: number; h: number } | null {
  const items = [
    ...(fig.legend?.lines ?? []).map(([k, t]) => ({ s: `<path class="fe ${xesc(k)}" d="M0 0H26"/>`, t: t || T['line.' + k] || k })),
    ...(fig.legend?.st ?? []).map(([s, t]) => ({ s: `<rect class="lst ${xesc(s)}" x="3" y="-7" width="20" height="14" rx="3"/>`, t })),
  ];
  const at = fig.lgAt ?? 'bottom';
  if (!items.length || at === 'none') return null;
  const row = (it: { s: string; t: string }, x: number, y: number) => `<g transform="translate(${x.toFixed(1)} ${y})">${it.s}<text x="34" y="0">${xesc(it.t)}</text></g>`;
  // blueprint paints its own paper, so the legend's part gets some too
  const group = (body: string, x: number, y: number, w: number, h: number) => `<g class="flgs">${fig.style === 'blueprint' ? `<rect class="fbg" x="${x}" y="${y}" width="${w}" height="${h}"/>` : ''}${body}</g>`;
  if (at === 'right' || at === 'left') {
    const w = Math.ceil(Math.max(...items.map((it) => 34 + legendTextW(it.t))) + 36);
    const h = Math.max(fig.h, 24 + items.length * 28), x = at === 'right' ? fig.w : -w;
    const body = items.map((it, i) => row(it, at === 'right' ? x + 12 : x + 24, 36 + i * 28)).join('');
    return { g: group(body, x, 0, w, h), x: Math.min(0, x), y: 0, w: fig.w + w, h };
  }
  const spots: [number, number][] = [];
  let x = 24, y = 18;
  for (const it of items) {
    const iw = 34 + legendTextW(it.t);
    if (x > 24 && x + iw > fig.w - 24) { x = 24; y += 26; }
    spots.push([x, y]);
    x += iw + 24;
  }
  const h = y + 22, top = at === 'top' ? -h : fig.h;
  return { g: group(items.map((it, i) => row(it, spots[i][0], top + spots[i][1])).join(''), 0, top, fig.w, h), x: 0, y: Math.min(0, top), w: fig.w, h: fig.h + h };
}

/** Width and height of a standalone SVG from figureSVG (it grows when the legend is drawn in). */
export function svgSize(svg: string): { w: number; h: number } {
  const m = svg.match(/^(?:<!--[\s\S]*?-->\s*)*<svg [^>]*?width="([\d.]+)" height="([\d.]+)"/); // a pack notice comment may come first
  if (!m) throw new Error('not a figureSVG document');
  return { w: Number(m[1]), h: Number(m[2]) };
}

/** One figure as a standalone SVG document (styles inlined, logos as data URIs). */
export function figureSVG(fig: Figure, o: SvgOptions = {}): string {
  const T = strings(o.lang);
  const html = makeFigSVG(o.logos ?? {}, o.logoUris ?? {}, T)(fig);
  let svg = html.slice(html.indexOf('<svg class="ifig'), html.lastIndexOf('</svg>') + 6); // icons are nested <svg>; the figure closes last
  if (o.still) svg = svg.replace(STILL_FLOW, '').replace(/ fmarch"/g, '"');
  const lg = o.legend === false ? null : svgLegend(fig, T);
  const X = lg?.x ?? 0, Y = lg?.y ?? 0, W = lg?.w ?? fig.w, H = lg?.h ?? fig.h;
  if (lg) svg = svg.replace(`viewBox="0 0 ${fig.w} ${fig.h}"`, `viewBox="${X} ${Y} ${W} ${H}"`).replace(/<\/svg>$/, `${lg.g}</svg>`);
  const bg = o.background && o.background !== 'transparent' ? `<rect x="${X}" y="${Y}" width="${W}" height="${H}" fill="${o.background}"/>` : '';
  // the glow behind line labels takes the paper colour (blueprint paints its own paper)
  const halo = o.background && fig.style !== 'blueprint' ? `\nsvg.ifig{--halo:${o.background}}` : '';
  const credit = fig.credits?.length ? creditComment(fig.credits) : '';
  return credit + svg
    .replace('<svg class="ifig', `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" class="ifig`)
    .replace('<defs>', `<style>${svgCSS()}${o.themeCSS ? '\n' + svgCSS(o.themeCSS) : ''}${halo}\n@media (prefers-reduced-motion:reduce){svg.ifig .fflow{display:none}svg.ifig .fe.fmarch{animation:none}}\nsvg{font-family:"ArchDeck","Pretendard","Pretendard Variable",-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif}</style>${bg}<defs>`);
}

// ---- share link encoding: deflate-raw + base64url of a JSON file map (binary files as base64) ----
type Packed = Record<string, string | { b64: string }>;

async function pipe(u: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([u as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export async function encodeDeck(files: DeckFiles): Promise<string> {
  const packed: Packed = {};
  for (const [k, v] of Object.entries(files)) packed[k] = typeof v === 'string' ? v : { b64: b64(v) };
  const z = await pipe(bytes(JSON.stringify(packed)), new CompressionStream('deflate-raw'));
  return b64(z).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

export async function decodeDeck(s: string): Promise<DeckFiles> {
  const raw = await pipe(unb64(s), new DecompressionStream('deflate-raw'));
  const packed = JSON.parse(text(raw)) as Packed;
  const files: DeckFiles = {};
  for (const [k, v] of Object.entries(packed)) files[k] = typeof v === 'string' ? v : unb64(v.b64);
  return files;
}
