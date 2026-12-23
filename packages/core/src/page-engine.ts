// The part of the core a figure page carries so that a box opens in place: expand, lay out, draw. scripts/gen-assets.mjs
// bundles it into page-engine.generated.ts; assets/page.js calls it. Only pages with a box that opens something have it.
import { expandAll, everyBox } from './dg/expand.js';
import { layout } from './dg/layout.js';
import type { DgNode, DgSpec } from './dg/parse.js';
import { makeFigSVG } from './figsvg.generated.js';

export interface PageData {
  /** figure id -> the parsed figure, nodes as [id, node] pairs, and the look it was drawn with. */
  figs: Record<string, Omit<DgSpec, 'nodes'> & { nodes: [string, DgNode][]; look?: string }>;
  icons: Record<string, unknown>;
  ratios: Record<string, number>;
  uris: Record<string, string>;
  dark: string[];
  words: Record<string, string>;
}

export function start(d: PageData) {
  const paint = makeFigSVG(d.ratios, d.uris, d.words, d.dark);
  const find = (id: string): DgSpec | null => (Object.hasOwn(d.figs, id) ? { ...d.figs[id], nodes: new Map(d.figs[id].nodes) } : null);
  return {
    has: (id: string) => Object.hasOwn(d.figs, id),
    /** The figure with these boxes open, as markup, and the ones that really opened. */
    draw(id: string, open: string[]) {
      const c = expandAll(find(id)!, open, find), { figure } = layout(c.spec, d.ratios);
      figure.icons = d.icons as typeof figure.icons;
      figure.style = d.figs[id].look;
      return { html: paint(figure), opened: c.opened };
    },
    all: (id: string) => everyBox(find(id)!, find),
  };
}
