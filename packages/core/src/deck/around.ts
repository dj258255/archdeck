// Which files belong to a .dg file opened on its own in an editor: its deck folder, or just the figures next to it.
import type { DeckFiles } from './build.js';
import { figureFiles } from './links.js';

const PART = /^(deck\.json|theme\.css|diagrams\/.+\.dg|logos\/[^/]+\.(svg|png)|logos\/dark\.txt|fonts\/[^/]+\.woff2)$/;

/** Paths use "/". The result maps each path to its place in the deck; alone: there is no diagrams/ folder above the file. */
export function aroundFile(path: string, all: Iterable<string>): { root: string; alone: boolean; files: Map<string, string> } {
  const dir = path.slice(0, path.lastIndexOf('/') + 1), at = `/${dir}`.lastIndexOf('/diagrams/');
  const files = new Map<string, string>();
  if (at >= 0) {
    const root = dir.slice(0, at);
    for (const p of [...all, path]) if (p.startsWith(root) && PART.test(p.slice(root.length))) files.set(p, p.slice(root.length));
    return { root, alone: false, files };
  }
  for (const p of [...all, path]) if (p.endsWith('.dg') && p.startsWith(dir) && !p.slice(dir.length).includes('/')) files.set(p, `diagrams/${p.slice(dir.length)}`);
  return { root: dir, alone: true, files };
}

/** Of loose files, the one at `key` and those its boxes lead to. Others in the folder have nothing to do with it. */
export function reachable(files: DeckFiles, key: string): DeckFiles {
  const all = figureFiles(files).sort((a, b) => Number(b.path === key) - Number(a.path === key));
  const out: DeckFiles = {}, todo = all.filter((f) => f.path === key);
  for (let f = todo.pop(); f; f = todo.pop()) {
    if (f.path in out) continue;
    out[f.path] = files[f.path];
    for (const o of f.opens) { const to = all.find((x) => x.id === o.view || x.views.some((v) => v.id === o.view)); if (to) todo.push(to); }
  }
  return out;
}
