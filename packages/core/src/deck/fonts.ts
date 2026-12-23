// Default font: Pretendard (OFL-1.1, fonts/pretendard/), in the author's own 92-piece dynamic subset.
// A built page names "Pretendard" first; to look the same on machines without it installed, the caller embeds the
// pieces whose characters the page uses as data URIs (embedFont). The core has no file system access, so the caller
// loads the piece bytes: the CLI from this package's fonts/ folder, the web editor from the site's /fonts/.
import { PRETENDARD_PIECES } from '../fonts.generated.js';
import type { DeckFiles } from './build.js';
import { b64 } from './bytes.js';
import { strings } from './l10n.js';

export interface FontPiece { file: string; ranges: number[] }
export interface FontSet { family: string; weight: string; dir: string; pieces: FontPiece[]; notice: string }

/** Pretendard Variable: one file per piece covers every weight (45–920). `dir` is relative to the fonts/pretendard folder. */
export const PRETENDARD: FontSet = {
  family: 'Pretendard', weight: '45 920', dir: 'woff2-dynamic-subset', pieces: PRETENDARD_PIECES,
  // OFL-1.1 asks copies to carry the copyright and license; the pieces hold them in their name table, this repeats them in plain text
  notice: 'Pretendard 1.3.9, Copyright (c) 2021 Kil Hyung-jin, with Reserved Font Name Pretendard. SIL Open Font License 1.1: https://openfontlicense.org',
};

const owners = new WeakMap<FontSet, Map<number, number>>();
function owner(set: FontSet): Map<number, number> {
  let m = owners.get(set);
  if (!m) {
    m = new Map();
    set.pieces.forEach((p, k) => {
      for (let i = 0; i < p.ranges.length; i += 2) for (let c = p.ranges[i]; c <= p.ranges[i + 1]; c++) if (!m!.has(c)) m!.set(c, k);
    });
    owners.set(set, m);
  }
  return m;
}

/** File names of the pieces that hold at least one character of `text`, in piece order. */
export function piecesFor(text: string, set: FontSet = PRETENDARD): string[] {
  const own = owner(set);
  const seen = new Set<number>();
  const used = new Set<number>();
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (seen.has(c)) continue;
    seen.add(c);
    const k = own.get(c);
    if (k !== undefined) used.add(k);
  }
  return [...used].sort((a, b) => a - b).map((k) => set.pieces[k].file);
}

const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');

/**
 * The characters a figure page can show: the diagrams and deck.json, the interface strings and printable ASCII.
 * Scanning the built page instead would also pick up characters that only occur in the page's code
 * (regular expressions, notes), each pulling a 20–40 KB piece the reader never sees.
 */
export function deckText(files: DeckFiles, lang = 'en'): string {
  const own = Object.entries(files).filter(([k, v]) => typeof v === 'string' && (k === 'deck.json' || k.startsWith('diagrams/'))).map(([, v]) => v as string);
  return [ASCII, ...Object.values(strings(lang)), ...own].join('\n');
}

const hex = (n: number) => n.toString(16);
function unicodeRange(p: FontPiece): string {
  const out: string[] = [];
  for (let i = 0; i < p.ranges.length; i += 2) out.push(p.ranges[i] === p.ranges[i + 1] ? `U+${hex(p.ranges[i])}` : `U+${hex(p.ranges[i])}-${hex(p.ranges[i + 1])}`);
  return out.join(',');
}

/** @font-face rules with the given piece bytes inlined as data URIs (unicode-range per piece). */
export function fontFaceCSS(loaded: Record<string, Uint8Array>, set: FontSet = PRETENDARD): string {
  const faces = set.pieces
    .filter((p) => loaded[p.file])
    .map((p) => `@font-face{font-family:"${set.family}";font-weight:${set.weight};font-display:swap;src:url(data:font/woff2;base64,${b64(loaded[p.file])}) format("woff2");unicode-range:${unicodeRange(p)}}`);
  return faces.length ? [`/* ${set.notice} */`, ...faces].join('\n') : '';
}

/** Puts font rules at the start of the first <style> of a built page or standalone SVG. */
export function embedFont(doc: string, css: string): string {
  if (!css) return doc;
  const i = doc.indexOf('<style>');
  if (i < 0) return doc;
  const at = i + '<style>'.length;
  return doc.slice(0, at) + '\n' + css + '\n' + doc.slice(at);
}
