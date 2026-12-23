// Builds a deck: a map of deck files -> laid out figures, theme and diagnostics. No file system access, so the same code
// runs in the CLI (Node) and in the web editor (browser). export.ts turns the result into SVG or one HTML page.
//
// Deck layout (paths are keys of DeckFiles):
//   deck.json             {"title", "lang": "en"|"ko", "theme", "style", "box", "legend", "share": {"ban": ["regex", ...]}}
//   diagrams/*.dg         diagram grammar -> laid out figures (one per file plus one per `view` line).
//                         A box with view=<figure id> opens that figure (drill-down)
//   logos/slug.svg|png    user-supplied logos (box attribute logo=slug). None ship with archdeck
//   fonts/*.woff2         optional font, registered as family "ArchDeck"
//   theme.css             optional CSS appended after the built-in styles (and after deck.json theme colors)
import { diagramPaths, stem } from './links.js';
import { BOX_STYLES, DgError, DgSpec, FIG_STYLES, LEGEND_AT, type LegendAt, LINE_KINDS, parse, viewSpec, type BoxStyle } from '../dg/parse.js';
import { Figure, layout, LogoRatios } from '../dg/layout.js';
import { pyRound } from '../dg/num.js';
import { strings } from './l10n.js';
import { isDark, lowContrast, THEME_DEFAULTS } from './contrast.js';
import { STYLES_CSS } from '../assets.generated.js';
import { dataUri, logoRatio, text } from './bytes.js';

export type DeckFiles = Record<string, string | Uint8Array>;

/** deck.json "theme": a mode, or {mode, colors, dark}. colors set theme tokens for both modes, dark overrides them in dark mode. */
export type ThemeConfig = 'auto' | 'light' | 'dark' | { mode?: 'auto' | 'light' | 'dark'; colors?: Record<string, string>; dark?: Record<string, string> };

export interface DeckConfig {
  title?: string;
  lang?: string;
  share?: { ban?: string[] };
  theme?: ThemeConfig;
  /** Default look of every figure that does not name one: clean, sketch, mono or blueprint. */
  style?: string;
  /** Default box look of every figure without fig … box=: icon, card or row. */
  box?: string;
  /** Where every legend sits that no fig … legend= places: bottom (default), right, left, top or none. */
  legend?: string;
}

/** Theme tokens a deck may set (CSS custom properties without the leading --). */
export const THEME_TOKENS = ['bg', 'fg', 'sub', 'faint', 'rule', 'acc', 'zone', 'zone2', 'e-data', 'e-sync', 'e-async', 'e-ctrl', 'bad', 'dg', 'focus'] as const;
const COLOR = /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)|[a-z]+)$/;

/** The built-in dark values, as one declaration list. */
const DARK = /:root\[data-theme="dark"\]\{([^}]*)\}/.exec(STYLES_CSS)?.[1] ?? '';

/**
 * deck.json theme -> [html data-theme value or '', CSS with the token values, the background or undefined when none is set].
 * Unknown tokens and non-colors are warnings. A dark background brings the light text and lines of the dark mode with it;
 * a light one stays out of the dark mode, where the text is light. bg "transparent" leaves pictures without a background.
 */
export function themeOf(t: ThemeConfig | undefined, warn: (m: string) => void): [string, string, string | undefined] {
  if (t === undefined) return ['', '', undefined];
  const o = typeof t === 'string' ? { mode: t } : t;
  const mode = o.mode ?? 'auto';
  if (!['auto', 'light', 'dark'].includes(mode)) warn(`theme mode must be auto, light or dark (got ${mode})`);
  const read = (m: Record<string, string> | undefined, where: string) => Object.fromEntries(Object.entries(m ?? {}).filter(([k, v]) => {
    if (!(THEME_TOKENS as readonly string[]).includes(k)) { warn(`theme ${where}: unknown token ${k} (${THEME_TOKENS.join(' ')})`); return false; }
    if (typeof v !== 'string' || !COLOR.test(v.trim())) { warn(`theme ${where}: ${k} is not a color: ${v}`); return false; }
    return true;
  }).map(([k, v]) => [k, v.trim()]));
  const colors = read(o.colors, 'colors'), own = read(o.dark, 'dark'), { bg, ...rest } = colors;
  const dark = { ...(isDark(bg) ? colors : rest), ...own }, still = mode === 'dark' ? dark : colors;
  // text 4.5:1, lines and marks 3:1 (WCAG 2.2)
  for (const [m, set] of [['light', colors], ['dark', dark]] as const) {
    if (m === 'light' && mode === 'dark' || m === 'dark' && mode === 'light') continue;
    for (const x of lowContrast(m, set)) warn(`theme ${m}: ${x.token} on bg has contrast ${x.ratio}:1, needs ${x.need}:1 (WCAG 2.2)`);
  }
  const decl = (m: Record<string, string>) => Object.entries(m).filter(([k, v]) => k !== 'bg' || v !== 'transparent').map(([k, v]) => `--${k}:${v}`).join(';');
  const base = decl(still), inDark = decl(dark);
  let css = mode === 'dark' || isDark(bg) ? `:root{${DARK}}\n` : '';
  if (base) css += `:root{${base}}\n`;
  if (inDark) css += `:root[data-theme="dark"]{${inDark}}\n@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){${inDark}}}\n`;
  return [mode === 'light' || mode === 'dark' ? mode : '', css, still.bg ?? (mode === 'dark' ? THEME_DEFAULTS.dark.bg : undefined)];
}

export interface Diagnostic {
  file: string;
  line?: number;
  message: string;
  severity: 'error' | 'warning';
  /** A link to another file (view=): cannot be judged when one file is looked at alone. */
  link?: boolean;
}

export interface BuildOptions {
  /** A shared theme style sheet (CLI --theme), applied after deck.json colors and before the deck's own theme.css. */
  themeCSS?: string;
}

export interface BuildResult {
  diagnostics: Diagnostic[];
  figures: Record<string, Figure>;
  /** The parsed text of each figure, to open its boxes in place (expandAll). */
  specs: Record<string, DgSpec>;
  metrics: Record<string, { crossings: number; edge_through_node: number; zone_label_on_line: number }>;
  /** Theme CSS added after the built-in styles (deck.json colors, --theme file, theme.css), for standalone SVG and PNG too. */
  themeCSS: string;
  /** Background of the pictures when deck.json theme sets one (a colour or "transparent"): figureSVG's `background`. */
  background?: string;
  /** 'light' or 'dark' when deck.json theme fixes one, else '' (follows the device). */
  mode: string;
  /** @font-face rule of the deck's own fonts/*.woff2, or ''. */
  fontCSS: string;
  config: DeckConfig;
  /** logo slug -> width/height ratio and data URI; dark: logos whose colours are inverted in dark mode (logos/dark.txt) */
  logos: { ratios: LogoRatios; uris: Record<string, string>; dark: string[] };
}

const inDir = (files: DeckFiles, dir: string, ext: string[]) =>
  Object.keys(files).filter((p) => p.startsWith(dir + '/') && !p.slice(dir.length + 1).includes('/') && ext.some((e) => p.endsWith(e))).sort();

const lineOf = (src: string, id: string): number | undefined => {
  const k = src.split('\n').findIndex((l) => { const w = l.trim().split(/\s+/); return (w[0] === 'node' || w[0] === 'table') && w[1] === id; });
  return k < 0 ? undefined : k + 1;
};

/** The figure in words for screen readers: boxes (name, description, alt=) and lines (from → to, label, kind). */
export function describe(S: DgSpec, L: Record<string, string>): string {
  const name = (id: string) => (id.startsWith('@') ? S.zones.find((z) => z.id === id.slice(1))?.label ?? id : S.nodes.get(id)?.name ?? id);
  const boxes = [...S.nodes.values()].map((n) => [n.no ? `${n.no}. ` : '', n.name, n.sub ? ` (${n.sub})` : '', n.alt ? `: ${n.alt}` : ''].join(''));
  const lines = S.edges.filter((e) => !e.t.includes('~')).map((e) => `${name(e.f)} → ${name(e.t)}${e.lb ? ` (${[e.lb, e.lb2].filter(Boolean).join(' ')})` : ''}, ${L['line.' + (e.k ?? 'data')] ?? e.k}`);
  const count = (key: string, n: number) => L[n === 1 && L[`${key}.1`] ? `${key}.1` : key].replace('{n}', String(n));
  return `${count('a11y.boxes', boxes.length)}: ${boxes.join('; ')}. ${count('a11y.lines', lines.length)}: ${lines.join('; ')}.`;
}

export function buildDeck(files: DeckFiles, opts: BuildOptions = {}): BuildResult {
  const diagnostics: Diagnostic[] = [];
  const warn = (file: string, message: string, line?: number) => diagnostics.push({ file, message, line, severity: 'warning' });
  let config: DeckConfig = {};
  if (files['deck.json'] !== undefined) {
    try { config = JSON.parse(text(files['deck.json'])); } catch (e) {
      diagnostics.push({ file: 'deck.json', message: (e as Error).message, severity: 'error' });
    }
  }

  // logos (user supplied)
  const LOGO: LogoRatios = {};
  const LOGO_URI: Record<string, string> = {};
  for (const p of inDir(files, 'logos', ['.svg', '.png'])) {
    const s = stem(p);
    LOGO[s] = pyRound(logoRatio(p, files[p]), 2);
    LOGO_URI[s] = dataUri(p, files[p]);
  }
  const LOGO_DARK = files['logos/dark.txt'] !== undefined ? text(files['logos/dark.txt']).split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : [];

  // diagrams
  let deckStyle: string | undefined;
  if (config.style !== undefined) {
    if ((FIG_STYLES as readonly string[]).includes(config.style)) deckStyle = config.style;
    else warn('deck.json', `style must be ${FIG_STYLES.join(', ')} (got ${config.style})`);
  }
  let deckBox: BoxStyle | undefined;
  if (config.box !== undefined) {
    if ((BOX_STYLES as readonly string[]).includes(config.box)) deckBox = config.box as BoxStyle;
    else warn('deck.json', `box must be ${BOX_STYLES.join(', ')} (got ${config.box})`);
  }
  let deckLegend: LegendAt | undefined;
  if (config.legend !== undefined) {
    if ((LEGEND_AT as readonly string[]).includes(config.legend)) deckLegend = config.legend as LegendAt;
    else warn('deck.json', `legend must be ${LEGEND_AT.join(', ')} (got ${config.legend})`);
  }
  const figures: Record<string, Figure> = {};
  const specs: BuildResult['specs'] = {};
  const metrics: BuildResult['metrics'] = {};
  const from: Record<string, string> = {}; // figure id -> its file
  const broken = new Set<string>();
  const links: { file: string; line?: number; box: string; view: string; own: string }[] = [];
  for (const p of diagramPaths(files)) {
    try {
      const spec = parse(text(files[p]), p);
      if (!spec.id) spec.id = stem(p);
      if (spec.unused) warn(p, `not used any more: ${spec.unused.join(', ')} (archdeck draws diagrams only; view= opens a detail figure)`);
      for (const e of spec.edges) if (e.k !== undefined && !(LINE_KINDS as readonly string[]).includes(String(e.k))) warn(p, `unknown line kind ${e.k} (${LINE_KINDS.join(', ')})`, e._line);
      if (!spec.box && deckBox) spec.box = deckBox;
      if (!spec.legendAt && deckLegend) spec.legendAt = deckLegend;
      for (const n of spec.nodes.values()) if (n.vw) links.push({ file: p, line: lineOf(text(files[p]), n.id), box: n.id, view: String(n.vw), own: spec.id });
      for (const s of [spec, ...spec.views.map((v) => viewSpec(spec, v))]) {
        const r = layout(s, LOGO);
        if (!r.figure.style && deckStyle && deckStyle !== 'clean') r.figure.style = deckStyle;
        r.figure.desc = describe(s, strings(config.lang));
        // the first one stays, the way the editor and the tree find it
        if (figures[r.figure.id]) { diagnostics.push({ file: p, message: `duplicate figure id ${r.figure.id} (also in ${from[r.figure.id]})`, severity: 'error' }); continue; }
        from[r.figure.id] = p;
        figures[r.figure.id] = r.figure;
        specs[r.figure.id] = s;
        metrics[r.figure.id] = r.metrics;
        for (const m of r.warnings) warn(p, s === spec ? m : `view ${s.id}: ${m}`);
      }
    } catch (e) {
      for (const m of text(files[p]).matchAll(/^\s*(?:fig|view)\s+(\S+)/gm)) broken.add(m[1]);
      broken.add(stem(p));
      if (e instanceof DgError) diagnostics.push({ file: p, line: e.line || undefined, message: e.message.startsWith(p + ':') ? e.message.slice(p.length + 1).replace(/^\d+: ?/, '').trim() : e.message, severity: 'error' });
      else diagnostics.push({ file: p, message: (e as Error).message, severity: 'error' });
    }
  }

  for (const l of links) {
    if (l.view === l.own) warn(l.file, `box ${l.box}: view points to its own figure`, l.line);
    // a file that does not parse has its own error; its boxes may well be fine
    else if (!(l.view in figures) && !broken.has(l.view)) diagnostics.push({ file: l.file, line: l.line, message: `box ${l.box}: unknown view ${l.view}`, severity: 'error', link: true });
  }
  for (const [id, s] of Object.entries(specs)) for (const e of s.edges) for (const [key, end] of [['in', e.t], ['out', e.f]]) {
    if (e[key] === undefined || !from[id]) continue;
    const say = (message: string) => { if (!diagnostics.some((d) => d.file === from[id] && d.line === e._line && d.message === message)) diagnostics.push({ file: from[id], line: e._line, message, severity: 'error', link: true }); };
    let at = s, box = end;
    for (const part of String(e[key]).split('.')) {
      const view = at.nodes.get(box)?.vw;
      if (!view) { say(`${key}=${e[key]}: ${box} has no view=`); break; }
      if (!specs[String(view)]) break; // reported at the box
      at = specs[String(view)];
      if (!at.nodes.has(part)) { say(`${key}=${e[key]}: no such box in ${view}`); break; }
      box = part;
    }
  }
  const lost = Object.keys(files).filter((p) => p.endsWith('.dg') && !p.startsWith('diagrams/')).sort();
  for (const p of lost) warn(p, 'not read: diagram files go under diagrams/');
  const usedLogos = new Set<string>();
  for (const f of Object.values(figures)) for (const n of f.nodes) if (n.lg) usedLogos.add(String(n.lg));
  for (const x of [...usedLogos].sort()) if (!(x in LOGO)) warn('logos', `missing logo ${x} (add logos/${x}.svg). Boxes fall back to the line icon`);

  // files and settings of older decks that made slides
  const old = [...new Set(Object.keys(files).map((p) => p.match(/^(slides|panels|plugins)\/|^terms\.json$/)?.[0]).filter((x): x is string => !!x))].sort();
  if (old.length) warn(old[0], `not used any more: ${old.join(', ')} (archdeck draws diagrams only)`);
  if ('transition' in config) warn('deck.json', 'not used any more: transition (archdeck draws diagrams only)');

  const font = inDir(files, 'fonts', ['.woff2'])[0];
  const fontCSS = font ? `@font-face{font-family:"ArchDeck";src:url("${dataUri(font, files[font])}") format("woff2");font-display:swap}` : '';
  const [mode, colors, background] = themeOf(config.theme, (m) => warn('deck.json', m));
  const themeCSS = [colors, opts.themeCSS ?? '', files['theme.css'] !== undefined ? text(files['theme.css']) : ''].filter(Boolean).join('\n');
  return { diagnostics, figures, specs, metrics, themeCSS, background, mode, fontCSS, config, logos: { ratios: LOGO, uris: LOGO_URI, dark: LOGO_DARK } };
}
