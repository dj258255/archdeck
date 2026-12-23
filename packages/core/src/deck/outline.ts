// The figures of a deck as one document read from top to bottom: an overview, then the detail of each box that opens
// one (view=), depth first. The PDF export lays them out this way, since a PDF cannot fold a detail in place.
import type { Figure } from '../dg/layout.js';

export interface OutlineItem {
  id: string;
  title: string;
  /** The figure whose box opens this one, and that box's name. */
  from?: string;
  box?: string;
  /** Titles from the overview down to the parent. */
  path: string[];
}

export function outline(figures: Record<string, Figure>, first?: string): OutlineItem[] {
  const opened = new Set<string>();
  for (const [id, f] of Object.entries(figures)) for (const n of f.nodes) if (n.vw && n.vw !== id) opened.add(String(n.vw));
  const ids = Object.keys(figures), out: OutlineItem[] = [], seen = new Set<string>();
  const visit = (id: string, path: string[], from?: string, box?: string) => {
    if (seen.has(id) || !(id in figures)) return;
    seen.add(id);
    const title = figures[id].title || id;
    out.push({ id, title, path, ...(from ? { from, box } : {}) });
    for (const n of figures[id].nodes) if (n.vw) visit(String(n.vw), [...path, title], id, String(n.name));
  };
  if (first) visit(first, []);
  // with a first figure the document is that figure and what it opens; without one it is the whole deck
  else for (const id of [...ids.filter((x) => !opened.has(x)), ...ids]) visit(id, []);
  return out;
}

/** Where the boxes that open a detail sit in a figure's SVG (figureSVG text), from its top left corner. */
export function boxLinks(svg: string): { view: string; x: number; y: number; w: number; h: number }[] {
  const un = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const [ox, oy] = (/<svg [^>]*?viewBox="([-\d.]+) ([-\d.]+) /.exec(svg)?.slice(1) ?? [0, 0]).map(Number); // a legend left or on top
  return [...svg.matchAll(/ data-view="([^"]+)"[^>]*>(?:(?!<g class="inode)[\s\S])*?<rect class="fhit" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)]
    .map((m) => ({ view: un(m[1]), x: Number(m[2]) - ox, y: Number(m[3]) - oy, w: Number(m[4]), h: Number(m[5]) }));
}
