// draw.io (.drawio / diagrams.net XML) -> .dg. Boxes keep their left-to-right and top-to-bottom order as columns and rows,
// containers (groups, swimlanes) become zones, edges become lines with their label, dash and ends.
// No XML library: mxCell attributes are read with a small tag scanner (the format is flat and machine written).
import type { Imported } from './import.js';

type Attrs = Record<string, string>;
interface Cell { id: string; a: Attrs; geo?: { x: number; y: number; w: number; h: number } }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unxml = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m));

function attrs(tag: string): Attrs {
  const a: Attrs = {};
  for (const m of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) a[m[1]] = unxml(m[2]);
  return a;
}

/** Style string "a=1;b=x;rounded" -> map (bare words map to "1"). */
function style(s = ''): Attrs {
  const o: Attrs = {};
  for (const p of s.split(';')) { if (!p) continue; const i = p.indexOf('='); if (i < 0) o[p] = '1'; else o[p.slice(0, i)] = p.slice(i + 1); }
  return o;
}

/** Label text: HTML labels lose their tags, <br> and <div> start new lines. */
function text(v = ''): string[] {
  const t = unxml(v.replace(/<br\s*\/?>|<\/div>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/\u00a0/g, ' ');
  return t.split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

async function inflate(b64: string): Promise<string> {
  const bin = Uint8Array.from(atob(b64.replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const out = new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw')));
  return decodeURIComponent(await out.text());
}

/** The mxGraphModel XML of the first page (compressed pages are inflated). */
async function model(xml: string, lost: string[]): Promise<string> {
  const pages = [...xml.matchAll(/<diagram\b[^>]*>([\s\S]*?)<\/diagram>/g)];
  if (!pages.length) {
    if (/<mxGraphModel[\s>]/.test(xml)) return xml;
    throw new Error('not a draw.io file (no <diagram> or <mxGraphModel>)');
  }
  if (pages.length > 1) lost.push(`${pages.length} pages: only the first is imported`);
  const body = pages[0][1].trim();
  return body.startsWith('<') ? body : inflate(body);
}

// shapes -> built-in icons (anything else draws as a server)
function icon(st: Attrs, words: string): string {
  const shape = (st.shape ?? '').toLowerCase();
  if (/cylinder|datastore|database/.test(shape) || /\b(db|database|storage|데이터베이스|저장)/i.test(words)) return 'storage';
  if (/actor|person|user/.test(shape) || /\b(user|client|customer|사용자|고객)/i.test(words)) return 'person';
  if (/document|note|card/.test(shape)) return 'file';
  if (/cloud/.test(shape)) return 'deploy';
  if (/queue|topic|kafka|broker|큐|토픽/i.test(words)) return 'topic';
  if (/browser|web|ui|front|화면|웹/i.test(words)) return 'screen';
  if (/gateway|proxy|lb|load balancer|게이트웨이/i.test(words)) return 'gateway';
  return 'server';
}

const ID_OK = /^[\p{L}\p{N}_-]+$/u;
const q = (s: string) => `"${s.replace(/"/g, "'")}"`;

/** Group sorted values into bands: a new band when the gap is over `gap`. Returns the band index per value. */
function bands(vals: number[], gap: number): Map<number, number> {
  const s = [...new Set(vals)].sort((a, b) => a - b), out = new Map<number, number>();
  let k = 0, last = -Infinity;
  for (const v of s) { if (v - last > gap) k++; out.set(v, k - 1); last = v; }
  return out;
}

/** True for draw.io text: an <mxfile> or a bare <mxGraphModel> (optionally after an XML declaration). */
export const isDrawio = (s: string) => /^\s*(?:<\?xml[^>]*>\s*)?<(?:mxfile|mxGraphModel)\b/.test(s);

export async function fromDrawio(xml: string, figId = 'imported'): Promise<Imported> {
  const lost: string[] = [];
  const m = await model(xml, lost);
  const cells: Cell[] = [];
  // tags in order: <object|UserObject label=…> wraps the next <mxCell> (its id and label win); a non-empty
  // <mxCell> holds an <mxGeometry> before its </mxCell>
  let wrap: Attrs | null = null;
  for (const t of m.matchAll(/<(object|UserObject|mxCell)\b([^>]*?)(\/?)>/g)) {
    if (t[1] !== 'mxCell') { wrap = attrs(t[2]); continue; }
    const a = attrs(t[2]);
    if (wrap) { if (wrap.id) a.id = wrap.id; if (wrap.label !== undefined) a.value = wrap.label; wrap = null; }
    let geo: Cell['geo'];
    if (t[3] !== '/') {
      const from = (t.index ?? 0) + t[0].length, end = m.indexOf('</mxCell>', from);
      const g = m.slice(from, end < 0 ? undefined : end).match(/<mxGeometry\b[^>]*>/);
      const ga = g ? attrs(g[0]) : null;
      if (ga && ga.relative !== '1') geo = { x: Number(ga.x ?? 0), y: Number(ga.y ?? 0), w: Number(ga.width ?? 0), h: Number(ga.height ?? 0) };
    }
    cells.push({ id: a.id, a, geo });
  }
  const byId = new Map(cells.map((c) => [c.id, c]));
  const root = new Set(cells.filter((c) => !c.a.parent || !byId.get(c.a.parent)?.a.parent).map((c) => c.id)); // the two root cells (0 and 1)
  const vertices = cells.filter((c) => c.a.vertex === '1' && c.geo);
  const edges = cells.filter((c) => c.a.edge === '1');
  const parentOf = (c: Cell) => c.a.parent;
  // absolute positions (children of groups are relative to them)
  const abs = new Map<string, { x: number; y: number; w: number; h: number }>();
  const absOf = (c: Cell): { x: number; y: number; w: number; h: number } => {
    const hit = abs.get(c.id); if (hit) return hit;
    const p = byId.get(parentOf(c) ?? '');
    const base = p && p.geo && !root.has(p.id) ? absOf(p) : { x: 0, y: 0 };
    const r = { x: base.x + c.geo!.x, y: base.y + c.geo!.y, w: c.geo!.w, h: c.geo!.h };
    abs.set(c.id, r);
    return r;
  };
  // containers: vertices that hold other vertices, or are styled as groups, swimlanes or containers
  const holds = new Set(vertices.map(parentOf).filter((p): p is string => !!p && !root.has(p)));
  const isBox = (c: Cell) => !holds.has(c.id) && !/^(group|swimlane)\b/.test(c.a.style ?? '') && style(c.a.style).container !== '1';
  // free text (text=1 without a stroke) is not a box
  const textOnly = (c: Cell) => { const st = style(c.a.style); return 'text' in st && st.strokeColor !== undefined ? st.strokeColor === 'none' : 'text' in st; };
  const boxes = vertices.filter((c) => isBox(c) && !textOnly(c) && text(c.a.value).length);
  const skipped = vertices.filter((c) => isBox(c) && textOnly(c)).length;
  if (skipped) lost.push(`${skipped} free text labels are not boxes; left out`);
  const unnamed = vertices.filter((c) => isBox(c) && !textOnly(c) && !text(c.a.value).length).length;
  if (unnamed) lost.push(`${unnamed} shapes without text are left out`);
  if (!boxes.length) return { dg: `fig ${figId} "Imported"\n`, lost: [...lost, 'no boxes found'] };

  // ids from the names (letters, digits, - and _), else b1, b2 …
  const ids = new Map<string, string>(), taken = new Set<string>();
  boxes.forEach((c, i) => {
    let s = text(c.a.value)[0].toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 24);
    if (!s || !ID_OK.test(s) || /^\d/.test(s)) s = `b${i + 1}`;
    let id = s; for (let k = 2; taken.has(id); k++) id = `${s}${k}`;
    taken.add(id); ids.set(c.id, id);
  });
  // columns and rows from box centres, bands as wide as half a typical box
  const C = boxes.map((c) => { const r = absOf(c); return { c, cx: r.x + r.w / 2, cy: r.y + r.h / 2 }; });
  const tw = C.map((x) => absOf(x.c).w).sort((a, b) => a - b)[Math.floor(C.length / 2)] || 120;
  const th = C.map((x) => absOf(x.c).h).sort((a, b) => a - b)[Math.floor(C.length / 2)] || 60;
  const colOf = bands(C.map((x) => x.cx), tw * 0.6), rowOf = bands(C.map((x) => x.cy), th * 0.8);
  const nCols = Math.max(...colOf.values()) + 1, nRows = Math.max(...rowOf.values()) + 1;
  const L: string[] = [`fig ${figId} "${(m.match(/<diagram\b[^>]*name="([^"]*)"/)?.[1] ?? xml.match(/<diagram\b[^>]*name="([^"]*)"/)?.[1] ?? 'Imported').replace(/"/g, "'")}"`];
  L.push(`cols ${Array.from({ length: nCols }, (_, i) => `c${i + 1}`).join(' ')}`);
  if (nRows > 1) L.push(`rows ${Array.from({ length: nRows }, (_, i) => `r${i + 1}`).join(' ')}`);
  // zones: containers with at least one box inside (by parent, or by drawn area for loose ones)
  const conts = vertices.filter((c) => !isBox(c));
  const zl: string[] = [];
  const zoneIds = new Set<string>();
  for (const z of conts) {
    const R = absOf(z);
    const inside = C.filter((x) => { let p = byId.get(parentOf(x.c) ?? ''); while (p) { if (p.id === z.id) return true; p = byId.get(parentOf(p) ?? ''); } return x.cx > R.x && x.cx < R.x + R.w && x.cy > R.y && x.cy < R.y + R.h; }).map((x) => ids.get(x.c.id)!);
    if (!inside.length) continue;
    let zid = (text(z.a.value)[0] ?? '').toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 24);
    if (!zid || taken.has(zid) || zoneIds.has(zid) || /^\d/.test(zid)) zid = `z${zoneIds.size + 1}`;
    zoneIds.add(zid);
    zl.push(`zone ${zid} ${q(text(z.a.value)[0] ?? zid)} : ${inside.join(' ')}`);
  }
  if (zl.length) L.push('', ...zl);
  L.push('');
  for (const x of C) {
    const t = text(x.c.a.value), st = style(x.c.a.style);
    const bits = [`node ${ids.get(x.c.id)}`, q(t[0])];
    if (t.length > 1) bits.push(q(t.slice(1).join(' ')));
    bits.push(`col=c${colOf.get(x.cx)! + 1}`);
    if (nRows > 1) bits.push(`row=r${rowOf.get(x.cy)! + 1}`);
    bits.push(`icon=${icon(st, t.join(' '))}`);
    if (st.dashed === '1') bits.push('st=plan');
    L.push(bits.join(' '));
  }
  // lines: ends are boxes (or a box inside a dropped container); labels from the edge or its label children
  const boxOf = (id?: string): string | undefined => { let c = id ? byId.get(id) : undefined; while (c) { if (ids.has(c.id)) return ids.get(c.id); c = byId.get(parentOf(c) ?? ''); } return undefined; };
  const kids = new Map<string, string[]>();
  for (const c of cells) if (c.a.vertex === '1' && c.a.parent && byId.get(c.a.parent)?.a.edge === '1') { const t = text(c.a.value); if (t.length) kids.set(c.a.parent, [...(kids.get(c.a.parent) ?? []), ...t]); }
  const el: string[] = [];
  let loose = 0;
  for (const e of edges) {
    const f = boxOf(e.a.source), t = boxOf(e.a.target);
    if (!f || !t) { loose++; continue; }
    if (f === t) continue;
    const st = style(e.a.style), lb = [...text(e.a.value), ...(kids.get(e.id) ?? [])];
    const bits = [`${f} -> ${t}`];
    if (lb[0]) bits.push(q(lb[0]));
    if (lb[1]) bits.push(q(lb.slice(1).join(' ')));
    if (st.dashed === '1') bits.push('k=ctrl');
    if (st.curved === '1') bits.push('line=curve');
    const start = st.startArrow && st.startArrow !== 'none', end = st.endArrow !== 'none';
    if (start && end) bits.push('end=both');
    else if (!end && !start) bits.push('end=none');
    else if (st.endArrow === 'oval') bits.push('end=dot');
    if (start && !end) { bits[0] = `${t} -> ${f}`; }
    el.push(bits.join(' '));
  }
  if (loose) lost.push(`${loose} lines without a box at both ends are left out`);
  if (el.length) L.push('', ...el);
  lost.push('positions become columns and rows (auto layout); colours, sizes and fonts are not kept');
  return { dg: L.join('\n') + '\n', lost };
}
