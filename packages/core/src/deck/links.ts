// The .dg files of a deck and how their figures hang together. The one source is view=<figure id> on a box: where a file
// lies under diagrams/ says nothing about it, so files can be sorted into folders and moved without breaking a link.
import { parse } from '../dg/parse.js';
import { FIGURE_ID, renameInLines } from '../dg/edit.js';
import type { DeckFiles } from './build.js';
import { text } from './bytes.js';

/** Every diagram file, folders under diagrams/ included. */
export const diagramPaths = (files: DeckFiles): string[] => Object.keys(files).filter((p) => p.startsWith('diagrams/') && p.endsWith('.dg')).sort();
/** The id a file name gives. macOS may store Hangul names decomposed; written ids are composed. */
export const stem = (p: string) => p.replace(/^.*\/|\.[^./]+$/g, '').normalize('NFC');
const src = (files: DeckFiles, p: string) => text(files[p]);

export interface FigureFile {
  id: string;
  title: string;
  path: string;
  /** Figures its boxes open. */
  opens: { box: string; name: string; view: string }[];
  /** Smaller figures of the same file (view lines). */
  views: { id: string; title: string }[];
  /** Why the file could not be read. */
  error?: string;
}

/** The figure of every diagram file. */
export function figureFiles(files: DeckFiles): FigureFile[] {
  return diagramPaths(files).map((path) => {
    try {
      const S = parse(src(files, path), path);
      return {
        id: S.id || stem(path), title: S.title, path, views: S.views.map((v) => ({ id: v.id, title: v.title })),
        opens: [...S.nodes.values()].filter((n) => n.vw).map((n) => ({ box: n.id, name: n.name || n.id, view: String(n.vw) })),
      };
    } catch (e) {
      const id = /^\s*fig\s+(\S+)/m.exec(src(files, path))?.[1] ?? stem(path);
      return { id, title: '', path, opens: [], views: [], error: (e as Error).message };
    }
  });
}

export interface TreeNode {
  id: string;
  title: string;
  /** Missing when no file has this figure. */
  path?: string;
  /** The box of the parent that opens it. */
  box?: string;
  /** repeat: drawn in full elsewhere in the tree. missing: a link to nothing. */
  state?: 'repeat' | 'missing' | 'error';
  children: TreeNode[];
}

/** The figures as a tree, the way the site lists them: tops first, then what their boxes open. */
export function figureTree(files: DeckFiles): TreeNode[] {
  const all = figureFiles(files), byId = new Map<string, FigureFile>(), home = new Map<string, FigureFile>();
  for (const f of all) { if (!byId.has(f.id)) byId.set(f.id, f); for (const v of f.views) if (!home.has(v.id)) home.set(v.id, f); }
  const opened = new Set(all.flatMap((f) => f.opens.filter((o) => o.view !== f.id).map((o) => o.view)));
  const seen = new Set<string>();
  const node = (f: FigureFile, box?: string): TreeNode => {
    const base = { id: f.id, title: f.title, path: f.path, ...(box ? { box } : {}) };
    if (seen.has(f.path)) return { ...base, state: 'repeat', children: [] };
    seen.add(f.path);
    if (f.error) return { ...base, state: 'error', children: [] };
    return {
      ...base,
      children: f.opens.map((o) => {
        const to = byId.get(o.view), v = home.get(o.view);
        if (to) return node(to, o.box);
        if (v) return { id: o.view, title: v.views.find((x) => x.id === o.view)!.title, path: v.path, box: o.box, children: [] };
        return { id: o.view, title: '', box: o.box, state: 'missing', children: [] };
      }),
    };
  };
  const tops = all.filter((f) => !opened.has(f.id)).map((f) => node(f));
  // figures that only open each other in a circle have no top of their own
  for (const f of all) if (!seen.has(f.path)) tops.push(node(f));
  return tops;
}

export interface Renamed {
  files: DeckFiles;
  /** Files whose text changed, by their new path. */
  changed: string[];
  /** [old path, new path] when the file carried the figure's name. */
  moved?: [string, string];
}

/** Gives figure (or view) `from` the id `to` everywhere: its fig or view line, every view= that opens it, and its file name when
 *  that was the id. Only those words change. Throws when it cannot be done. */
export function renameFigure(files: DeckFiles, from: string, to: string): Renamed {
  if (!FIGURE_ID.test(to)) throw new Error(`${to} is not an id: letters, digits, _ and - only`);
  const all = figureFiles(files), own = all.filter((f) => f.id === from || f.views.some((v) => v.id === from));
  if (!own.length) throw new Error(`no figure ${from} (have: ${all.map((f) => f.id).join(', ') || 'none'})`);
  if (own.length > 1) throw new Error(`${from} is the id of ${own.length} figures: ${own.map((f) => f.path).join(', ')}`);
  if (from === to) return { files, changed: [] };
  const taken = all.find((f) => f.id === to || f.views.some((v) => v.id === to));
  if (taken) throw new Error(`${to} is taken (${taken.path})`);
  const { path, id } = own[0];
  const next: DeckFiles = {}, changed: string[] = [];
  const to_ = id === from && stem(path) === from ? `${path.slice(0, path.lastIndexOf('/') + 1)}${to}.dg` : path;
  if (to_ !== path && files[to_] !== undefined) throw new Error(`${to_} is already there`);
  const mine = new Set(diagramPaths(files));
  for (const [p, v] of Object.entries(files)) {
    const at = p === path ? to_ : p;
    if (!mine.has(p)) { next[at] = v; continue; }
    const old = src(files, p), text = renameInLines(old, from, to);
    next[at] = text === old ? v : text;
    if (text !== old) changed.push(at);
  }
  return { files: next, changed, ...(to_ !== path ? { moved: [path, to_] as [string, string] } : {}) };
}
