// Auto layout for the diagram grammar. Faithful port of the Python reference (diagram.py):
//  1. columns = flow steps, rows = bands. Boxes go into (col,row) cells; several in one cell stack (order= or barycenter)
//  2. squeeze empty space: only neighbours that can touch get spaced (gap, zone padding, edge label room)
//  3. zones wrap their members in a rectangle, or an L shape (one notch) when a foreign box intrudes
//  4. edges: orthogonal A* on a sparse grid, cost = length + bends + crossings + overlaps; rerouted to minimise crossings
//  5. zone labels -> delivery badges -> edge labels placed where they overlap least
//  6. on top of the reference ("tidy"): borders of nested zones stay apart, lines keep off borders they would run along,
//     and a label that would sit on a border gets its own room. layout(spec, logos, { reference: true }) leaves this out.
// No dependencies. Runs in browsers and Node.
import { type DgColumn, DgEdge, DgError, DgNode, DgSpec, DgZone, type LegendAt, Space } from './parse.js';
import { ICON_NAMES } from '../assets.generated.js';
import { packCredit, packOf, resolvePackIcon, type PackIcon } from './icons.js';
import { argmax, argmin, fmtG, max, min, pyRound, sum, textW, txw } from './num.js';

export type Pt = [number, number];
type Rect = [number, number, number, number];

const PAD = 40;
const BEND = 70, CROSS = 700, OVER = 9, ROOM = 4, HUG = 4;
const ZLW = 1500;
export const DGT: Record<string, string> = { al: '1+', eo: '=1', am: '≤1', al1: '1+→1', q: '?' };

export type LogoRatios = Record<string, number>;

interface Geo { w: number; h: number; rects: Rect[]; below: number; ring: boolean; x0: number; x1: number; y0: number; y1: number; /** row boxes: icon size */ iw?: number; ih?: number; /** tables: y of each column row from the centre */ rowY?: number[]; tw?: [number, number, number] }

function ico(n: DgNode, LOGO: LogoRatios): [number, number] {
  const lg = n.lg;
  if (!lg || !(lg in LOGO)) return [40, 40];
  const r = LOGO[lg];
  if (r > 1.6) {
    const w = Math.min(96, pyRound(24 * r));
    return [w, pyRound(w / r)];
  }
  return [38, 38];
}

/** Row boxes (fig … box=row): icon size, and the row's width and height around its centre. */
/** Room for a step number before a line label (edge no=). */
const NO_W = 22;
const ROW = { icon: 32, gap: 10, name: 16, sub: 13.5 };
function rowGeo(n: DgNode, LOGO: LogoRatios): Geo {
  const [w0, h0] = ico(n, LOGO);
  const k = ROW.icon / 40, iw = Math.round(w0 * k), ih = Math.round(h0 * k);
  const tw = Math.max(textW(n.name, ROW.name), textW(n.sub, ROW.sub), textW(n.own, 12.5)) + 2;
  const W = iw + ROW.gap + tw, H = Math.max(ih, 22 + (n.sub ? 19 : 0) + (n.own ? 17 : 0));
  const st = n.st ?? '', ring = st.includes('skel') || st.includes('plan');
  const p = ring ? 7 : 3;
  const R: Rect[] = [[-W / 2 - p, -H / 2 - p, W / 2 + p, H / 2 + p]];
  if (n.tag || st.includes('skel')) {
    const gw = Math.max(38, txw(n.tag || '최소 구현', 12.5) + 14);
    R.push([W / 2 - gw, -H / 2 - 24, W / 2, -H / 2 - 2]);
  }
  if (n.no) R.push([-W / 2 - 14, -H / 2 - 16, -W / 2 + 12, -H / 2 + 10]);
  return { w: W, h: H, rects: R, below: H / 2 + p + 3, ring, iw, ih, x0: min(R.map((r) => r[0])), x1: max(R.map((r) => r[2])), y0: min(R.map((r) => r[1])), y1: max(R.map((r) => r[3])) };
}

/** Tables: header and row height, side padding, gap between the row's parts, and the clear strip around for the relation marks. */
const TABLE = { head: 34, row: 25, pad: 12, gap: 14, foot: 5, clear: 22 };
export const keyMark = (c: DgColumn) => [c.pk && 'PK', c.fk !== undefined && 'FK', c.uk && !c.pk && 'UK'].filter(Boolean).join(' ');
export const typeText = (c: DgColumn) => [c.type, c.null && 'null'].filter(Boolean).join(' ');
function tableGeo(n: DgNode): Geo {
  const T = TABLE, cs = n.cols as DgColumn[];
  const col = (f: (c: DgColumn) => string | undefined, px: number) => max([0, ...cs.map((c) => textW(f(c), px))]);
  const kw = col(keyMark, 11.5), nw = col((c) => c.name, 15), yw = col(typeText, 14), cw = col((c) => c.note, 14);
  const x = [kw ? kw + 10 : 0, nw + T.gap, yw && cw ? yw + T.gap : yw];
  const id = String(n.tn ?? n.id); // tn: the table's own name once its figure is opened inside another
  const head = textW(id, 16) + (n.name !== id ? T.gap + textW(n.name, 14) : 0) + (n.vw ? 24 : 0);
  const W = Math.ceil(Math.max(120, head + 2 * T.pad, x[0] + x[1] + x[2] + cw + 2 * T.pad)), H = T.head + cs.length * T.row + (cs.length ? T.foot : 0);
  const R: Rect[] = [[-W / 2 - T.clear, -H / 2 - T.clear, W / 2 + T.clear, H / 2 + T.clear]];
  if (n.tag || n.st?.includes('skel')) R.push([W / 2 - Math.max(38, txw(n.tag || '최소 구현', 12.5) + 14), -H / 2 - 24, W / 2, -H / 2 - 2]);
  return {
    w: W, h: H, rects: R, below: H / 2, ring: false, tw: [x[0], x[0] + x[1], x[0] + x[1] + x[2]],
    rowY: cs.map((_, i) => -H / 2 + T.head + (i + 0.5) * T.row),
    x0: -W / 2 - T.clear, x1: W / 2 + T.clear, y0: min(R.map((r) => r[1])), y1: H / 2 + T.clear,
  };
}

function nodeGeo(n: DgNode, LOGO: LogoRatios, box?: string): Geo {
  if (n.cols) return tableGeo(n);
  if (box === 'row') return rowGeo(n, LOGO);
  const [w, h] = ico(n, LOGO);
  const st = n.st ?? '';
  const sk = st.includes('skel');
  // card: the icon sits in a framed tile, as wide as a ring
  const ring = sk || st.includes('plan') || box === 'card';
  const below = h / 2 + 28 + (n.sub ? 20 : 0) + (n.ex ? 19 : 0) + (n.own ? 19 : 0) + 9;
  const tw = Math.max(txw(n.name, 17.5) * 1.12, txw(n.sub, 15) * 1.08, txw(n.ex, 14) * 1.08, txw(n.own, 14) * 1.12);
  const p = ring ? 9 : 4;
  const R: Rect[] = [[-w / 2 - p, -h / 2 - p, w / 2 + p, h / 2 + p], [-tw / 2 - 4, h / 2 + 8, tw / 2 + 4, below + 2]];
  if (sk || n.tag) {
    const g = n.tag || '최소 구현';
    const gw = Math.max(38, txw(g, 12.5) + 14);
    R.push(n.tl ? [-w / 2 - gw + 10, -h / 2 - 22, -w / 2 + 10, -h / 2] : [w / 2 - 10, -h / 2 - 22, w / 2 - 10 + gw, -h / 2]);
  }
  if (n.no) R.push([-w / 2 - 20, -h / 2 - 20, -w / 2 + 10, -h / 2 + 10]);
  return { w, h, rects: R, below, ring, x0: min(R.map((r) => r[0])), x1: max(R.map((r) => r[2])), y0: min(R.map((r) => r[1])), y1: max(R.map((r) => r[3])) };
}

function rng(spec: string, names: string[]): [number, number] {
  const i = spec.indexOf('..');
  const a = i >= 0 ? spec.slice(0, i) : spec;
  const b = (i >= 0 ? spec.slice(i + 2) : '') || a;
  const ia = names.indexOf(a), ib = names.indexOf(b);
  if (ia < 0 || ib < 0) throw new DgError(`unknown range ${spec}`);
  return ia <= ib ? [ia, ib] : [ib, ia];
}

const isProperSubset = (a: Set<string>, b: Set<string>) => a.size < b.size && [...a].every((x) => b.has(x));

/** Beyond the reference: extra room before a column, by column number. null = lay out exactly like the reference. */
type Tidy = { gap: Map<number, number> } | null;

function zonePads(Z: DgZone[], sp: Space, tidy: Tidy): Map<string, number> {
  const pad = new Map<string, number>();
  const zf = sp.zone, st = zf / 3;
  for (const z of Z) {
    if (z.inset !== null) { pad.set(z.id, z.inset); continue; }
    if (z.lane) { pad.set(z.id, sp.lane); continue; }
    const ms = new Set(z.members);
    const lv = 1 + Z.filter((y) => y !== z && !y.lane && ms.size > 0 && isProperSubset(ms, new Set(y.members))).length;
    pad.set(z.id, Math.max(pyRound(zf / 4, 1), zf - st * (lv - 1)));
  }
  // a border inside another one: far enough apart to read as two
  if (tidy) for (const z of [...Z].sort((a, b) => a.members.length - b.members.length || Number(!!b._exp) - Number(!!a._exp))) {
    if (z.inset !== null) continue;
    const ms = new Set(z.members);
    for (const y of Z) {
      const ys = new Set(y.members);
      if (y !== z && ys.size && (isProperSubset(ys, ms) || (y._exp && !z._exp && ys.size === ms.size && [...ys].every((k) => ms.has(k))))) pad.set(z.id, Math.max(pad.get(z.id) as number, (pad.get(y.id) as number) + 10));
    }
  }
  return pad;
}

interface Placed {
  G: Map<string, Geo>; C: Map<string, number>; R: Map<string, number>; X: number[]; Y: number[];
  bx: Rect; colx: Map<number, [number, number]>; rowy: Map<number, [number, number]>;
  pad: Map<string, number>; top: Map<string, number>; w: number; h: number;
}

const NX = (n: DgNode) => n.x as number;
const NY = (n: DgNode) => n.y as number;

/** Columns of a figure without col=: the longest path from a box nothing points at. A line that closes a loop
 * (a reply, a retry) does not count, so one of them cannot push every box into a single column; when every box is
 * in a loop, the box written first starts. */
function flowColumns(N: Map<string, DgNode>, E: DgEdge[]): Map<string, number> {
  const ids = [...N].filter(([, n]) => !n._pin).map(([k]) => k);
  const out = new Map<string, string[]>(ids.map((k) => [k, []]));
  const into = new Set<string>();
  for (const e of E) if (out.has(e.f) && out.has(e.t)) { (out.get(e.f) as string[]).push(e.t); into.add(e.t); }
  const open = new Set<string>(), order: string[] = [], done = new Set<string>(), forward: [string, string][] = [];
  const visit = (k: string) => {
    open.add(k);
    for (const t of out.get(k) as string[]) {
      if (open.has(t)) continue;
      forward.push([k, t]);
      if (!done.has(t)) visit(t);
    }
    open.delete(k); done.add(k); order.unshift(k);
  };
  for (const k of [...ids.filter((x) => !into.has(x)), ...ids]) if (!done.has(k)) visit(k);
  const C = new Map<string, number>(ids.map((k) => [k, 0]));
  for (const k of order) for (const [f, t] of forward) if (f === k) C.set(t, Math.max(C.get(t) as number, (C.get(k) as number) + 1));
  return C;
}

/** Lines to the border of an opened box, as lines between boxes: they enter where nothing inside points at, and leave where nothing goes on. */
function borderLines(S: DgSpec): DgEdge[] {
  const at = (x: string, side: 'f' | 't') => {
    const m = x.startsWith('@') ? S.zones.find((z) => z._exp && z.id === x.slice(1))?.members : [x];
    if (!m || !x.startsWith('@')) return m ?? [];
    const l = m.filter((k) => !S.edges.some((e) => e[side] === k && e.f !== e.t && m.includes(e.f) && m.includes(e.t)));
    return l.length ? l : m;
  };
  return S.edges.filter((e) => (e.f + e.t).includes('@') && !e.t.includes('~')).flatMap((e) => at(e.f, 'f').flatMap((f) => at(e.t, 't').map((t) => ({ f, t, _line: 0 }))));
}

/** Rows of a figure that names neither columns nor rows: a zone whose columns also hold other boxes gets a row of its
 * own, so its border can be a rectangle. null when nothing collides, or zones overlap or lanes are used (one row). */
function zoneBands(S: DgSpec, C: Map<string, number>): Map<string, number> | null {
  const free = [...S.nodes.values()];
  if (!S.zones.length || S.zones.some((z) => z.lane) || free.some((n) => n._row !== undefined || n._pin)) return null;
  // a zone inside another goes with it
  const outer = S.zones.filter((z, i) => z.members.length && !S.zones.some((y, j) => j !== i && z.members.every((m) => y.members.includes(m)) && (y.members.length > z.members.length || j < i)));
  const all = outer.flatMap((z) => z.members);
  if (new Set(all).size !== all.length) return null;
  const item = (members: string[], zone: boolean) => { const c = members.map((m) => C.get(m) as number); return { members, zone, lo: Math.min(...c), hi: Math.max(...c) }; };
  const items = [
    ...[...outer].sort((a, b) => Number(b.kind === 'ours') - Number(a.kind === 'ours')).map((z) => item(z.members, true)),
    ...free.filter((n) => !all.includes(n.id)).map((n) => item([n.id], false)),
  ];
  const bands: (typeof items)[] = [];
  const at = new Map<string, number>();
  for (const it of items) {
    let b = bands.findIndex((B) => !B.some((o) => (o.zone || it.zone) && o.lo <= it.hi && it.lo <= o.hi));
    if (b < 0) b = bands.push([]) - 1;
    bands[b].push(it);
    for (const m of it.members) at.set(m, b);
  }
  return bands.length > 1 ? at : null;
}

/** Column and row index of every unpinned box (col=, row=, else from the boxes that point at it). Adds missing
 * columns (colN) and the default row (main) to S, like the layout does. Shared with the canvas (edit.ts). */
/** Tables without any relation would all stack in the first column: put each into the column with the fewest rows. */
function spreadTables(N: Map<string, DgNode>, E: DgEdge[], C: Map<string, number>): void {
  const size = (n: DgNode) => (n.cols?.length ?? 0) + 4;
  const linked = new Set(E.flatMap((e) => [e.f, e.t]));
  const loose = [...N.values()].filter((n) => n.cols && !n._pin && !n._lane && !linked.has(n.id)).sort((a, b) => size(b) - size(a));
  if (!loose.length) return;
  const rest = [...N.values()].filter((n) => !loose.includes(n) && C.has(n.id));
  const h = Array.from({ length: Math.max(Math.ceil(Math.sqrt(loose.length + rest.length)), ...rest.map((n) => (C.get(n.id) as number) + 1)) }, () => 0);
  for (const n of rest) h[C.get(n.id) as number] += size(n);
  for (const n of loose) { const c = h.indexOf(min(h)); C.set(n.id, c); h[c] += size(n); }
}

/** Orders the stacks of a table figure: swaps neighbours in a column while that shortens the relations and
 *  uncrosses them (tables are tall, so a relation that crosses the picture costs more than between icons). */
function untangle(cells: Map<string, string[]>, C: Map<string, number>, pos: Map<string, number>, E: DgEdge[], fixed: (k: string) => boolean, setpos: () => void): void {
  const at = (k: string) => pos.get(k) as number, col = (k: string) => C.get(k) as number;
  const L = E.filter((e) => pos.has(e.f) && pos.has(e.t)).map((e) => (col(e.f) <= col(e.t) ? [e.f, e.t] : [e.t, e.f]));
  const y = ([a, b]: string[], x: number) => at(a) + ((at(b) - at(a)) * (x - col(a))) / (col(b) - col(a) || 1);
  const cost = () => {
    let v = 0;
    for (let i = 0; i < L.length; i++) {
      v += Math.abs(at(L[i][0]) - at(L[i][1]));
      for (let j = i + 1; j < L.length; j++) {
        const lo = Math.max(col(L[i][0]), col(L[j][0])), hi = Math.min(col(L[i][1]), col(L[j][1]));
        if (lo < hi && (y(L[i], lo) - y(L[j], lo)) * (y(L[i], hi) - y(L[j], hi)) < 0) v += 3;
      }
    }
    return v;
  };
  let best = cost();
  for (let round = 0, better = true; better && round < 12; round++) {
    better = false;
    for (const v of cells.values()) for (let d = 1; d < v.length; d++) for (let i = 0; i + d < v.length; i++) {
      if (fixed(v[i]) || fixed(v[i + d])) continue;
      const swap = () => { [v[i], v[i + d]] = [v[i + d], v[i]]; setpos(); };
      swap();
      const c = cost();
      if (c < best - 1e-9) { best = c; better = true; } else swap();
    }
  }
}

export function assignCells(S: DgSpec, E: DgEdge[] = S.edges.filter((e) => !e.t.includes('~') && !(e.f + e.t).includes('@') && e.f !== e.t)): { C: Map<string, number>; R: Map<string, number> } {
  const N = S.nodes, cols = S.cols, rows = S.rows;
  const node = (k: string) => N.get(k) as DgNode;
  const C = new Map<string, number>();
  for (const [k, n] of N) {
    if (n._col !== undefined) {
      if (!cols.includes(n._col)) throw new DgError(`${k}: unknown column ${n._col}`, undefined, n._line);
      C.set(k, cols.indexOf(n._col));
    }
  }
  // no col= anywhere (a first sketch, a pen drawing): boxes nothing points at start the first column and the
  // lines carry the rest to the right, like Mermaid's left-to-right. Figures that use col= keep the Python layout.
  const auto = !C.size;
  if (auto) for (const [k, c] of flowColumns(N, [...E, ...borderLines(S)])) C.set(k, c);
  if (auto) spreadTables(N, E, C);
  for (let it = 0; it < N.size; it++) {
    let ch = false;
    for (const e of E) {
      if (C.has(e.t) || !C.has(e.f) || node(e.t)._pin) continue;
      const ins = E.filter((x) => x.t === e.t);
      if (ins.every((x) => C.has(x.f))) {
        C.set(e.t, max(ins.map((x) => C.get(x.f) as number)) + 1);
        ch = true;
      }
    }
    if (!ch) break;
  }
  if (!rows.length) rows.push('main');
  const R = new Map<string, number>();
  const bands = auto ? zoneBands(S, C) : null;
  for (const [k, n] of N) {
    if (n._pin) continue;
    if (bands) {
      while ((C.get(k) as number) >= cols.length) cols.push(`col${cols.length + 1}`);
      const b = bands.get(k) as number;
      while (b >= rows.length) rows.push(`row${rows.length + 1}`);
      R.set(k, b);
      continue;
    }
    if (!C.has(k)) C.set(k, 0);
    while ((C.get(k) as number) >= cols.length) cols.push(`col${cols.length + 1}`);
    let r = n._row;
    if (!r) {
      const src = E.find((x) => x.t === k && node(x.f)._row);
      r = src ? node(src.f)._row : rows[0];
    }
    if (!rows.includes(r as string)) throw new DgError(`${k}: unknown row ${r}`, undefined, n._line);
    R.set(k, rows.indexOf(r as string));
  }
  return { C, R };
}

function place(S: DgSpec, LOGO: LogoRatios, top: Map<string, number> | null, tidy: Tidy): Placed {
  const N = S.nodes, cols = S.cols, rows = S.rows, SP = S.space;
  const GX = SP.gx, GY = SP.gy, LB = SP.label;
  const OUT = SP.lane + 6;
  const G = new Map<string, Geo>();
  for (const [k, n] of N) G.set(k, nodeGeo(n, LOGO, S.box));
  const node = (k: string) => N.get(k) as DgNode;
  const geo = (k: string) => G.get(k) as Geo;
  const E = S.edges.filter((e) => !e.t.includes('~') && !(e.f + e.t).includes('@') && e.f !== e.t);
  const { C, R } = assignCells(S, E);
  const cells = new Map<string, string[]>();
  for (const k of R.keys()) {
    const key = `${C.get(k)},${R.get(k)}`;
    if (!cells.has(key)) cells.set(key, []);
    (cells.get(key) as string[]).push(k);
  }
  const cellRow = (key: string) => Number(key.split(',')[1]);
  const nslot = rows.map((_, ri) => {
    const ls = [...cells.entries()].filter(([key]) => cellRow(key) === ri).map(([, v]) => v.length);
    return ls.length ? max(ls) : 1;
  });
  const base = rows.map((_, ri) => sum(nslot.slice(0, ri)));
  const nb = new Map<string, string[]>();
  for (const k of N.keys()) nb.set(k, []);
  for (const e of E) { (nb.get(e.f) as string[]).push(e.t); (nb.get(e.t) as string[]).push(e.f); }
  const pos = new Map<string, number>();
  const setpos = () => {
    for (const [key, v] of cells) {
      const r = cellRow(key);
      v.forEach((k, s) => pos.set(k, base[r] + s + (nslot[r] - v.length) / 2));
    }
  };
  setpos();
  for (let it = 0; it < 4; it++) {
    for (const v of cells.values()) {
      if (v.length < 2) continue;
      const bc = (k: string) => {
        const o = node(k)._order;
        const ys = (nb.get(k) as string[]).filter((x) => pos.has(x)).map((x) => pos.get(x) as number);
        return o !== undefined ? o : 1e3 + (ys.length ? sum(ys) / ys.length : (pos.get(k) as number));
      };
      const keyed = v.map((k) => [bc(k), k] as const);
      keyed.sort((a, b) => a[0] - b[0]);
      v.splice(0, v.length, ...keyed.map((x) => x[1]));
    }
    setpos();
  }
  const tables = [...N.values()].some((n) => n.cols);
  if (tables) untangle(cells, C, pos, E, (k) => node(k)._order !== undefined, setpos);
  const Z = S.zones;
  const ZPAD = zonePads(Z, SP, tidy);
  const TOP = top ?? new Map<string, number>();
  const zin = new Map<string, Set<string>>();
  for (const k of N.keys()) zin.set(k, new Set(Z.filter((z) => z.members.includes(k)).map((z) => z.id)));
  const pairKey = (a: string, b: string) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);
  const between = new Map<string, DgEdge[]>();
  for (const e of E) {
    const key = pairKey(e.f, e.t);
    if (!between.has(key)) between.set(key, []);
    (between.get(key) as DgEdge[]).push(e);
  }
  const need = (a: string, b: string, horiz: boolean, lab = false): number => {
    if (horiz && lab) {
      let v = 0;
      for (const e of between.get(pairKey(a, b)) ?? []) {
        if (e.f !== a) continue;
        const lw = e.lb ? Math.max(txw(e.lb, 15) * 1.05 + (e.no ? NO_W : 0), txw(e.lb2, 13) * 1.05) : 0;
        const bw = e.g ? txw(DGT[e.g as string] ?? '?', 13) + 26 : 0;
        v = Math.max(v, (e.lb2 ? lw + bw : Math.max(lw, bw)) + (lw ? LB : LB * 0.7));
      }
      return v;
    }
    const za = zin.get(a) as Set<string>, zb = zin.get(b) as Set<string>;
    const A = [...za].filter((z) => !zb.has(z)), B = [...zb].filter((z) => !za.has(z));
    const pa = A.length ? max(A.map((z) => ZPAD.get(z) as number)) : 0;
    const pb = B.length ? max(B.map((z) => (ZPAD.get(z) as number) + (horiz ? 0 : TOP.get(z) ?? 0))) : 0;
    let v = horiz ? GX : GY;
    if (A.length || B.length) v = Math.max(v, pa + pb + (horiz ? 16 : 20 + (B.length ? 10 : 0)));
    if (!horiz) {
      for (const e of between.get(pairKey(a, b)) ?? []) {
        if (e.f !== a) continue;
        const lw = e.lb ? Math.max(txw(e.lb, 15) * 1.05 + (e.no ? NO_W : 0), txw(e.lb2, 13) * 1.05) : 0;
        const bw = e.g ? txw(DGT[e.g as string] ?? '?', 13) + 26 : 0;
        v = Math.max(v, Math.max(e.lb2 ? 34 : lw ? 17 : 0, bw ? 20 : 0) + LB);
      }
    }
    return v;
  };
  const iconHalf = (k: string, side: number) => {
    const g = geo(k), r = g.rects[0];
    const ex = g.rects.slice(2).filter((q) => q[1] < r[3]);
    return side > 0 ? max([r[2], ...ex.map((q) => q[2])]) : -min([r[0], ...ex.map((q) => q[0])]);
  };
  const slots = new Map<number, string[]>();
  for (const k of R.keys()) {
    const p = pos.get(k) as number;
    if (!slots.has(p)) slots.set(p, []);
    (slots.get(p) as string[]).push(k);
  }
  const xc = cols.map(() => 0);
  // An opened box makes its zone wide, and zones beside each other must not run into each other even when their boxes
  // sit in different rows. Only with an opened box: other figures keep the spacing they always had.
  const span = (ks: string[]) => { const p = ks.filter((k) => pos.has(k)).map((k) => pos.get(k) as number); return p.length ? [min(p), max(p)] : [0, -1]; };
  const reach = new Map(Z.map((z) => { const cs = z.members.filter((k) => C.has(k)).map((k) => C.get(k) as number); return [z.id, { c: cs.length ? [min(cs), max(cs)] : [0, -1], r: span(z.members) }]; }));
  const apart = !Z.some((z) => z._exp) ? null : (j: string, k: string, c: number): number => {
    const own = (a: string, b: string) => [...(zin.get(a) as Set<string>)].filter((z) => !(zin.get(b) as Set<string>).has(z));
    const A = own(j, k).filter((z) => (reach.get(z) as { c: number[] }).c[1] < c), B = own(k, j).filter((z) => (reach.get(z) as { c: number[] }).c[0] > (C.get(j) as number));
    let v = -Infinity;
    for (const a of [...A, null]) for (const b of [...B, null]) {
      if (a === null && b === null) continue;
      const ra = a === null ? span([j]) : (reach.get(a) as { r: number[] }).r, rb = b === null ? span([k]) : (reach.get(b) as { r: number[] }).r;
      if (ra[0] <= rb[1] && rb[0] <= ra[1]) v = Math.max(v, (a === null ? 0 : ZPAD.get(a) as number) + (b === null ? 0 : ZPAD.get(b) as number) + 16);
    }
    return v;
  };
  for (let c = 0; c < cols.length; c++) {
    const here = [...R.keys()].filter((k) => C.get(k) === c);
    let x = c ? xc[c - 1] + SP.col : 0;
    // tables are wide: their columns never reach into each other, so relations run in clear gutters
    const lanes = tables ? E.filter((e) => { const a = C.get(e.f) as number, b = C.get(e.t) as number; return Math.min(a, b) < c && Math.max(a, b) >= c; }).length : 0;
    if (here.some((k) => node(k).cols)) for (const j of R.keys()) if ((C.get(j) as number) < c) for (const k of here) x = Math.max(x, xc[C.get(j) as number] + geo(j).x1 - geo(k).x0 + GX + 12 * Math.min(6, Math.max(0, lanes - 2)));
    for (const k of here) {
      const left = (slots.get(pos.get(k) as number) as string[]).filter((j) => (C.get(j) as number) < c);
      if (left.length) {
        const j = argmax(left, (q) => C.get(q) as number);
        x = Math.max(x, xc[C.get(j) as number] + geo(j).x1 - geo(k).x0 + need(j, k, true),
          xc[C.get(j) as number] + iconHalf(j, 1) + iconHalf(k, -1) + need(j, k, true, true));
      }
    }
    if (apart) for (const k of here) for (const j of R.keys()) if ((C.get(j) as number) < c) x = Math.max(x, xc[C.get(j) as number] + geo(j).x1 - geo(k).x0 + apart(j, k, c));
    xc[c] = x + (tidy?.gap.get(c) ?? 0);
  }
  for (const k of R.keys()) node(k).x = xc[C.get(k) as number];
  const sl = [...new Set(pos.values())].sort((a, b) => a - b);
  const yc = new Map<number, number>();
  sl.forEach((s, i) => {
    let y = i ? (yc.get(sl[i - 1]) as number) + 30 : 0;
    for (const k of slots.get(s) as string[]) {
      for (const t of sl.slice(0, i)) {
        for (const j of slots.get(t) as string[]) {
          const nj = node(j), nk = node(k), gj = geo(j), gk = geo(k);
          if (NX(nj) + gj.x0 - 24 < NX(nk) + gk.x1 && NX(nk) + gk.x0 < NX(nj) + gj.x1 + 24) {
            y = Math.max(y, (yc.get(t) as number) + gj.y1 - gk.y0 + need(j, k, false));
          }
        }
      }
    }
    yc.set(s, y);
  });
  for (const k of R.keys()) node(k).y = yc.get(pos.get(k) as number);
  const Rk = [...R.keys()];
  const bx0 = min(Rk.map((k) => NX(node(k)) + geo(k).x0)), by0 = min(Rk.map((k) => NY(node(k)) + geo(k).y0));
  const dx = PAD + OUT - bx0, dy = PAD + OUT - by0;
  for (const k of Rk) { const n = node(k); n.x = pyRound(NX(n) + dx, 1); n.y = pyRound(NY(n) + dy, 1); }
  for (const n of N.values()) if (n._pin) { n.x = n._pin[0]; n.y = n._pin[1]; }
  const Nk = [...N.keys()];
  const x0 = min(Nk.map((k) => NX(node(k)) + geo(k).x0)) - OUT, x1 = max(Nk.map((k) => NX(node(k)) + geo(k).x1)) + OUT;
  const y0 = min(Nk.map((k) => NY(node(k)) + geo(k).y0)) - OUT, y1 = max(Nk.map((k) => NY(node(k)) + geo(k).y1)) + OUT;
  const X = new Set([x0, x1]), Y = new Set([y0, y1]);
  for (const ks0 of slots.values()) {
    const ks = [...ks0].sort((a, b) => NX(node(a)) - NX(node(b)));
    for (let i = 0; i + 1 < ks.length; i++) {
      const a = ks[i], b = ks[i + 1];
      X.add(pyRound((NX(node(a)) + geo(a).x1 + NX(node(b)) + geo(b).x0) / 2, 1));
    }
  }
  for (let c = 0; c < cols.length; c++) {
    const ks = Rk.filter((k) => C.get(k) === c).sort((a, b) => NY(node(a)) - NY(node(b)));
    for (let i = 0; i + 1 < ks.length; i++) {
      const a = ks[i], b = ks[i + 1];
      Y.add(pyRound((NY(node(a)) + geo(a).y1 + NY(node(b)) + geo(b).y0) / 2, 1));
    }
  }
  for (let i = 0; i + 1 < sl.length; i++) {
    const lo = max((slots.get(sl[i]) as string[]).map((k) => NY(node(k)) + geo(k).y1));
    const hi = min((slots.get(sl[i + 1]) as string[]).map((k) => NY(node(k)) + geo(k).y0));
    if (hi > lo) Y.add(pyRound((lo + hi) / 2, 1));
  }
  const colx = new Map<number, [number, number]>();
  for (const c of new Set(C.values())) {
    const ks = Rk.filter((k) => C.get(k) === c);
    if (ks.length) colx.set(c, [min(ks.map((k) => NX(node(k)) + geo(k).x0)), max(ks.map((k) => NX(node(k)) + geo(k).x1))]);
  }
  const rowy = new Map<number, [number, number]>();
  for (const r of new Set(R.values())) {
    const ks = Rk.filter((k) => R.get(k) === r);
    rowy.set(r, [min(ks.map((k) => NY(node(k)) + geo(k).y0)), max(ks.map((k) => NY(node(k)) + geo(k).y1))]);
  }
  return {
    G, C, R, X: [...X].sort((a, b) => a - b), Y: [...Y].sort((a, b) => a - b), bx: [x0, x1, y0, y1], colx, rowy,
    pad: ZPAD, top: TOP, w: x1 + PAD, h: y1 + PAD,
  };
}

function boxRect(N: Map<string, DgNode>, L: Placed, k: string, m = 0): Rect {
  const g = L.G.get(k) as Geo, n = N.get(k) as DgNode;
  return [NX(n) + g.x0 - m, NY(n) + g.y0 - m, NX(n) + g.x1 + m, NY(n) + g.y1 + m];
}

const rectOv = (a: Rect, b: Rect) => Math.min(a[2], b[2]) > Math.max(a[0], b[0]) && Math.min(a[3], b[3]) > Math.max(a[1], b[1]);

function zoneShape(z: DgZone, N: Map<string, DgNode>, L: Placed, pad: number, top = 0): [Pt[], Rect[], string[]] | null {
  const ms = z.members.filter((m) => L.R.has(m) || (N.get(m) as DgNode)._pin);
  if (!ms.length) return null;
  const rs = ms.map((m) => boxRect(N, L, m));
  const X0 = min(rs.map((r) => r[0])) - pad, Y0 = min(rs.map((r) => r[1])) - pad - top;
  const X1 = max(rs.map((r) => r[2])) + pad, Y1 = max(rs.map((r) => r[3])) + pad;
  const full: Rect = [X0, Y0, X1, Y1];
  const foreign = [...N.keys()].filter((k) => !z.members.includes(k) && rectOv(boxRect(N, L, k, 4), full));
  const rect: Pt[] = [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]];
  if (!foreign.length) return [rect, [full], []];
  const fr = foreign.map((k) => boxRect(N, L, k, 14));
  const mr = ms.map((m) => boxRect(N, L, m, pad - 6));
  let best: [number, string, number, number] | null = null;
  for (const corner of ['tl', 'tr', 'bl', 'br']) {
    const cx = corner[1] === 'l' ? max(fr.map((r) => r[2])) : min(fr.map((r) => r[0]));
    const cy = corner[0] === 't' ? max(fr.map((r) => r[3])) : min(fr.map((r) => r[1]));
    if (!(X0 < cx && cx < X1 && Y0 < cy && cy < Y1)) continue;
    const [nx0, nx1] = corner[1] === 'l' ? [X0 - 1, cx] : [cx, X1 + 1];
    const [ny0, ny1] = corner[0] === 't' ? [Y0 - 1, cy] : [cy, Y1 + 1];
    const notch: Rect = [nx0, ny0, nx1, ny1];
    if (mr.some((r) => rectOv(r, notch))) continue;
    const area = (nx1 - nx0) * (ny1 - ny0);
    if (best === null || area < best[0]) best = [area, corner, cx, cy];
  }
  if (!best) return [rect, [full], foreign];
  const [, corner, cx, cy] = best;
  let P: Pt[], cov: Rect[];
  if (corner === 'tl') { P = [[cx, Y0], [X1, Y0], [X1, Y1], [X0, Y1], [X0, cy], [cx, cy]]; cov = [[cx, Y0, X1, cy], [X0, cy, X1, Y1]]; }
  else if (corner === 'tr') { P = [[X0, Y0], [cx, Y0], [cx, cy], [X1, cy], [X1, Y1], [X0, Y1]]; cov = [[X0, Y0, cx, cy], [X0, cy, X1, Y1]]; }
  else if (corner === 'bl') { P = [[X0, Y0], [X1, Y0], [X1, Y1], [cx, Y1], [cx, cy], [X0, cy]]; cov = [[X0, Y0, X1, cy], [cx, cy, X1, Y1]]; }
  else { P = [[X0, Y0], [X1, Y0], [X1, cy], [cx, cy], [cx, Y1], [X0, Y1]]; cov = [[X0, Y0, X1, cy], [X0, cy, cx, Y1]]; }
  P = P.map(([x, y]) => [pyRound(x, 1), pyRound(y, 1)] as Pt);
  return [P, cov, []];
}

const rectHitH = (y: number, x1: number, x2: number, r: Rect) => r[1] < y && y < r[3] && Math.min(x1, x2) < r[2] && Math.max(x1, x2) > r[0];
const rectHitV = (x: number, y1: number, y2: number, r: Rect) => r[0] < x && x < r[2] && Math.min(y1, y2) < r[3] && Math.max(y1, y2) > r[1];

function pip(P: Pt[], p: Pt): boolean {
  let c = false;
  for (let i = 0; i < P.length; i++) {
    const [x1, y1] = P[i], [x2, y2] = P[(i - 1 + P.length) % P.length];
    if ((y1 > p[1]) !== (y2 > p[1]) && p[0] < ((x2 - x1) * (p[1] - y1)) / (y2 - y1) + x1) c = !c;
  }
  return c;
}

// ---- min-heap ordered like Python tuples (fc, c, i, j, d, f) ----
// The state number ((i*NY + j)*4 + d)*2 + f keeps the (i, j, d, f) order, so (fc, c, state) compares the same way.
class Heap {
  fc = new Float64Array(1024); c = new Float64Array(1024); st = new Float64Array(1024); n = 0;
  private lt(a: number, b: number) {
    return this.fc[a] !== this.fc[b] ? this.fc[a] < this.fc[b] : this.c[a] !== this.c[b] ? this.c[a] < this.c[b] : this.st[a] < this.st[b];
  }
  private swap(a: number, b: number) {
    let t = this.fc[a]; this.fc[a] = this.fc[b]; this.fc[b] = t;
    t = this.c[a]; this.c[a] = this.c[b]; this.c[b] = t;
    t = this.st[a]; this.st[a] = this.st[b]; this.st[b] = t;
  }
  push(fc: number, c: number, st: number) {
    if (this.n === this.fc.length) {
      const g = (x: Float64Array) => { const y = new Float64Array(x.length * 2); y.set(x); return y; };
      this.fc = g(this.fc); this.c = g(this.c); this.st = g(this.st);
    }
    let i = this.n++;
    this.fc[i] = fc; this.c[i] = c; this.st[i] = st;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.lt(i, p)) { this.swap(i, p); i = p; } else break;
    }
  }
  /** Pops into out[0..2] = fc, c, state. */
  pop(out: Float64Array) {
    out[0] = this.fc[0]; out[1] = this.c[0]; out[2] = this.st[0];
    const last = --this.n;
    if (last > 0) {
      this.fc[0] = this.fc[last]; this.c[0] = this.c[last]; this.st[0] = this.st[last];
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < last && this.lt(l, m)) m = l;
        if (r < last && this.lt(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
  }
}

type Side = 'l' | 'r' | 't' | 'b';
/** side, distance from the middle, point on the box, first point outside; tables: the column row it belongs to */
type Port = [Side, number, Pt, Pt, number?];
interface RouteRes { pts: Pt[]; cost?: number; tport?: [string, Side | null, number | null, Pt] | null; sl?: ['S', Side, Pt, Pt] }

const SIDE_IN: Record<Side, number> = { l: 0, r: 1, t: 2, b: 3 };
const SIDE_OUT: Record<Side, number> = { r: 0, l: 1, b: 2, t: 3 };
const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const pkey = (p: Pt) => `${p[0]},${p[1]}`;

/** Lines whose end leads back to their start. A line to the left that is not one of these just goes on, as in rows read in turns. */
function loopEdges(E: DgEdge[]): Set<number> {
  const next = new Map<string, string[]>();
  for (const e of E) next.set(e.f, [...(next.get(e.f) ?? []), e.t]);
  const reaches = (a: string, b: string) => {
    const seen = new Set([a]), todo = [a];
    for (let k = todo.pop(); k !== undefined; k = todo.pop()) {
      if (k === b) return true;
      for (const t of next.get(k) ?? []) if (!seen.has(t)) { seen.add(t); todo.push(t); }
    }
    return false;
  };
  return new Set(E.flatMap((e, k) => (reaches(e.t, e.f) ? [k] : [])));
}

class Router {
  obs = new Map<string, Rect[]>();
  ports = new Map<string, Port[]>();
  xs: number[]; ys: number[];
  xi = new Map<number, number>(); yi = new Map<number, number>();
  NX: number; NY: number;
  bx: Rect;
  hb: boolean[][]; vb: boolean[][];
  occ = new Map<number, Set<number>>();   // unit segment (h: i*NY+j, v: NX*NY + i*NY+j) -> edge ids
  pocc = new Map<number, { h: Set<number>; v: Set<number> }>();   // grid point i*NY+j -> edge ids passing h / v
  private dist!: Float64Array; private prev!: Float64Array; private gen!: Uint32Array; private g = 0;
  usedPorts = new Map<string, number>();

  private rel: Set<number>;
  /** Lines to or from the border of an opened box. */
  private rim: Set<number>;
  /** Opened boxes: a line that neither starts nor ends in one goes around it when it can. */
  private zoneOf: Map<string, string[]>;
  private rooms: { has: Set<string>; at: Rect[] }[];
  /** Lines that close a loop; null in reference mode, where every line to the left counts as one. */
  private loops: Set<number> | null = null;
  /** Unit segments (numbered like occ) that lie along a zone border. */
  private along: Uint8Array | null = null;

  constructor(S: DgSpec, L: Placed, ex: number[] = [], ey: number[] = [], zones: DgZone[] = [], tidy = false) {
    this.rim = new Set(S.edges.flatMap((e, k) => ([e.f, e.t].some((x) => x.startsWith('@') && zones.some((z) => z._exp && z.id === x.slice(1))) ? [k] : [])));
    if (tidy) this.loops = loopEdges(S.edges);
    this.zoneOf = new Map(zones.map((z) => [z.id, z.members]));
    this.rooms = zones.filter((z) => z._exp).map((z) => ({ has: new Set(z.members), at: z._cov as Rect[] }));
    this.rel = new Set(S.edges.flatMap((e, k) => (e._fr !== undefined ? [k] : [])));
    const N = S.nodes, G = L.G;
    for (const [k, n] of N) {
      const g = G.get(k) as Geo;
      this.obs.set(k, [[NX(n) + g.x0, NY(n) + g.y0, NX(n) + g.x1, NY(n) + g.y1]]);
    }
    const xs = new Set<number>(), ys = new Set<number>();
    const allObs = [...this.obs.values()].flat();
    for (const [k, n] of N) {
      const g = G.get(k) as Geo, x = NX(n), y = NY(n), ring = g.ring;
      let P: Port[] = [];
      const sp = g.rowY ? 0 : ring ? 10 : 6;
      for (const off of [0, -12, 12]) {
        const yy = y + off;
        if (Math.abs(off) < g.h / 2 - 2 || off === 0) {
          P.push(['r', Math.floor(Math.abs(off) / 12), [x + g.w / 2 + sp, yy], [x + Math.max(g.x1, g.w / 2 + sp) + 2, yy]]);
          P.push(['l', Math.floor(Math.abs(off) / 12), [x - g.w / 2 - sp, yy], [x + Math.min(g.x0, -g.w / 2 - sp) - 2, yy]]);
        }
      }
      for (const off of [0, -14, 14, -28, 28]) {
        const xx = x + off;
        if (Math.abs(off) <= g.w / 2 - 4 || off === 0) {
          P.push(['t', Math.floor(Math.abs(off) / 14), [xx, y - g.h / 2 - sp], [xx, y + g.y0 - 2]]);
        }
        P.push(['b', Math.floor(Math.abs(off) / 14), [xx, y + g.below], [xx, y + g.y1 + 2]]);
      }
      g.rowY?.forEach((ry, i) => {
        P.push(['r', 0, [x + g.w / 2, y + ry], [x + g.x1 + 2, y + ry], i], ['l', 0, [x - g.w / 2, y + ry], [x + g.x0 - 2, y + ry], i]);
      });
      P = P.filter((p) => !allObs.some((r) => r[0] < p[3][0] && p[3][0] < r[2] && r[1] < p[3][1] && p[3][1] < r[3]));
      this.ports.set(k, P);
      for (const p of P) { xs.add(p[3][0]); ys.add(p[3][1]); }
      xs.add(x); ys.add(y);
    }
    const X = L.X, Y = L.Y;
    for (const xb of X) for (const o of [-24, -12, 0, 12, 24]) xs.add(xb + o);
    for (const yb of Y) for (const o of [-36, -24, -12, 0, 12, 24, 36]) ys.add(yb + o);
    for (const v of ex) xs.add(v);
    for (const v of ey) ys.add(v);
    const x0 = X[0], x1 = X[X.length - 1], y0 = Y[0], y1 = Y[Y.length - 1];
    for (const o of [14, 28, 42]) { xs.add(x0 - o); xs.add(x1 + o); ys.add(y0 - o); ys.add(y1 + o); }
    this.bx = [x0, x1, y0, y1];
    const px = new Set<number>(), py = new Set<number>();
    for (const P of this.ports.values()) for (const p of P) { px.add(p[3][0]); py.add(p[3][1]); }
    const dedupe = (v: Set<number>, keep: Set<number>) => {
      const s = [...v].sort((a, b) => a - b);
      const out: number[] = [];
      for (const a of s) {
        if (!out.length || a - out[out.length - 1] > 2.5) out.push(a);
        else if (keep.has(a) && !keep.has(out[out.length - 1])) out[out.length - 1] = a;
      }
      return out;
    };
    this.xs = dedupe(xs, px);
    this.ys = dedupe(ys, py);
    this.xs.forEach((v, i) => this.xi.set(v, i));
    this.ys.forEach((v, i) => this.yi.set(v, i));
    this.NX = this.xs.length;
    this.NY = this.ys.length;
    const ns = this.NX * this.NY * 8;
    this.dist = new Float64Array(ns); this.prev = new Float64Array(ns); this.gen = new Uint32Array(ns);
    this.hb = Array.from({ length: this.NX }, () => new Array(this.NY).fill(false));
    this.vb = Array.from({ length: this.NX }, () => new Array(this.NY).fill(false));
    for (const r of [...this.obs.values()].flat()) {
      this.ys.forEach((yv, j) => {
        if (!(r[1] < yv && yv < r[3])) return;
        for (let i = 0; i < this.NX - 1; i++) if (this.xs[i] < r[2] && this.xs[i + 1] > r[0]) this.hb[i][j] = true;
      });
      this.xs.forEach((xv, i) => {
        if (!(r[0] < xv && xv < r[2])) return;
        for (let j = 0; j < this.NY - 1; j++) if (this.ys[j] < r[3] && this.ys[j + 1] > r[1]) this.vb[i][j] = true;
      });
    }
    if (!tidy) return;
    this.along = new Uint8Array(this.NX * this.NY * 2);
    for (const P of zones.flatMap((z) => z._poly as Pt[][])) P.forEach((a, q) => {
      const b = P[(q + 1) % P.length], d = a[1] === b[1] ? 0 : 1; // 0: the border runs left to right
      const [run, across] = d ? [this.ys, this.xs] : [this.xs, this.ys], lo = Math.min(a[d], b[d]), hi = Math.max(a[d], b[d]);
      across.forEach((v, n) => {
        if (Math.abs(v - a[1 - d]) >= 7) return;
        for (let u = 0; u < run.length - 1; u++) if (run[u] < hi && run[u + 1] > lo) (this.along as Uint8Array)[d ? this.NX * this.NY + n * this.NY + u : u * this.NY + n] = 1;
      });
    });
  }

  /** Whether a line's end, a box or the border of a zone, belongs to these boxes. */
  private touches(has: Set<string>, end: string): boolean {
    if (!end.startsWith('@')) return has.has(end);
    const m = this.zoneOf.get(end.slice(1)) ?? []; // its own inside is not on the way: the line stays outside
    return m.length < has.size && m.every((k) => has.has(k));
  }
  private near(v: number[], a: number): number {
    let bi = 0, bd = Math.abs(v[0] - a);
    for (let i = 1; i < v.length; i++) { const d = Math.abs(v[i] - a); if (d < bd) { bd = d; bi = i; } }
    return bi;
  }
  snap(p: Pt): [number, number] {
    const i = this.xi.get(p[0]);
    const j = this.yi.get(p[1]);
    return [i !== undefined ? i : this.near(this.xs, p[0]), j !== undefined ? j : this.near(this.ys, p[1])];
  }
  private pc(key: number) {
    let s = this.pocc.get(key);
    if (!s) { s = { h: new Set(), v: new Set() }; this.pocc.set(key, s); }
    return s;
  }
  private oc(key: number) {
    let s = this.occ.get(key);
    if (!s) { s = new Set(); this.occ.set(key, s); }
    return s;
  }
  mark(eid: number, pts: Pt[], on = true) {
    const op = (s: Set<number>) => (on ? s.add(eid) : s.delete(eid));
    for (let q = 0; q + 1 < pts.length; q++) {
      const [i1, j1] = this.snap(pts[q]), [i2, j2] = this.snap(pts[q + 1]);
      if (j1 === j2) {
        for (let i = Math.min(i1, i2); i < Math.max(i1, i2); i++) op(this.oc(i * this.NY + j1));
        for (let i = Math.min(i1, i2) + 1; i < Math.max(i1, i2); i++) op(this.pc(i * this.NY + j1).h);
      } else {
        for (let j = Math.min(j1, j2); j < Math.max(j1, j2); j++) op(this.oc(this.NX * this.NY + i1 * this.NY + j));
        for (let j = Math.min(j1, j2) + 1; j < Math.max(j1, j2); j++) op(this.pc(i1 * this.NY + j).v);
      }
    }
    for (const p of pts.slice(1, -1)) {
      const [i, j] = this.snap(p);
      const s = this.pc(i * this.NY + j);
      op(s.h); op(s.v);
    }
    // where a line meets the border of an opened box, going around its tip crosses it too
    if (this.rim.has(eid)) for (const p of [pts[0], pts[pts.length - 1]]) { const [i, j] = this.snap(p), s = this.pc(i * this.NY + j); op(s.h); op(s.v); }
    // a relation meets its table through the clear strip: another line there crosses it
    if (this.rel.has(eid)) for (const [p, q] of [[pts[0], pts[1]], [pts[pts.length - 1], pts[pts.length - 2]]]) {
      const end = p[0] + Math.sign(q[0] - p[0]) * (TABLE.clear + 2), [i, j] = this.snap([end, p[1]]);
      op(this.pc(i * this.NY + j).h);
    }
  }

  /** Closes no loop: to the left along a row it is drawn straight, like a line to the right. */
  onward(eid: number): boolean { return this.loops !== null && !this.loops.has(eid); }

  route(eid: number, e: DgEdge, N: Map<string, DgNode>, toPts: [Pt, number[]][] | null, fromPts: [Pt, Side][] | null): RouteRes | null {
    const fN = N.get(e.f), tN = N.get(e.t);
    const [ax, ay] = fromPts === null ? [NX(fN as DgNode), NY(fN as DgNode)] : fromPts[Math.floor(fromPts.length / 2)][0];
    const fs = e.from as Side | undefined, ts = e.to as Side | undefined;
    const [tx, ty] = toPts === null ? [NX(tN as DgNode), NY(tN as DgNode)] : toPts[Math.floor(toPts.length / 2)][0];
    const dx = tx - ax, dy = ty - ay;
    const back = toPts === null && fromPts === null && dx < -40 && !(Math.abs(dy) < 1 && this.onward(eid));
    const sideCost = (s: Side, dx: number, dy: number) => {
      if (back) return s === 't' || s === 'b' ? 0 : 300;
      const want = { r: dx, l: -dx, b: dy, t: -dy }[s];
      const mag = Math.abs(dx) + Math.abs(dy) + 1;
      return want > 0.35 * mag ? 0 : want > -0.2 * mag ? 90 : 260;
    };
    const upKey = (node: string, s: Side, p: Pt) => `${node}|${s}|${pkey(p)}`;
    let starts: [number, Side, Pt, Pt][] = [];
    if (fromPts !== null) starts = fromPts.map(([p, s]) => [0, s, p, p]);
    else {
      for (const [s, sl, inner, outer, row] of this.ports.get(e.f) as Port[]) {
        if ((fs && s !== fs) || row !== e._fr) continue;
        const u = row === undefined ? this.usedPorts.get(upKey(e.f, s, inner)) : undefined; // relations share their column's end
        if (u !== undefined && u !== eid) continue;
        starts.push([sideCost(s, dx, dy) + sl * 18, s, inner, outer]);
      }
    }
    type Goal = [number, number, Side | null, number | null, Pt, Pt];
    const goals = new Map<number, Goal>();   // to ports: i*NY+j, to points: (i*NY+j)*4 + arrival direction
    const goalPts: [number, number][] = [];
    if (toPts === null) {
      for (const [s, sl, inner, outer, row] of this.ports.get(e.t) as Port[]) {
        if ((ts && s !== ts) || row !== e._tr) continue;
        const u = row === undefined ? this.usedPorts.get(upKey(e.t, s, inner)) : undefined;
        if (u !== undefined && u !== eid) continue;
        const gi = this.snap(outer);
        const arr = SIDE_IN[s];
        const c = sideCost(s, -dx, -dy) + sl * 18;
        const key = gi[0] * this.NY + gi[1];
        const cur = goals.get(key);
        if (!cur) goalPts.push(gi);
        if (!cur || cur[0] > c) goals.set(key, [c, arr, s, sl, inner, outer]);
      }
    } else {
      for (const [p, arrs] of toPts) {
        const gi = this.snap(p);
        for (const arr of arrs) {
          const key = (gi[0] * this.NY + gi[1]) * 4 + arr;
          if (!goals.has(key)) goalPts.push(gi);
          goals.set(key, [0, arr, null, null, p, p]);
        }
      }
    }
    if (!goals.size || !starts.length) return null;
    const via = e.via as string | undefined;
    const bx = this.bx;
    const XS = this.xs, YS = this.ys;
    const outside = (i: number, j: number) => {
      const x = XS[i], y = YS[j];
      return (via === 'top' && y < bx[2]) || (via === 'bottom' && y > bx[3]) || (via === 'left' && x < bx[0]) || (via === 'right' && x > bx[1]);
    };
    const gx0 = min(goalPts.map(([a]) => XS[a])), gx1 = max(goalPts.map(([a]) => XS[a]));
    const gy0 = min(goalPts.map(([, b]) => YS[b])), gy1 = max(goalPts.map(([, b]) => YS[b]));
    const h = (i: number, j: number) => {
      const x = XS[i], y = YS[j];
      return (x < gx0 ? gx0 - x : x > gx1 ? x - gx1 : 0) + (y < gy0 ? gy0 - y : y > gy1 ? y - gy1 : 0);
    };
    const NYv = this.NY, NXv = this.NX, NN = NXv * NYv;
    const skey = (i: number, j: number, d: number, f: number) => ((i * NYv + j) * 4 + d) * 2 + f;
    // dist / prev live in typed arrays reused across calls; gen marks which entries belong to this call
    const G = ++this.g, gen = this.gen, dist = this.dist, prev = this.prev;
    const dget = (k: number) => (gen[k] === G ? dist[k] : 1e18);
    const starters: ['S', Side, Pt, Pt][] = [];
    const pq = new Heap();
    for (const [c, s, inner, outer] of starts) {
      const gi = this.snap(outer);
      const d0 = SIDE_OUT[s];
      const f = !via || outside(gi[0], gi[1]) ? 1 : 0;
      const st = skey(gi[0], gi[1], d0, f);
      if (c < dget(st)) {
        gen[st] = G; dist[st] = c;
        starters.push(['S', s, inner, outer]);
        prev[st] = -starters.length;   // negative = start marker index
        pq.push(c + h(gi[0], gi[1]), c, st);
      }
    }
    let best: [number, [number, number, number, number], Goal] | null = null;
    const { hb, vb, occ, pocc, along } = this;
    const strange = this.rooms.filter((m) => !this.touches(m.has, e.f) && !this.touches(m.has, e.t)).flatMap((m) => m.at);
    const top = new Float64Array(3);
    while (pq.n) {
      pq.pop(top);
      const fc = top[0], c = top[1], stk = top[2];
      if (c > dget(stk)) continue;
      if (best && fc >= best[0]) break;
      const f = stk % 2, d = ((stk - f) / 2) % 4, ij = (stk - f - 2 * d) / 8, j = ij % NYv, i = (ij - j) / NYv;
      if (f) {
        const g = toPts === null ? goals.get(ij) : goals.get(ij * 4 + d);
        if (g && (toPts !== null || g[1] === d)) {
          const tc = c + g[0];
          if (!best || tc < best[0]) best = [tc, [i, j, d, f], g];
        }
      }
      for (let nd = 0; nd < 4; nd++) {
        if ((nd ^ 1) === d) continue;
        const dir = DIRS[nd];
        const ni = i + dir[0], nj = j + dir[1];
        if (ni < 0 || ni >= NXv || nj < 0 || nj >= NYv) continue;
        let L: number, key: number, hori: boolean;
        if (dir[1] === 0) {
          const ii = ni < i ? ni : i;
          if (hb[ii][j]) continue;
          L = Math.abs(XS[ni] - XS[i]); key = ii * NYv + j; hori = true;
        } else {
          const jj = nj < j ? nj : j;
          if (vb[i][jj]) continue;
          L = Math.abs(YS[nj] - YS[j]); key = NN + i * NYv + jj; hori = false;
        }
        let cost = L;
        if (strange.length) {
          const mx = (XS[i] + XS[ni]) / 2, my = (YS[j] + YS[nj]) / 2;
          if (strange.some((r) => r[0] - 4 <= mx && mx <= r[2] + 4 && r[1] - 4 <= my && my <= r[3] + 4)) cost += L * ROOM;
        }
        if (along && along[key]) cost += L * HUG;
        const o = occ.get(key);
        if (o && o.size && hasOther(o, eid)) cost += L * OVER + 120;
        if (nd !== d) cost += BEND;
        const po = pocc.get(ni * NYv + nj);
        if (po) {
          if (hasOther(hori ? po.v : po.h, eid)) cost += CROSS;
          if (hasOther(hori ? po.h : po.v, eid)) cost += 60;
        }
        const nf = f || outside(ni, nj) ? 1 : 0;
        const ns = skey(ni, nj, nd, nf);
        const ncost = c + cost;
        if (ncost < dget(ns)) {
          gen[ns] = G; dist[ns] = ncost; prev[ns] = stk;
          pq.push(ncost + h(ni, nj), ncost, ns);
        }
      }
    }
    if (!best) return null;
    const [tc, st, g] = best;
    const seq: Pt[] = [];
    let cur = skey(st[0], st[1], st[2], st[3]);
    let sp: ['S', Side, Pt, Pt];
    for (;;) {
      const p = prev[cur];
      const ij = Math.floor(cur / 8), cj = ij % NYv, ci = (ij - cj) / NYv;
      seq.push([XS[ci], YS[cj]]);
      if (p < 0) { sp = starters[-p - 1]; break; }
      cur = p;
    }
    seq.reverse();
    // column rows of tables: the grid may be off by up to 2.5px there, so the run that meets the row takes the row's height
    const level = (row: number | undefined, end: Pt, from: number, step: number) => {
      if (row === undefined) return;
      const y = seq[from][1];
      let i = from;
      while (seq[i] && seq[i][1] === y) i += step;
      if (seq[i]) for (let j = from; j !== i; j += step) seq[j][1] = end[1];
      else seq.splice(from + (step < 0 ? 1 : 0), 0, [seq[from][0], end[1]]); // one straight run: step to the row beside the table
    };
    level(e._fr, sp[2], 0, 1);
    level(e._tr, g[4], seq.length - 1, -1);
    const last = seq[seq.length - 1];
    const pts: Pt[] = [sp[2], ...seq, ...(g[4][0] !== last[0] || g[4][1] !== last[1] ? [g[4]] : [])];
    const r: RouteRes = { pts: simplify(pts), cost: tc, tport: toPts !== null && toPts.length ? null : [e.t, g[2], g[3], g[4]] };
    if (fromPts === null) r.sl = sp;
    return r;
  }
}

function hasOther(s: Set<number>, eid: number): boolean {
  for (const x of s) if (x !== eid) return true;
  return false;
}

export function simplify(P: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p0 of P) {
    const p: Pt = [pyRound(p0[0], 1), pyRound(p0[1], 1)];
    const l = out[out.length - 1];
    if (l && l[0] === p[0] && l[1] === p[1]) continue;
    out.push(p);
  }
  let i = 1;
  while (i < out.length - 1) {
    const a = out[i - 1], b = out[i], c = out[i + 1];
    if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) out.splice(i, 1);
    else i++;
  }
  return out;
}

export function toD(P: Pt[]): string {
  let s = `M${fmtG(P[0][0])} ${fmtG(P[0][1])}`;
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1];
    s += a[1] === b[1] ? `H${fmtG(b[0])}` : `V${fmtG(b[1])}`;
  }
  return s;
}

export function pathPts(d: string): Pt[] {
  const t = d.match(/[MHVL][^MHVL]*/g) ?? [];
  let x = 0, y = 0;
  const P: Pt[] = [];
  for (const c of t) {
    const v = c.slice(1).trim().split(/[ ,]+/).filter(Boolean).map(Number);
    if (c[0] === 'M' || c[0] === 'L') { x = v[0]; y = v[1]; }
    else if (c[0] === 'H') x = v[0];
    else y = v[0];
    P.push([x, y]);
  }
  return P;
}

const ov = (a: Rect, b: Rect) => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 ? w * h : 0;
};
type Seg = [number, Pt, Pt];
function segHits(r: Rect, segs: Seg[], skip: number | null = null): number {
  let n = 0;
  for (const [eid, a, b] of segs) {
    if (eid === skip) continue;
    if (a[1] === b[1]) {
      if (r[1] < a[1] && a[1] < r[3] && Math.min(a[0], b[0]) < r[2] && Math.max(a[0], b[0]) > r[0]) n++;
    } else if (r[0] < a[0] && a[0] < r[2] && Math.min(a[1], b[1]) < r[3] && Math.max(a[1], b[1]) > r[1]) n++;
  }
  return n;
}

/** Where a level piece of a line is cut by the zone borders it passes: its left end, the cuts, its right end. */
function stretches(a: Pt, b: Pt, borders: Seg[]): number[] {
  const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]), y = a[1];
  const cuts = borders.filter(([, p, q]) => p[0] === q[0] && p[0] > lo && p[0] < hi && Math.min(p[1], q[1]) < y + 24 && Math.max(p[1], q[1]) > y - 24).map(([, p]) => p[0]);
  return [lo, ...[...new Set(cuts)].sort((x, z) => x - z), hi];
}

type LabelCand = [number, number, string, Rect, number];
function labelCands(P: Pt[], w: number, two: boolean, short = false, borders: Seg[] = []): LabelCand[] {
  const out: LabelCand[] = [];
  const segs: [Pt, Pt][] = [];
  for (let i = 0; i + 1 < P.length; i++) segs.push([P[i], P[i + 1]]);
  const idx = segs.map((_, k) => k);
  const longest = argmax(idx, (k) => Math.abs(segs[k][0][0] - segs[k][1][0]) + Math.abs(segs[k][0][1] - segs[k][1][1]));
  segs.forEach(([a, b], k) => {
    const L = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
    const pen0 = k === longest ? 0 : 25;
    if (a[1] === b[1]) {
      if (L < 30 && !short) return;
      for (const t of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const x = a[0] + (b[0] - a[0]) * t, y = a[1];
        const pen = pen0 + Math.abs(t - 0.5) * 60 + (L > w + 24 ? 0 : 120);
        for (const up of [0, 13]) {
          out.push([x, y - 9 - up, 'middle', [x - w / 2 - 3, y - 24 - up, x + w / 2 + 3, y + (two ? 22 : -3) - up], pen + up * 2]);
          out.push([x, y + 20 + up, 'middle', [x - w / 2 - 3, y + 5 + up, x + w / 2 + 3, y + (two ? 41 : 24) + up], pen + 15 + up * 2]);
        }
      }
      // between two borders the line passes: the middle of each stretch the label fits in
      const y = a[1], ends = stretches(a, b, borders);
      if (ends.length > 2) ends.slice(1).forEach((hi, i) => {
        if (hi - ends[i] < w + 10) return;
        const x = (ends[i] + hi) / 2, pen = pen0 + Math.abs((x - a[0]) / (b[0] - a[0]) - 0.5) * 60 + 6;
        out.push([x, y - 9, 'middle', [x - w / 2 - 3, y - 24, x + w / 2 + 3, y + (two ? 22 : -3)], pen]);
        out.push([x, y + 20, 'middle', [x - w / 2 - 3, y + 5, x + w / 2 + 3, y + (two ? 41 : 24)], pen + 15]);
      });
    } else {
      if (L < 26 && !short) return;
      for (const t of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const y = a[1] + (b[1] - a[1]) * t, x = a[0];
        const hh = two ? 34 : 17;
        const pen = pen0 + Math.abs(t - 0.5) * 60 + 20;
        for (const off of [0, 18]) {
          out.push([x + 9 + off, y - hh / 2 + 12, 'start', [x + 6 + off, y - hh / 2 - 3, x + 12 + off + w, y + hh / 2 + 3], pen + off * 2]);
          out.push([x - 9 - off, y - hh / 2 + 12, 'end', [x - 12 - off - w, y - hh / 2 - 3, x - 6 - off, y + hh / 2 + 3], pen + 10 + off * 2]);
        }
      }
    }
  });
  return out;
}

interface OutEdge { [k: string]: unknown; _P: Pt[]; _f: string; _t: string; _lr?: Rect }

function placeLabels(S: DgSpec, L: Placed, edges: OutEdge[], zones: DgZone[], R: Router, tidy: Tidy) {
  const boxes = [...R.obs.values()].flat();
  const segs: Seg[] = [];
  edges.forEach((e, i) => { for (let q = 0; q + 1 < e._P.length; q++) segs.push([i, e._P[q], e._P[q + 1]]); });
  const zsegs: Seg[] = [];
  for (const z of zones) for (const P of z._poly ?? []) for (let i = 0; i < P.length; i++) zsegs.push([-1, P[i], P[(i + 1) % P.length]]);
  const placed: Rect[] = [];
  const score = (r: Rect, skip: number | null, zw = 150, lw = 350) => {
    let s = 0;
    for (const b of boxes) { const o = ov(r, b); s += 40 * o + (o ? 3000 : 0); }
    for (const q of placed) { const o = ov(r, q); s += 30 * o + (o ? 2500 : 0); }
    s += lw * segHits(r, segs, skip) + zw * segHits(r, zsegs);
    if (r[0] < 4 || r[1] < 4 || r[2] > L.w - 4 || r[3] > L.h - 4) s += 800;
    return s;
  };
  const fsz = S.gfs || 13;
  edges.forEach((e, i) => {
    if (!e.g || (e.gx !== undefined && e.gx !== null)) return;
    const t = DGT[e.g as string] ?? '?';
    const w = txw(t, fsz) + ([...t].length > 2 ? 10 : 12), h = fsz + 7;
    const P = e._P;
    const C: [number, number, Rect, number][] = [];
    const n = P.length - 1;
    for (let k = 0; k < n; k++) {
      const a = P[k], b = P[k + 1];
      const L2 = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
      if (L2 < (a[1] === b[1] ? w : h) + 30) continue;
      for (const t2 of [0.8, 0.65, 0.5, 0.35, 0.2]) {
        const x = a[0] + (b[0] - a[0]) * t2, y = a[1] + (b[1] - a[1]) * t2;
        C.push([x, y, [x - w / 2 - 2, y - h / 2 - 2, x + w / 2 + 2, y + h / 2 + 2], (n - 1 - k) * 25 + Math.abs(t2 - 0.8) * 40]);
      }
    }
    if (!C.length) return;
    const best = argmin(C, (c) => score(c[2], i) + c[3]);
    e.gx = pyRound(best[0], 1); e.gy = pyRound(best[1], 1); placed.push(best[2]);
  });
  const zs = zones.map((z, i) => [z, i] as const).sort((a, b) => b[0].members.length - a[0].members.length || a[1] - b[1]).map((x) => x[0]);
  for (const z of zs) {
    if (!z._poly) continue;
    const k0 = z.kind;
    const fs = ['', 'ours', 'later'].includes(k0) ? 15.5 : ['rulez', 'aiz'].includes(k0) ? 14.5 : k0 === 'focus' ? 15 : k0 === 'mz' ? 17 : 14;
    const w = txw(z.label, fs) * 1.06;
    const C: [number, number, Rect, number][] = [];
    for (const loop of z._poly) {
      const n = loop.length;
      for (let i = 0; i < n; i++) {
        const a = loop[i], b = loop[(i + 1) % n];
        if (a[1] !== b[1]) continue;
        const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
        const span = hi - lo - w - 28;
        if (span < 0) continue;
        const steps = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].map((f) => lo + 14 + span * f);
        const top = b[0] > a[0];
        steps.forEach((x, k) => {
          const p = Math.min(k, steps.length - 1 - k) * 4 + (k === 0 ? 0 : 6);
          if (top) {
            C.push([x, a[1] + 22, [x - 4, a[1] + 6, x + w + 4, a[1] + 28], p]);
            C.push([x, a[1] - 7, [x - 4, a[1] - 23, x + w + 4, a[1] - 2], 70 + p]);
          } else {
            C.push([x, a[1] - 10, [x - 4, a[1] - 26, x + w + 4, a[1] - 4], 60 + p]);
            C.push([x, a[1] + 19, [x - 4, a[1] + 3, x + w + 4, a[1] + 24], 100 + p]);
          }
        });
      }
    }
    if (!C.length) continue;
    const best = argmin(C, (c) => score(c[2], null, ZLW) + c[3]);
    z.lx = pyRound(best[0], 1); z.ly = pyRound(best[1], 1); placed.push(best[2]); z._lr = best[2];
  }
  edges.forEach((e, i) => {
    if (!e.lb || (e.lx !== undefined && e.lx !== null)) return;
    const w = Math.max(txw(e.lb, 15) * 1.05 + (e.no ? NO_W : 0), txw(e.lb2, 13) * 1.05);
    const borders = tidy ? zsegs : [];
    let C = labelCands(e._P, w, Boolean(e.lb2), false, borders);
    if (!C.length) C = labelCands(e._P, w, Boolean(e.lb2), true, borders);
    if (!C.length) return;
    // a label moved off its line, with a line beside that one now nearer, reads as the other line's
    const gap = (r: Rect, [, a, b]: Seg) => Math.hypot(
      Math.max(r[0] - Math.max(a[0], b[0]), Math.min(a[0], b[0]) - r[2], 0), Math.max(r[1] - Math.max(a[1], b[1]), Math.min(a[1], b[1]) - r[3], 0));
    const own = segs.filter(([k]) => k === i);
    const lost = (r: Rect) => {
      const mine = own[argmin(own.map((_, k) => k), (k) => gap(r, own[k]))], d = gap(r, mine), flat = mine[1][1] === mine[2][1];
      return d > 10 && segs.some((q) => q[0] !== i && (q[1][1] === q[2][1]) === flat && gap(r, q) < d - 10) ? 200 : 0;
    };
    // tidy: off the borders, and off the other pieces of its own line (a two-line label has its line in the middle)
    const best = argmin(C, (c) => (tidy ? score(c[3], i, 500, 600) + (e.lb2 ? 0 : 600 * segHits(c[3], own)) : score(c[3], i)) + c[4] + lost(c[3]));
    e.lx = pyRound(best[0], 1); e.ly = pyRound(best[1], 1); e.anc = best[2]; placed.push(best[3]);
    e._lr = best[3];
  });
}

function edgeCrossings(res: Map<number, RouteRes | null>): Map<number, number> {
  const segs: Seg[] = [];
  for (const [k, r] of res) if (r) for (let q = 0; q + 1 < r.pts.length; q++) segs.push([k, r.pts[q], r.pts[q + 1]]);
  const H = segs.filter((s) => s[1][1] === s[2][1]);
  const V = segs.filter((s) => s[1][0] === s[2][0] && s[1][1] !== s[2][1]);
  const cr = new Map<number, number>();
  for (const [i, a, b] of H) {
    const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
    for (const [j, c, d] of V) {
      if (i === j) continue;
      const y0 = Math.min(c[1], d[1]), y1 = Math.max(c[1], d[1]);
      if (lo + 1 < c[0] && c[0] < hi - 1 && y0 + 1 < a[1] && a[1] < y1 - 1) {
        cr.set(i, (cr.get(i) ?? 0) + 1);
        cr.set(j, (cr.get(j) ?? 0) + 1);
      }
    }
  }
  return cr;
}

function fixPorts(R: Router, E: DgEdge[], res: Map<number, RouteRes | null>, k: number) {
  const r = res.get(k);
  if (!r || !r.sl) return;
  const e = E[k];
  R.usedPorts.set(`${e.f}|${r.sl[1]}|${pkey(r.sl[2])}`, k);
  if (r.tport) { const t = r.tport; R.usedPorts.set(`${t[0]}|${t[1]}|${pkey(t[3])}`, k); }
}
function dropPorts(R: Router, k: number) {
  for (const [key, v] of [...R.usedPorts]) if (v === k) R.usedPorts.delete(key);
}

function metrics(N: Map<string, DgNode>, R: Router, edges: OutEdge[]) {
  const segs: Seg[] = [];
  edges.forEach((e, i) => { for (let q = 0; q + 1 < e._P.length; q++) segs.push([i, e._P[q], e._P[q + 1]]); });
  let cross = 0;
  for (let x = 0; x < segs.length; x++) {
    const [i, a, b] = segs[x];
    for (let y = x + 1; y < segs.length; y++) {
      const [j, c, d] = segs[y];
      if (i === j) continue;
      const h1 = a[1] === b[1], h2 = c[1] === d[1];
      if (h1 === h2) continue;
      const [H, V] = h1 ? [[a, b], [c, d]] : [[c, d], [a, b]];
      if (Math.min(H[0][0], H[1][0]) < V[0][0] && V[0][0] < Math.max(H[0][0], H[1][0]) && Math.min(V[0][1], V[1][1]) < H[0][1] && H[0][1] < Math.max(V[0][1], V[1][1])) cross++;
    }
  }
  let thru = 0;
  for (const e of edges) {
    for (const k of N.keys()) {
      if (k === e._f || k === e._t) continue;
      let hit = false;
      for (let q = 0; q + 1 < e._P.length && !hit; q++) {
        const a = e._P[q], b = e._P[q + 1];
        hit = (R.obs.get(k) as Rect[]).some((r) => (a[1] === b[1] ? rectHitH(a[1], a[0], b[0], r) : rectHitV(a[0], a[1], b[1], r)));
      }
      if (hit) thru++;
    }
  }
  return { crossings: cross, edge_through_node: thru, zone_label_on_line: 0 };
}

export interface FigZone { d: string; label: string; lx: number; ly: number; kind?: string; /** box id this zone was expanded from */ exp?: string }
export interface Figure {
  id: string; w: number; h: number; title: string;
  zones: FigZone[]; nodes: Record<string, unknown>[]; edges: Record<string, unknown>[];
  legend: { lines: [string, string][]; st: [string, string][] };
  pz?: number; regions?: Record<string, { x: number; y: number; w: number; h: number }>; gfs?: number;
  lanes: Record<string, string[]>;
  /** fig … flow: dots run along the lines. */
  flow?: number;
  /** Look (FIG_STYLES); set only when the .dg or deck.json names one. */
  style?: string;
  /** Where the legend sits (on pages and in standalone SVG); unset is below the figure. */
  lgAt?: Exclude<LegendAt, 'bottom'>;
  /** fig … box=row: nodes carry bw · bh (row size) and iw · ih (icon size); box=card: icons in framed tiles */
  box?: 'row' | 'card';
  /** Text for screen readers (added by buildDeck): every box and every line in words. */
  desc?: string;
  /** Pack icons the boxes use (icon=<pack>:<name>), carried along so every renderer draws them. */
  icons?: Record<string, PackIcon>;
  /** One line per icon pack the boxes use (name, license, copyright), kept in exported files. */
  credits?: string[];
}
export interface LayoutResult { figure: Figure; metrics: { crossings: number; edge_through_node: number; zone_label_on_line: number }; warnings: string[] }

function cloneSpec(S: DgSpec): DgSpec {
  return {
    ...S, cols: [...S.cols], rows: [...S.rows], space: { ...S.space },
    zones: S.zones.map((z) => ({ ...z, members: [...z.members] })),
    regions: S.regions.map((r) => ({ ...r, members: [...r.members] })),
    nodes: new Map([...S.nodes].map(([k, n]) => [k, { ...n }])),
    edges: S.edges.map((e) => ({ ...e })),
    legend: { lines: [...S.legend.lines], st: [...S.legend.st] },
  };
}

/** Labels left on a border, and the columns that would have to move for them (column number -> how much). */
interface Tight { on: number; gap: Map<number, number> }

function buildOnce(S: DgSpec, LOGO: LogoRatios, log: (m: string) => void, top: Map<string, number> | null, tidy: Tidy): (LayoutResult & { tight?: Tight }) | { retry: Map<string, number> } {
  const L = place(S, LOGO, top, tidy);
  const N = S.nodes;
  const zones: DgZone[] = [];
  for (const z of S.zones) {
    const sh = zoneShape(z, N, L, L.pad.get(z.id) as number, L.top.get(z.id) ?? 0);
    if (!sh) continue;
    const [P, cov, foreign] = sh;
    if (foreign.length) log(`warning ${S.id}: zone ${z.id}: cannot draw as rectangle or L shape (foreign boxes ${foreign.join(' ')}). Move boxes to other columns or rows`);
    zones.push({ ...z, _poly: [P], _cov: cov });
  }
  const ZP = new Map(zones.map((z) => [z.id, z._poly as Pt[][]]));
  const allZ = [...ZP.values()].flat();
  // room for a line to pass beside an opened box, not on its border
  const rims = zones.filter((z) => z._exp || (tidy && zones.some((y) => y._exp))).flatMap((z) => z._poly as Pt[][]);
  const lines = (d: 0 | 1) => [...allZ.flatMap((P) => P.map((p) => p[d])), ...rims.flatMap((P) => P.flatMap((p) => [p[d] - 12, p[d] + 12]))];
  const R = new Router(S, L, lines(0), lines(1), zones, !!tidy);
  const zonePts = (zid: string, into: boolean): [Pt, unknown][] => {
    const out: [Pt, unknown][] = [];
    for (const P of ZP.get(zid) ?? []) {
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length];
        if (a[1] === b[1]) {
          const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
          const below = pip(P, [(lo + hi) / 2, a[1] + 3]);
          for (const x of R.xs) if (lo + 20 < x && x < hi - 20) out.push([[x, a[1]], into ? (below ? [2] : [3]) : below ? 't' : 'b']);
        } else {
          const lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
          const right = pip(P, [a[0] + 3, (lo + hi) / 2]);
          for (const y of R.ys) if (lo + 20 < y && y < hi - 20) out.push([[a[0], y], into ? (right ? [0] : [1]) : right ? 'l' : 'r']);
        }
      }
    }
    return out;
  };
  const E = S.edges;
  const est = (e: DgEdge, k: number) => {
    if (e.t.includes('~')) return 9e6;
    if ((e.f + e.t).includes('@')) return 8e6;
    const a = N.get(e.f) as DgNode, b = N.get(e.t) as DgNode;
    let v = Math.abs(NX(a) - NX(b)) + Math.abs(NY(a) - NY(b));
    if (NX(b) < NX(a) - 20 && !(NY(a) === NY(b) && R.onward(k))) v += 4000;
    if (e.via) v += 8000;
    if (e.prio) v = Number(e.prio);
    return v;
  };
  const order = E.map((_, k) => [est(E[k], k), k] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[1]);
  let res = new Map<number, RouteRes | null>();
  const doEdge = (k: number) => {
    const e = E[k];
    if (e.d) { res.set(k, { pts: pathPts(e.d as string) }); return; }
    if (e.f === e.t) {
      const n = N.get(e.f) as DgNode, g = L.G.get(e.f) as Geo;
      const ix = NX(n) - g.w / 2, iy = NY(n) - g.h / 2;
      if (g.rowY) { // a table that refers to itself: a loop on its right side, inside the clear strip
        const x = NX(n) + g.w / 2, a = NY(n) + (g.rowY[e._fr ?? 0] ?? -g.h / 2 + 10), b = NY(n) + (g.rowY[e._tr ?? g.rowY.length - 1] ?? g.h / 2 - 10);
        res.set(k, { pts: [[x, a], [x + TABLE.clear - 2, a], [x + TABLE.clear - 2, b], [x, b]] });
        return;
      }
      res.set(k, { pts: [[NX(n) - 12, iy - 10], [NX(n) - 12, iy - 34], [ix - 36, iy - 34], [ix - 36, NY(n) - 8], [ix - 10, NY(n) - 8]] });
      return;
    }
    let to: [Pt, number[]][] | null = null, fr: [Pt, Side][] | null = null;
    if (e.t.startsWith('@')) to = zonePts(e.t.slice(1), true) as [Pt, number[]][];
    if (e.f.startsWith('@')) fr = zonePts(e.f.slice(1), false) as [Pt, Side][];
    if (e.t.includes('~')) {
      const [a, b] = e.t.split('~');
      const tk = E.findIndex((x) => x.f === a && x.t === b);
      const P = (res.get(tk) as RouteRes).pts;
      to = [];
      for (let q = 0; q + 1 < P.length; q++) {
        const p = P[q], qq = P[q + 1];
        if (p[1] === qq[1]) {
          const lo = Math.min(p[0], qq[0]), hi = Math.max(p[0], qq[0]);
          for (const x of R.xs) if (lo + 18 < x && x < hi - 18) to.push([[x, p[1]], [2, 3]]);
        } else {
          const lo = Math.min(p[1], qq[1]), hi = Math.max(p[1], qq[1]);
          for (const y of R.ys) if (lo + 18 < y && y < hi - 18) to.push([[p[0], y], [0, 1]]);
        }
      }
      // the target line is too short for a grid point away from its ends: use the grid point nearest the middle
      // of its longest piece (the Python reference fails here, so this does not touch parity)
      if (!to.length && P.length > 1) {
        let q = 0;
        for (let i = 1; i + 1 < P.length; i++) if (Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) > Math.hypot(P[q + 1][0] - P[q][0], P[q + 1][1] - P[q][1])) q = i;
        const p = P[q], qq = P[q + 1], near = (a: number[], v: number) => a.reduce((b, c) => (Math.abs(c - v) < Math.abs(b - v) ? c : b), a[0]);
        if (p[1] === qq[1]) to.push([[near(R.xs, (p[0] + qq[0]) / 2), p[1]], [2, 3]]);
        else to.push([[p[0], near(R.ys, (p[1] + qq[1]) / 2)], [0, 1]]);
      }
    }
    const r = R.route(k, e, N, to, fr);
    if (!r) { log(`warning ${S.id}: no route ${e.f} -> ${e.t}`); res.set(k, null); return; }
    res.set(k, r);
    R.mark(k, r.pts);
  };
  const unmark = (k: number) => {
    const r = res.get(k);
    if (r && r.cost !== undefined) R.mark(k, r.pts, false);
  };
  for (const k of order) { doEdge(k); fixPorts(R, E, res, k); }
  let best: [number, Map<number, RouteRes | null>] | null = null;
  const total = (cr: Map<number, number>) => Math.floor(sum([...cr.values()]) / 2);
  for (let it = 0; it < 6; it++) {
    const cr = edgeCrossings(res);
    const tot = total(cr);
    if (best === null || tot < best[0]) best = [tot, new Map([...res].map(([k, v]) => [k, v ? { ...v } : v]))];
    const redo = it < 2 ? order : order.filter((k) => cr.get(k)).map((k, i) => [k, i] as const).sort((a, b) => (cr.get(b[0]) as number) - (cr.get(a[0]) as number) || a[1] - b[1]).map((x) => x[0]);
    for (const k of redo) {
      if (E[k].d || E[k].f === E[k].t) continue;
      unmark(k); dropPorts(R, k);
      doEdge(k); fixPorts(R, E, res, k);
    }
  }
  if (best && total(edgeCrossings(res)) > best[0]) res = best[1];
  const edges: OutEdge[] = [];
  E.forEach((e, k) => {
    const r = res.get(k);
    if (!r) return;
    const o: OutEdge = { _P: r.pts, _f: e.f, _t: e.t };
    for (const x of ['k', 'lb', 'lb2', 'g', 'gt', 'ev', 'anc', 'anim', 'no']) if (e[x]) o[x] = e[x];
    // line=/end= ride along only when written (default right angles and an arrow keep the figure as before)
    if (e.line && e.line !== 'ortho') o.line = e.line;
    if (e.end && e.end !== 'arrow') o.end = e.end;
    if (e.rel) o.rel = e.rel;
    if (e.gp) o.gp = 1;
    for (const x of ['lx', 'ly', 'gx', 'gy', 'rot']) if (e[x] !== undefined && e[x] !== null) o[x] = Number(e[x]);
    edges.push(o);
  });
  placeLabels(S, L, edges, zones, R, tidy);
  // a straight line is drawn from its first to its last point: its label goes to that segment's middle
  E.forEach((e, k) => {
    const o = edges.find((x) => x._f === e.f && x._t === e.t && x._P === res.get(k)?.pts);
    if (!o || o.line !== 'straight' || !o.lb || e.lx !== undefined) return;
    const [a, b] = [o._P[0], o._P[o._P.length - 1]];
    // off the line along its normal on the upper side, far enough that the label's box clears it
    // (a box with half sizes hw · hh reaches hw·|nx| + hh·|ny| along the normal); the baseline sits 5 px under the box middle
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    let nx = -dy / l, ny = dx / l;
    if (ny > 0 || (ny === 0 && nx > 0)) { nx = -nx; ny = -ny; }
    const hw = txw(o.lb, 15) * 0.55, hh = o.lb2 ? 18 : 10, off = hw * Math.abs(nx) + hh * Math.abs(ny) + 4;
    o.lx = Math.round((a[0] + b[0]) / 2 + nx * off); o.ly = Math.round((a[1] + b[1]) / 2 + ny * off + 5); o.anc = 'middle'; delete o.rot;
  });
  const outZ: FigZone[] = [];
  for (const z of zones) {
    (z._poly as Pt[][]).forEach((P, li) => {
      const lab = li === 0 ? z.label : '';
      let d: string;
      if (P.length === 4) {
        const x0 = min(P.map((p) => p[0])), y0 = min(P.map((p) => p[1])), x1 = max(P.map((p) => p[0])), y1 = max(P.map((p) => p[1]));
        d = `M${fmtG(x0)} ${fmtG(y0)}H${fmtG(x1)}V${fmtG(y1)}H${fmtG(x0)}Z`;
      } else d = 'M' + P.map(([x, y]) => `${fmtG(x)} ${fmtG(y)}`).join('L') + 'Z';
      const o: FigZone = { d, label: lab, lx: z.lx ?? P[0][0] + 14, ly: z.ly ?? P[0][1] + 22 };
      if (z.kind) o.kind = z.kind;
      if (z._exp && li === 0) o.exp = z._exp;
      outZ.push(o);
    });
  }
  const regions: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const rg of S.regions) {
    if (rg.members.length) {
      const xs = rg.members.map((m) => NX(N.get(m) as DgNode)), ys = rg.members.map((m) => NY(N.get(m) as DgNode));
      regions[rg.id] = { x: min(xs) - 120, y: min(ys) - 60, w: max(xs) - min(xs) + 240, h: max(ys) - min(ys) + 160 };
    } else {
      const [c0, c1] = rg.cols ? rng(rg.cols, S.cols) : [0, S.cols.length - 1];
      const [r0, r1] = rg.rows ? rng(rg.rows, S.rows) : [0, S.rows.length - 1];
      const cx: [number, number][] = [], ry: [number, number][] = [];
      for (let c = c0; c <= c1; c++) if (L.colx.has(c)) cx.push(L.colx.get(c) as [number, number]);
      for (let r = r0; r <= r1; r++) if (L.rowy.has(r)) ry.push(L.rowy.get(r) as [number, number]);
      const x0 = min(cx.map((a) => a[0])) - 20, x1 = max(cx.map((a) => a[1])) + 20;
      const y0 = min(ry.map((a) => a[0])) - 20, y1 = max(ry.map((a) => a[1])) + 20;
      regions[rg.id] = { x: pyRound(x0), y: pyRound(y0), w: pyRound(x1 - x0), h: pyRound(y1 - y0) };
    }
  }
  const nodes: Record<string, unknown>[] = [];
  for (const n of N.values()) {
    const o: Record<string, unknown> = {};
    for (const x of ['id', 'x', 'y', 'name', 'sub', 'ic', 'lg', 'st', 'tag', 'tl', 'no', 'ev', 'vw', 'own', 'ex', 'dv', 'alt', 'tn']) {
      const v = n[x];
      if (v !== undefined && v !== null && v !== '') o[x] = v;
    }
    if (n.cols) {
      const g = L.G.get(n.id) as Geo;
      o.bw = pyRound(g.w); o.bh = pyRound(g.h); o.tw = (g.tw as number[]).map((v) => pyRound(v, 1)); o.rowY = g.rowY;
      o.cols = n.cols.map((c) => ({ key: keyMark(c), name: c.name, type: typeText(c), ...(c.note ? { note: c.note } : {}) }));
    } else if (S.box === 'row') { const g = L.G.get(n.id) as Geo; o.bw = pyRound(g.w); o.bh = pyRound(g.h); o.iw = g.iw; o.ih = g.ih; }
    nodes.push(o);
  }
  const fig: Figure = {
    id: S.id ?? 'fig', w: pyRound(L.w), h: pyRound(L.h), title: S.title, zones: outZ, nodes,
    edges: edges.map((e) => {
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(e)) if (!k.startsWith('_')) o[k] = v;
      o.d = toD(e._P);
      return o;
    }),
    legend: S.legend, lanes: {},
  };
  if (S.pz) fig.pz = 1;
  if (S.flow) fig.flow = 1;
  if (Object.keys(regions).length) fig.regions = regions;
  if (S.gfs) fig.gfs = S.gfs;
  if (S.style) fig.style = S.style;
  if (S.legendAt && S.legendAt !== 'bottom') fig.lgAt = S.legendAt;
  if (S.box === 'row' || S.box === 'card') fig.box = S.box;
  for (const z of S.zones) if (z.lane) fig.lanes[z.label] = z.members;
  const mt = metrics(N, R, edges);
  const zsegs: Seg[] = [];
  for (const z of zones) for (const P of z._poly ?? []) for (let i = 0; i < P.length; i++) zsegs.push([-1, P[i], P[(i + 1) % P.length]]);
  const esegs: Seg[] = [];
  edges.forEach((e, i) => { for (let q = 0; q + 1 < e._P.length; q++) esegs.push([i, e._P[q], e._P[q + 1]]); });
  const bad = zones.filter((z) => z._lr && (segHits(z._lr as Rect, zsegs) || segHits(z._lr as Rect, esegs)));
  mt.zone_label_on_line = bad.length;
  if (bad.length && top === null) {
    const T = new Map<string, number>();
    const topRow = new Map(zones.map((z) => [z.id, min(z.members.filter((m) => L.R.has(m)).map((m) => L.R.get(m) as number))]));
    for (const z of bad) {
      for (const y of zones) {
        const sub = isProperSubset(new Set(z.members), new Set(y.members));
        if ((y === z || sub) && topRow.get(y.id) === topRow.get(z.id)) T.set(y.id, 24);
      }
    }
    return { retry: T };
  }
  if (!tidy) return { figure: fig, metrics: mt, warnings: [] };
  const on = edges.filter((e) => e._lr && segHits(e._lr, zsegs)), gap = new Map<number, number>();
  for (const e of on) {
    const w = (e._lr as Rect)[2] - (e._lr as Rect)[0] + 6;
    // the widest stretch that grows when the columns beside it move apart: from a zone's right border (or the line's
    // start) to a zone's left border (or the line's end)
    let room: [number, number] | null = null;
    for (let q = 0; q + 1 < e._P.length; q++) {
      const a = e._P[q], b = e._P[q + 1];
      if (a[1] !== b[1]) continue;
      const v = stretches(a, b, zsegs);
      const closes = (x: number) => allZ.some((P) => P.some((p, k) => { const u = P[(k + 1) % P.length]; return p[0] === x && u[0] === x && (p[1] - a[1]) * (u[1] - a[1]) < 0 && pip(P, [x - 3, a[1]]); }));
      v.slice(1).forEach((hi, i) => {
        if ((i > 0 && !closes(v[i])) || (i + 2 < v.length && closes(hi))) return;
        if (!room || hi - v[i] > room[0]) room = [hi - v[i], v[i]];
      });
    }
    if (!room) continue;
    const [have, left] = room as [number, number];
    // the first column whose boxes stand right of the stretch's left end; wide enough and still on the border means the
    // names under the boxes or a badge took the place, so it always moves a little
    const c = Math.min(...[...L.C].filter(([k]) => NX(N.get(k) as DgNode) > left).map(([, v]) => v));
    if (Number.isFinite(c) && c > 0) gap.set(c, Math.max(gap.get(c) ?? 0, Math.ceil(Math.max(w - have, 0)) + 20));
  }
  return { figure: fig, metrics: mt, warnings: [], tight: { on: on.length, gap } };
}

/**
 * Lay out a parsed diagram. LOGO maps logo slug -> width/height ratio (unknown slugs fall back to icons).
 * `reference`: exactly the Python reference's figure, without the tidying on top (for the parity test).
 */
export function layout(spec: DgSpec, LOGO: LogoRatios = {}, o: { reference?: boolean } = {}): LayoutResult {
  let msgs: string[] = [];
  const build = (tidy: Tidy) => {
    msgs = [];
    let r = buildOnce(cloneSpec(spec), LOGO, (m) => msgs.push(m), null, tidy);
    if ('retry' in r) { msgs = []; r = buildOnce(cloneSpec(spec), LOGO, (m) => msgs.push(m), r.retry, tidy); }
    if ('retry' in r) throw new Error('layout retry loop');
    return r;
  };
  const gap = new Map<number, number>();
  let D = build(o.reference ? null : { gap });
  // labels on a border: move the columns apart by what is missing, up to four times, and keep what helped
  for (let n = 0, kept = msgs; n < 4 && D.tight?.gap.size; n++) {
    for (const [c, v] of D.tight.gap) gap.set(c, (gap.get(c) ?? 0) + v);
    const next = build({ gap: new Map(gap) });
    const better = (next.tight as Tight).on < D.tight.on && Number(next.metrics.crossings ?? 0) <= Number(D.metrics.crossings ?? 0);
    if (better) { D = next; kept = msgs; } else msgs = kept; // not yet: the next round moves them further
  }
  delete D.tight;
  D.warnings = msgs;
  // icon=<pack>:<name> travels with the figure; unknown icons are warned about and drawn as the server icon
  for (const n of D.figure.nodes as { id: string; ic?: string; lg?: string }[]) {
    if (!n.ic || n.lg) continue;
    const r = resolvePackIcon(n.ic);
    if (r === null) { if (!ICON_NAMES.includes(n.ic)) D.warnings.push(`node ${n.id}: unknown icon ${n.ic}`); continue; }
    if (typeof r === 'string') { D.warnings.push(`node ${n.id}: ${r}`); continue; }
    (D.figure.icons ??= {})[n.ic] = r;
    const c = packCredit(packOf(n.ic) as NonNullable<ReturnType<typeof packOf>>);
    if (!(D.figure.credits ??= []).includes(c)) D.figure.credits.push(c);
  }
  return D;
}
