import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeText, embedFont, fontFaceCSS, piecesFor, PRETENDARD, type DeckFiles } from 'archdeck-core';

const BINARY = /\.(png|jpe?g|webp|woff2?)$/i;
const SKIP = new Set(['dist', 'node_modules', '.git', '.DS_Store']);

/** A text file (or stdin: 0) in the encodings people save them in. */
export const readText = (p: string | 0): string => decodeText(new Uint8Array(readFileSync(p)));

/** Read a deck folder into the path -> content map the core expects. */
export function readDeck(dir: string): DeckFiles {
  const out: DeckFiles = {};
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      if (SKIP.has(f)) continue;
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else out[relative(dir, p).split('\\').join('/')] = BINARY.test(f) ? new Uint8Array(readFileSync(p)) : readText(p);
    }
  };
  walk(dir);
  return out;
}

export function writeDeck(dir: string, files: DeckFiles) {
  for (const [k, v] of Object.entries(files)) {
    const p = join(dir, k);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, v);
  }
}

// Pretendard pieces ship in archdeck-core/fonts (next to its dist/).
const FONT_DIR = fileURLToPath(new URL(`../fonts/pretendard/${PRETENDARD.dir}/`, import.meta.resolve('archdeck-core')));
const pieceCache = new Map<string, Uint8Array>();

/** Embeds the Pretendard pieces that hold characters of `text` (deckText for a page, the SVG itself for a figure). */
export function withPretendard(doc: string, text = doc): string {
  const loaded: Record<string, Uint8Array> = {};
  for (const f of piecesFor(text)) {
    let b = pieceCache.get(f);
    if (!b) { b = new Uint8Array(readFileSync(join(FONT_DIR, f))); pieceCache.set(f, b); }
    loaded[f] = b;
  }
  return embedFont(doc, fontFaceCSS(loaded));
}
