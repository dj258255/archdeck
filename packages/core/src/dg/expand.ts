// Expand a box in place: the box becomes a zone holding its detailed figure (the figure its view= names),
// and the whole figure is laid out again. Used by the viewer to open a detail without leaving the picture.
import type { DgEdge, DgNode, DgSpec, DgZone } from './parse.js';

/** Prefix that marks the zone made from an expanded box (zone id = EXP + box id). */
export const EXP = 'x-';

/**
 * `parent` with box `id` replaced by the boxes of `child`, inside a zone named after the box.
 * - Child ids become `<id>.<child id>` so they never clash and can be expanded again.
 * - When the parent has columns and the box names one, the child's columns take that column's place
 *   (a child without columns gets them from its lines, longest path) and its rows join the parent's rows
 *   (a child box without a row takes the expanded box's row). Otherwise every box is laid out by its lines.
 *   Lanes stay; the child boxes take the expanded box's lane. Pins are dropped.
 * - A child box with the id and name of a box outside is that box (a detail often repeats its neighbours): it is not drawn
 *   twice, and the child's lines to it take the place of the parent's line between the two.
 * - Other lines of the box go where they say (`in=` / `out=`, a box of the child), else to the only child box nothing points
 *   at / the only one that points at nothing, else to the border of the zone: a guess would draw a wrong connection.
 *   Lines ending on another line (~) that touch the box are dropped.
 */
export function expandNode(parent: DgSpec, id: string, child: DgSpec): DgSpec {
  const box = parent.nodes.get(id);
  if (!box) throw new Error(`no box ${id}`);
  const pre = (k: string) => `${id}.${k}`;
  // the boxes around it: beside it in the same opened box first, then further out
  const near = id.split('.').map((_, i, a) => a.slice(0, a.length - 1 - i).join('.')).map((p) => (p ? `${p}.` : ''));
  const same = new Map<string, string>();
  for (const [k, n] of child.nodes) {
    const hit = near.map((p) => p + k).find((q) => q !== id && parent.nodes.get(q)?.name === n.name && !n.cols);
    if (hit) same.set(k, hit);
  }
  if (same.size === child.nodes.size) same.clear();
  const kids = [...child.nodes.keys()].filter((k) => !same.has(k));
  const inner = child.edges.filter((e) => kids.includes(e.f) && kids.includes(e.t));
  // keep the parent's grid when the box sits in a named column
  const grid = !!parent.cols.length && box._col !== undefined && !box._pin;
  let cols: string[] = [], rows: string[] = [];
  const kidCol = new Map<string, string>(), kidRow = new Map<string, string>();
  if (grid) {
    const own = child.cols.length && kids.every((k) => child.nodes.get(k)!._col !== undefined || child.nodes.get(k)!._pin);
    if (own) for (const k of kids) kidCol.set(k, pre(String(child.nodes.get(k)!._col ?? child.cols[0])));
    else {
      // longest path from boxes without incoming lines (a cycle stops after kids.length rounds)
      const depth = new Map<string, number>(kids.map((k) => [k, 0]));
      for (let round = 1; round < kids.length; round++)
        for (const e of inner) if (depth.has(e.f) && depth.has(e.t)) depth.set(e.t, Math.max(depth.get(e.t)!, Math.min(depth.get(e.f)! + 1, kids.length - 1)));
      for (const [k, d] of depth) kidCol.set(k, pre(`c${d + 1}`));
    }
    const newCols = (own ? child.cols.map(pre) : kids.map((_, i) => pre(`c${i + 1}`))).filter((c) => [...kidCol.values()].includes(c));
    cols = parent.cols.flatMap((c) => (c === box._col ? newCols : [c]));
    // other boxes still use the column: keep it, before the child's
    if ([...parent.nodes.values()].some((n) => n !== box && n._col === box._col)) cols.splice(cols.indexOf(newCols[0]), 0, box._col!);
    rows = [...parent.rows];
    for (const k of kids) {
      const n = child.nodes.get(k)!;
      const r = n._row !== undefined ? String(n._row) : box._row;
      if (r === undefined) continue;
      const name = n._row === undefined || parent.rows.includes(r) ? r : pre(r);
      if (!rows.includes(name)) rows.push(name);
      kidRow.set(k, name);
    }
  }
  const loose = <T extends DgNode>(n: T): T => { const o = { ...n }; if (!grid) { delete o._col; delete o._row; } delete o._pin; delete o._order; return o; };
  const nodes = new Map<string, DgNode>();
  for (const [k, n] of parent.nodes) {
    if (k !== id) { nodes.set(k, loose(n)); continue; }
    for (const ck of kids) {
      const cn = child.nodes.get(ck)!, o = loose(cn);
      o.id = pre(ck);
      if (o.cols) o.tn = cn.tn ?? ck;
      delete o._col; delete o._row;
      if (grid) { o._col = kidCol.get(ck); if (kidRow.has(ck)) o._row = kidRow.get(ck); }
      if (box._lane) o._lane = box._lane; else delete o._lane;
      nodes.set(o.id, o);
    }
  }
  const only = (l: string[]) => (l.length === 1 ? pre(l[0]) : `@${EXP}${id}`);
  const into = only(kids.filter((k) => !child.nodes.get(k)!.cols && !inner.some((e) => e.t === k && e.f !== k)));
  const outOf = only(kids.filter((k) => !child.nodes.get(k)!.cols && !inner.some((e) => e.f === k && e.t !== k)));
  // in= and out= may reach into a detail of the detail: orders.items
  const aim = (path: unknown) => { const [head, ...rest] = String(path ?? '').split('.'); return kids.includes(head) ? { to: pre(head), rest: rest.join('.') } : null; };
  const twin = new Map([...same].map(([k, q]) => [q, k]));
  const edges: DgEdge[] = [];
  for (const e of parent.edges) {
    if (e.t.includes('~') && e.t.split('~').includes(id)) continue;
    if (e.f === id && e.t === id) continue;
    const o = { ...e };
    if (e.f === id) {
      if (twin.has(e.t) && child.edges.some((c) => c.t === twin.get(e.t) && kids.includes(c.f))) continue;
      const a = aim(e.out); o.f = a?.to ?? outOf; delete o.out; if (a?.rest) o.out = a.rest;
    }
    if (e.t === id) {
      if (twin.has(e.f) && child.edges.some((c) => c.f === twin.get(e.f) && kids.includes(c.t))) continue;
      const a = aim(e.in); o.t = a?.to ?? into; delete o.in; if (a?.rest) o.in = a.rest;
    }
    edges.push(o);
  }
  // a zone of the child around all its boxes is the opened box itself
  const whole = new Set(child.zones.filter((z) => !z.lane && kids.every((k) => z.members.includes(k))).map((z) => z.id));
  const end = (x: string) => (x.startsWith('@') ? `@${EXP}${whole.has(x.slice(1)) ? id : pre(x.slice(1))}` : x.split('~').map((k) => same.get(k) ?? pre(k)).join('~'));
  for (const e of child.edges) if (!same.has(e.f) || !same.has(e.t)) edges.push({ ...e, f: end(e.f), t: end(e.t) });
  const zones: DgZone[] = parent.zones.map((z) => ({ ...z, members: z.members.flatMap((m) => (m === id ? kids.map(pre) : [m])) }));
  zones.push({ id: EXP + id, label: box.name, kind: 'ours', lane: false, members: kids.map(pre), inset: null, _exp: id });
  for (const z of child.zones) {
    const members = z.members.filter((k) => kids.includes(k)).map(pre);
    if (!z.lane && !whole.has(z.id) && members.length) zones.push({ ...z, id: EXP + pre(z.id), members, _poly: undefined, _cov: undefined, _lr: undefined });
  }
  return {
    ...parent, cols, rows, nodes, edges, zones, regions: [], views: [],
    legend: {
      lines: [...parent.legend.lines, ...child.legend.lines.filter(([k]) => !parent.legend.lines.some(([p]) => p === k))],
      st: [...parent.legend.st, ...child.legend.st.filter(([k]) => !parent.legend.st.some(([p]) => p === k))],
    },
  };
}

/**
 * `spec` with the boxes in `open` expanded, in order (an id like `lk.w` is a box inside an opened one). `find` gives the
 * figure a box names. Boxes without one stay closed; the ids that really opened come back.
 */
export function expandAll(spec: DgSpec, open: readonly string[], find: (view: string) => DgSpec | null | undefined): { spec: DgSpec; opened: string[] } {
  const opened: string[] = [];
  for (const box of open) {
    const n = spec.nodes.get(box), child = n?.vw ? find(String(n.vw)) : null;
    if (!child) continue;
    spec = expandNode(spec, box, child);
    opened.push(box);
  }
  return { spec, opened };
}

/** The boxes to open so that every detail shows, level by level (at most 4: details may lead back to where they came from). */
export function everyBox(spec: DgSpec, find: (view: string) => DgSpec | null | undefined): string[] {
  let list: string[] = [];
  for (let depth = 0; depth < 4; depth++) {
    const c = expandAll(spec, list, find);
    const more = [...c.spec.nodes].filter(([k, n]) => n.vw && find(String(n.vw)) && !c.opened.includes(k)).map(([k]) => k);
    if (!more.length) break;
    list = [...c.opened, ...more];
  }
  return list;
}
