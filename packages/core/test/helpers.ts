import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DeckFiles } from '../dist/index.js';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export function readDeck(dir: string): DeckFiles {
  const out: DeckFiles = {};
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else out[relative(dir, p).split('\\').join('/')] = /\.(png|woff2)$/.test(f) ? new Uint8Array(readFileSync(p)) : readFileSync(p, 'utf8');
    }
  };
  walk(dir);
  return out;
}
