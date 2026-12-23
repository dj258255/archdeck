// Text edits for the drawing canvas: every move on the picture becomes a change to the .dg lines, so the text stays
// the one source and the layout stays automatic. Edits touch only the lines they need and keep comments.
import { assignCells, type Figure } from './layout.js';
import { parse, type DgSpec } from './parse.js';

const RE = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TOKEN = /([A-Za-z][\p{L}\p{N}_-]*)=(?:"[^"]*"|\S+)|"[^"]*"|\S+/gu;
const ID_OK = /^[\p{L}\p{N}_-]+$/u;

/** Code part and trailing comment of a line (a # outside quotes after a space). */
function splitComment(line: string): [string, string] {
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') q = !q;
    else if (c === '#' && !q && (i === 0 || /\s/.test(line[i - 1]))) return [line.slice(0, i).replace(/\s+$/, ''), line.slice(i)];
  }
  return [line.replace(/\s+$/, ''), ''];
}

function quote(s: string): string {
  return `"${s.replace(/"/g, "'")}"`;
}

const nodeLine = (lines: string[], id: string) => lines.findIndex((l) => new RegExp(`^\\s*(node|table)\\s+${RE(id)}(\\s|$)`).test(l));
/** Last line of the box at line k: a table's column lines (indented under it) belong to it. */
const boxEnd = (lines: string[], k: number): number => {
  if (!/^\s*table\s/.test(lines[k] ?? '')) return k;
  const at = lines[k].search(/\S/);
  let end = k;
  for (let i = k + 1; i < lines.length; i++) { if (!lines[i].trim()) continue; if (lines[i].search(/\S/) <= at) break; end = i; }
  return end;
};
const isEdge = (l: string) => /^\s*\S+\s+->\s+\S+/.test(splitComment(l)[0]) && !/^\s*(node|table|fig|cols|rows|lane|zone|region|view|legend|space)\s/.test(l);
const edgeEnds = (l: string): [string, string] | null => {
  const m = splitComment(l)[0].match(/^\s*(\S+)\s+->\s+(\S+)/);
  return m ? [m[1], m[2]] : null;
};
const lastIndex = (lines: string[], f: (l: string) => boolean) => { for (let i = lines.length - 1; i >= 0; i--) if (f(lines[i])) return i; return -1; };

/** Rewrite one node line: set or drop key=value pairs, set the lane (@id, null removes), set the name. */
function editNode(line: string, ch: { kv?: Record<string, string | null>; lane?: string | null; name?: string }): string {
  const [code, comment] = splitComment(line);
  const indent = code.match(/^\s*/)?.[0] ?? '';
  const parts = [...code.trim().matchAll(TOKEN)].map((m) => m[0]);
  const out: string[] = [];
  let named = false;
  const done = new Set<string>();
  for (const p of parts) {
    const kv = p.match(/^([A-Za-z][\p{L}\p{N}_-]*)=/u);
    if (kv && ch.kv && kv[1] in ch.kv) {
      const v = ch.kv[kv[1]];
      done.add(kv[1]);
      if (v !== null) out.push(`${kv[1]}=${v}`);
      continue;
    }
    if (p.startsWith('@') && ch.lane !== undefined) {
      if (ch.lane !== null) out.push(`@${ch.lane}`);
      done.add('@');
      continue;
    }
    if (p.startsWith('"') && ch.name !== undefined && !named) {
      out.push(quote(ch.name));
      named = true;
      continue;
    }
    out.push(p);
  }
  if (ch.name !== undefined && !named) out.splice(2, 0, quote(ch.name));
  // a new lane goes after the strings (name, sub), where people write it; new keys go last
  let at = out.length;
  for (let i = 2; i < out.length; i++) if (!out[i].startsWith('"')) { at = i; break; }
  if (ch.lane && !done.has('@')) out.splice(at, 0, `@${ch.lane}`);
  for (const [k, v] of Object.entries(ch.kv ?? {})) if (v !== null && !done.has(k)) out.push(`${k}=${v}`);
  return indent + out.join(' ') + (comment ? ' ' + comment : '');
}

/** Add a name to the cols or rows line (made after the fig line when missing). */
function ensureAxis(lines: string[], kw: 'cols' | 'rows', name: string, base: string[]): void {
  const i = lines.findIndex((l) => new RegExp(`^\\s*${kw}(\\s|$)`).test(l));
  if (i >= 0) {
    const [code, comment] = splitComment(lines[i]);
    const words = code.trim().split(/\s+/).slice(1);
    if (!words.includes(name)) lines[i] = `${code} ${name}` + (comment ? ' ' + comment : '');
    return;
  }
  const f = lines.findIndex((l) => /^\s*fig\s/.test(l));
  const other = lines.findIndex((l) => /^\s*(cols|rows)\s/.test(l));
  const at = other >= 0 ? other + 1 : f + 1;
  lines.splice(at, 0, `${kw} ${[...base.filter((x) => x !== name), name].join(' ')}`);
}

/** Where a box should go: column, row and lane names. `newCol` / `newRow` are names to add to cols / rows. */
export interface Place { col: string; row?: string; lane?: string | null; newCol?: boolean; newRow?: boolean }

/** Put a box in a place (col=, row=, @lane), adding the column or row when it is new. */
export function moveNode(src: string, id: string, p: Place): string {
  const lines = src.split('\n');
  const S = parse(src);
  const k = nodeLine(lines, id);
  if (k < 0) return src;
  const rows = S.rows.length ? S.rows : ['main'];
  if (p.newCol) ensureAxis(lines, 'cols', p.col, S.cols);
  if (p.newRow && p.row) ensureAxis(lines, 'rows', p.row, rows);
  const kv: Record<string, string | null> = { col: p.col, pin: null };
  if (p.row !== undefined) kv.row = p.row === rows[0] && !S.rows.length ? null : p.row;
  const at = nodeLine(lines, id);
  lines[at] = editNode(lines[at], { kv, lane: p.lane === undefined ? undefined : p.lane });
  return lines.join('\n');
}

/** A new id from a stem: the stem itself, else stem2, stem3 … */
export function freeId(S: DgSpec, stem: string): string {
  const base = ID_OK.test(stem) ? stem : 'box';
  if (!S.nodes.has(base)) return base;
  for (let i = 2; ; i++) if (!S.nodes.has(`${base}${i}`)) return `${base}${i}`;
}

/** Add a box line after the last box (or after the header lines). Returns the new text and the box id. */
export function addNode(src: string, n: { name: string; icon?: string; place: Place; id?: string }): { text: string; id: string } {
  const S = parse(src);
  const id = n.id && !S.nodes.has(n.id) && ID_OK.test(n.id) ? n.id : freeId(S, (n.icon ?? 'box').replace(/^.*:/, ''));
  const lines = src.split('\n');
  const rows = S.rows.length ? S.rows : ['main'];
  if (n.place.newCol) ensureAxis(lines, 'cols', n.place.col, S.cols);
  else if (!S.cols.length) ensureAxis(lines, 'cols', n.place.col, []);
  if (n.place.newRow && n.place.row) ensureAxis(lines, 'rows', n.place.row, rows);
  const bits = [`node ${id}`, quote(n.name)];
  if (n.place.lane) bits.push(`@${n.place.lane}`);
  bits.push(`col=${n.place.col}`);
  if (n.place.row && (S.rows.length || n.place.newRow)) bits.push(`row=${n.place.row}`);
  if (n.icon) bits.push(`icon=${n.icon}`);
  let at = boxEnd(lines, lastIndex(lines, (l) => /^\s*(node|table)\s/.test(l)));
  if (at < 0) at = lastIndex(lines, (l) => /^\s*(fig|cols|rows|space|lane|zone|region)\s/.test(l));
  lines.splice(at + 1, 0, bits.join(' '));
  return { text: lines.join('\n'), id };
}

/** Add a line a -> b after the last line (or after the boxes). Nothing changes when it exists or a = b. */
export function addEdge(src: string, f: string, t: string): string {
  if (f === t) return src;
  const lines = src.split('\n');
  if (lines.some((l) => { const e = isEdge(l) && edgeEnds(l); return e && e[0] === f && e[1] === t; })) return src;
  let at = lastIndex(lines, isEdge);
  if (at < 0) {
    at = boxEnd(lines, lastIndex(lines, (l) => /^\s*(node|table)\s/.test(l)));
    if (at >= 0) { lines.splice(at + 1, 0, ''); at += 1; }
  }
  lines.splice(at + 1, 0, `${f} -> ${t}`);
  return lines.join('\n');
}

/** Remove fk= from the columns of `table` that refer to `to`: that is where a relation drawn from a key is written. */
function dropFk(src: string, table: string, to: string): string {
  const lines = src.split('\n'), k = nodeLine(lines, table);
  if (k < 0) return src;
  for (let i = k + 1; i <= boxEnd(lines, k); i++) {
    const [code, comment] = splitComment(lines[i]);
    lines[i] = (code.replace(new RegExp(`\\s+fk=${RE(to)}(\\.\\S+)?(?=\\s|$)`), '') + (comment ? ' ' + comment : ''));
  }
  return lines.join('\n');
}

/** Remove the line a -> b (and lines that hang on it, a~b). */
export function removeEdge(src: string, f: string, t: string): string {
  return dropFk(dropFk(src, f, t), t, f).split('\n').filter((l) => {
    const e = isEdge(l) && edgeEnds(l);
    return !(e && ((e[0] === f && e[1] === t) || e[1] === `${f}~${t}`));
  }).join('\n');
}

/** Remove a box, its lines, and its id from zone and view member lists. */
export function removeNode(src: string, id: string): string {
  const out: string[] = [];
  for (const m of src.matchAll(/^\s*table\s+(\S+)/gm)) src = dropFk(src, m[1], id);
  const all = src.split('\n'), k = nodeLine(all, id);
  if (k >= 0) all.splice(k, boxEnd(all, k) - k + 1);
  for (const l of all) {
    const e = isEdge(l) && edgeEnds(l);
    if (e && (e[0] === id || e[1] === id || e[1].split('~').includes(id))) continue;
    const [code, comment] = splitComment(l);
    const c = code.indexOf(' : ');
    if (c >= 0 && /^\s*(zone|region|view)\s/.test(code)) {
      const mem = code.slice(c + 3).trim().split(/\s+/).filter((m) => m !== id && m !== `-${id}`);
      out.push(`${code.slice(0, c)} : ${mem.join(' ')}`.replace(/\s+$/, '') + (comment ? ' ' + comment : ''));
      continue;
    }
    out.push(l);
  }
  return out.join('\n');
}

/** Change a box's name (its first "string"). */
export function renameNode(src: string, id: string, name: string): string {
  const lines = src.split('\n');
  const k = nodeLine(lines, id);
  if (k < 0) return src;
  lines[k] = editNode(lines[k], { name });
  return lines.join('\n');
}

/** Change or add a box's icon. */
export function setNodeIcon(src: string, id: string, icon: string): string {
  const lines = src.split('\n');
  const k = nodeLine(lines, id);
  if (k < 0 || /^\s*table\s/.test(lines[k])) return src; // a table has no icon
  lines[k] = editNode(lines[k], { kv: { icon, logo: null } });
  return lines.join('\n');
}

/** Box or table `id` opens figure `view` (view=); null takes the link off. */
export function setNodeView(src: string, id: string, view: string | null): string {
  const lines = src.split('\n');
  const k = nodeLine(lines, id);
  if (k < 0) return src;
  lines[k] = editNode(lines[k], { kv: { view } });
  return lines.join('\n');
}

/** What a figure id may look like. */
export const FIGURE_ID = ID_OK;

/** Figure id `from` becomes `to` on the fig and view lines that name it and in every view= that opens it. Text in quotes,
 *  comments and spacing stay as they are. */
export function renameInLines(src: string, from: string, to: string): string {
  return src.split('\n').map((l) => {
    const [code] = splitComment(l), tail = l.slice(code.length);
    const named = new RegExp(`^(\\s*(?:fig|view)\\s+)${RE(from)}(?=\\s|$)`);
    if (named.test(code)) return code.replace(named, (_, head: string) => head + to) + tail;
    if (!/^\s*(node|table)\s/.test(code)) return l;
    return code.replace(TOKEN, (t) => (t === `view=${from}` || t === `view="${from}"` ? `view=${to}` : t)) + tail;
  }).join('\n');
}

// ---- where on the picture ----

type Pt = [number, number];
/** Corner points of a zone outline made of M/H/V/L/Z commands. */
function poly(d: string): Pt[] {
  const P: Pt[] = [];
  let x = 0, y = 0;
  for (const c of d.match(/[MLHVZ][^MLHVZ]*/gi) ?? []) {
    const v = c.slice(1).trim().split(/[ ,]+/).filter(Boolean).map(Number);
    const C = c[0].toUpperCase();
    if (C === 'M' || C === 'L') for (let i = 0; i + 1 < v.length; i += 2) { x = v[i]; y = v[i + 1]; P.push([x, y]); }
    else if (C === 'H') for (const a of v) { x = a; P.push([x, y]); }
    else if (C === 'V') for (const a of v) { y = a; P.push([x, y]); }
  }
  return P;
}
function inside(P: Pt[], x: number, y: number): boolean {
  let o = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) o = !o;
  }
  return o;
}
const median = (a: number[]) => { const s = [...a].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };

/** Centres of the columns and rows on a laid-out picture (empty ones filled in from their neighbours). */
export function gridOf(src: string, fig: Figure): { cols: { name: string; x: number }[]; rows: { name: string; y: number }[]; step: [number, number] } {
  const S = parse(src);
  const { C, R } = assignCells(S);
  const at = new Map((fig.nodes as { id: string; x: number; y: number }[]).map((n) => [n.id, n]));
  const fill = (names: string[], idx: Map<string, number>, key: 'x' | 'y', gap: number) => {
    const v = names.map((_, i) => { const a = [...idx].filter(([id, k]) => k === i && at.has(id)).map(([id]) => (at.get(id) as { x: number; y: number })[key]); return a.length ? median(a) : NaN; });
    const known = v.map((x, i) => [i, x] as const).filter(([, x]) => !Number.isNaN(x));
    if (!known.length) return v.map((_, i) => 80 + i * gap);
    const steps = known.slice(1).map(([i, x], k) => (x - known[k][1]) / (i - known[k][0]));
    const st = steps.length ? median(steps) : gap;
    return v.map((x, i) => {
      if (!Number.isNaN(x)) return x;
      const lo = [...known].reverse().find(([k]) => k < i), hi = known.find(([k]) => k > i);
      if (lo && hi) return lo[1] + ((hi[1] - lo[1]) * (i - lo[0])) / (hi[0] - lo[0]);
      return lo ? lo[1] + st * (i - lo[0]) : (hi as readonly [number, number])[1] - st * ((hi as readonly [number, number])[0] - i);
    });
  };
  const cx = fill(S.cols, C, 'x', 160), ry = fill(S.rows, R, 'y', 150);
  const d = (a: number[], g: number) => (a.length > 1 ? median(a.slice(1).map((x, i) => x - a[i])) : g);
  return { cols: S.cols.map((name, i) => ({ name, x: cx[i] })), rows: S.rows.map((name, i) => ({ name, y: ry[i] })), step: [d(cx, 160), d(ry, 150)] };
}

/** The place under a point of the picture: nearest column and row (a new one past the edges) and the lane around it. */
export function placeAt(src: string, fig: Figure, x: number, y: number): Place {
  const S = parse(src);
  const G = gridOf(src, fig);
  const [sx, sy] = G.step;
  const near = <T extends { [k: string]: unknown }>(list: T[], key: string, v: number) => list.reduce((b, c) => (Math.abs((c[key] as number) - v) < Math.abs((b[key] as number) - v) ? c : b), list[0]);
  let col: string, newCol = false;
  const last = G.cols[G.cols.length - 1];
  if (!G.cols.length) { col = 'c1'; newCol = true; }
  else if (x > last.x + sx * 0.6) { col = nextName(S.cols, 'c'); newCol = true; }
  else col = near(G.cols, 'x', x).name;
  // lane: the lane outline that holds the point (picture zones carry labels, so match on the label)
  let lane: string | null | undefined;
  const lanes = S.zones.filter((z) => z.lane);
  if (lanes.length) {
    // inside one, else the nearest (distance to its outline box)
    const zs = fig.zones.filter((q) => lanes.some((l) => l.label === q.label)).map((q) => ({ q, P: poly(q.d) }));
    const gap = (P: Pt[]) => { const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]); return Math.hypot(Math.max(Math.min(...xs) - x, 0, x - Math.max(...xs)), Math.max(Math.min(...ys) - y, 0, y - Math.max(...ys))); };
    const z = zs.find((o) => inside(o.P, x, y)) ?? zs.reduce<{ q: { label: string }; P: Pt[] } | undefined>((b, o) => (!b || gap(o.P) < gap(b.P) ? o : b), undefined);
    lane = z ? (lanes.find((l) => l.label === z.q.label) as { id: string }).id : lanes[0].id;
  }
  // row: among the rows used in that lane, the nearest; well below the lowest one starts a new row
  const used = lane ? new Set([...S.nodes.values()].filter((n) => n._lane === lane).map((n) => n._row ?? S.rows[0] ?? 'main')) : null;
  const pool = G.rows.filter((r) => !used || used.has(r.name));
  const rows = pool.length ? pool : G.rows;
  let row: string | undefined, newRow = false;
  if (!rows.length) row = undefined;
  else {
    const low = rows.reduce((b, c) => (c.y > b.y ? c : b), rows[0]);
    if (y > low.y + sy * 0.75) {
      const after = G.rows[G.rows.indexOf(low) + 1];
      if (after) row = after.name;
      else { row = nextName(S.rows.length ? S.rows : ['main'], 'r'); newRow = true; }
    } else row = near(rows, 'y', y).name;
  }
  // names the layout made up (colN, main) are not in the text yet
  if (!S.cols.includes(col)) newCol = true;
  if (row && S.rows.length && !S.rows.includes(row)) newRow = true;
  return { col, row, lane, newCol, newRow };
}

function nextName(taken: string[], stem: string): string {
  for (let i = taken.length + 1; ; i++) if (!taken.includes(`${stem}${i}`)) return `${stem}${i}`;
}
