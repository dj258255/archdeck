// .dg → other diagram formats: Mermaid flowchart, D2, PlantUML, draw.io (mxGraph XML).
// Text formats come from the parsed spec and let the target tool lay the boxes out again; draw.io keeps our layout
// (box centres and line bends). What a format cannot hold is listed in `lost`, so the editor can say so.
import { type DgColumn, DgSpec, DgNode, DgZone } from './parse.js';
import { strings } from '../deck/l10n.js';
import { Figure, keyMark, typeText } from './layout.js';

export type ConvertFormat = 'mermaid' | 'd2' | 'plantuml' | 'drawio' | 'excalidraw';
export interface Converted { text: string; ext: string; lost: string[] }

/** Line colours and dashes of the light theme (styles.css .fe.*). */
export const LINE_STYLE: Record<string, { color: string; dash: boolean }> = {
  data: { color: '#0c8599', dash: false }, sync: { color: '#e8590c', dash: false }, evt: { color: '#1c6fc4', dash: true },
  ctrl: { color: '#4b5a6e', dash: true }, met: { color: '#5a5f66', dash: true }, dlq: { color: '#e03131', dash: true }, rule: { color: '#e8590c', dash: true },
};
const lineOf = (k: unknown) => LINE_STYLE[String(k ?? 'data')] ?? LINE_STYLE.data;

interface Group { id: string; label: string; kind: string; members: string[]; children: Group[] }

/** Lanes, with each zone nested in the lane that holds all its boxes (else at top level). A box sits in one group only. */
function groups(S: DgSpec, lost: string[]): { top: Group[]; free: string[] } {
  const owner = new Map<string, Group>();
  const mk = (z: DgZone): Group => ({ id: z.id, label: z.label, kind: z.kind, members: [], children: [] });
  const lanes = S.zones.filter((z) => z.lane).map((z) => [z, mk(z)] as const);
  const top: Group[] = lanes.map(([, g]) => g);
  for (const [z, g] of lanes) for (const m of z.members) owner.set(m, g);
  for (const z of S.zones.filter((x) => !x.lane)) {
    const g = mk(z);
    const parents = new Set(z.members.map((m) => owner.get(m)));
    const parent = parents.size === 1 ? [...parents][0] : undefined;
    if (parent) parent.children.push(g);
    else top.push(g);
    for (const m of z.members) {
      const o = owner.get(m);
      if (o && o !== parent && !lanes.some(([, l]) => l === o)) { lost.push(`box ${m} is in zones ${o.id} and ${z.id}; kept in ${o.id}`); continue; }
      owner.set(m, g);
    }
  }
  for (const [m, g] of owner) g.members.push(m);
  const free = [...S.nodes.keys()].filter((id) => !owner.has(id));
  // keep the order boxes were written in
  const order = new Map([...S.nodes.keys()].map((id, k) => [id, k]));
  const sort = (gs: Group[]) => gs.forEach((g) => { g.members.sort((a, b) => order.get(a)! - order.get(b)!); sort(g.children); });
  sort(top);
  return { top, free };
}

function commonLost(S: DgSpec, lost: string[], fmt: string) {
  if (S.cols.length || S.rows.length) lost.push(`${fmt} lays boxes out itself: cols, rows and pin are not kept`);
  if ([...S.nodes.values()].some((n) => n.ic || n.lg)) lost.push('icons and logos are not kept');
  if ([...S.nodes.values()].some((n) => n.vw)) lost.push('drill-down (view=) is not kept');
  if (S.views.length) lost.push(`views (${S.views.map((v) => v.id).join(' ')}) are not exported; export each view on its own`);
  if (S.edges.some((e) => e.line && e.line !== 'ortho')) lost.push(`${fmt} routes lines itself: line= shapes are not kept`);
}

const label = (n: DgNode, nl: string) => n.cols ? [n.name !== n.id ? `${n.id} (${n.name})` : n.id, ...n.cols.map(colText)].join(nl) : [n.no ? `${n.no}. ${n.name}` : n.name, n.sub, n.ex, n.own].filter(Boolean).join(nl);
const isSafe = (s: string) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s);
/** Stable ASCII ids for formats that need them (dg ids may be any non-space text). */
function idMap(S: DgSpec): (id: string) => string {
  const m = new Map<string, string>();
  let k = 0;
  const all = [...S.nodes.keys(), ...S.zones.map((z) => z.id)];
  for (const id of all) if (!m.has(id)) m.set(id, isSafe(id) && !['end', 'subgraph', 'graph', 'style', 'class', 'direction'].includes(id) ? id : `n${++k}_`);
  return (id) => m.get(id) ?? id;
}

/** Edges as [from, to, edge] with @zone ends resolved to group ids; edges ending on another edge are dropped. */
function edgeList(S: DgSpec, lost: string[]) {
  const out: { f: string; t: string; lb: string; k: string; end?: string }[] = [];
  for (const e of S.edges) {
    if (e.t.includes('~')) { lost.push(`line ${e.f} -> ${e.t} ends on another line; left out`); continue; }
    out.push({ f: e.f.replace(/^@/, ''), t: e.t.replace(/^@/, ''), lb: [e.lb, e.lb2].filter(Boolean).join(' / '), k: String(e.k ?? 'data'), ...(e.end ? { end: String(e.end) } : {}) });
  }
  return out;
}

const q = (s: string) => s.replace(/"/g, '#quot;');

// ---- tables (ERD) ----
const isER = (S: DgSpec) => S.nodes.size > 0 && [...S.nodes.values()].every((n) => n.cols);
/** Crow's foot in text, read from the box on that side (Mermaid and PlantUML share it). */
const FOOT: Record<string, [string, string]> = { one: ['||', '||'], opt: ['|o', 'o|'], many: ['}|', '|{'], many0: ['}o', 'o{'] };
const foot = (rel: unknown) => { const [a, b] = String(rel ?? 'one:one').split(':'); return `${FOOT[a][0]}--${FOOT[b][1]}`; };
const colText = (c: DgColumn) => [c.name, typeText(c), keyMark(c)].filter(Boolean).join('  ');
const relations = (S: DgSpec) => S.edges.filter((e) => !(e.f + e.t).match(/[@~]/));

function mermaidER(S: DgSpec): Converted {
  const lost: string[] = [], id = idMap(S);
  const L = [`---\ntitle: ${JSON.stringify(S.title.replace(/\n/g, ' ') || S.id)}\n---`, 'erDiagram'];
  for (const n of S.nodes.values()) {
    L.push(`  ${id(n.id)}${n.name !== n.id ? `["${q(`${n.id} (${n.name})`)}"]` : ''} {`);
    // attribute types and names hold letters, digits, _ - ( ) [ ] , only (the comma: tried on 11.17 and 13.0)
    for (const c of n.cols!) L.push(`    ${(c.type || 'unknown').replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_(),[\]-]/gu, '_')} ${c.name.replace(/[^\p{L}\p{N}_-]/gu, '_')}${keyMark(c) ? ` ${keyMark(c).split(' ').join(', ')}` : ''}${c.note || c.null ? ` "${q([c.null && 'null', c.note].filter(Boolean).join(', '))}"` : ''}`);
    L.push('  }');
  }
  for (const e of relations(S)) L.push(`  ${id(e.f)} ${foot(e.rel)} ${id(e.t)} : "${q(e.lb ?? '')}"`);
  if (S.zones.length) lost.push('zones are not kept');
  commonLost(S, lost, 'Mermaid');
  return { text: L.join('\n') + '\n', ext: 'mmd', lost };
}

function d2ER(S: DgSpec): Converted {
  const lost: string[] = [];
  const key = (s: string) => (/^[\p{L}\p{N}_]+$/u.test(s) ? s : JSON.stringify(s));
  // sql_table, primary_key: every D2 reads these; the hyphen spellings need 0.10.1 and take over in 1.0
  const arrow: Record<string, string> = { one: 'cf-one-required', opt: 'cf-one', many: 'cf-many-required', many0: 'cf-many' };
  const L = [`# ${S.title.replace(/\n/g, ' ')}`, 'direction: right', ''];
  for (const n of S.nodes.values()) {
    L.push(`${key(n.id)}: {`, '  shape: sql_table');
    for (const c of n.cols!) {
      const k = [c.pk && 'primary_key', c.fk !== undefined && 'foreign_key', c.uk && 'unique'].filter(Boolean);
      L.push(`  ${key(c.name)}: ${JSON.stringify(typeText(c))}${k.length ? ` {constraint: ${k.length > 1 ? `[${k.join('; ')}]` : k[0]}}` : ''}`);
    }
    L.push('}');
  }
  L.push('');
  for (const e of relations(S)) {
    const [a, b] = String(e.rel ?? 'one:one').split(':');
    const end = (t: string, row?: number) => `${key(t)}${row === undefined ? '' : `.${key(S.nodes.get(t)!.cols![row].name)}`}`;
    L.push(`${end(e.f, e._fr)} <-> ${end(e.t, e._tr)}${e.lb ? `: ${JSON.stringify(e.lb)}` : ''} {source-arrowhead.shape: ${arrow[a]}; target-arrowhead.shape: ${arrow[b]}}`);
  }
  if ([...S.nodes.values()].some((n) => n.name !== n.id || n.cols!.some((c) => c.note))) lost.push('table names in words and column notes are not kept');
  if (S.zones.length) lost.push('zones are not kept');
  commonLost(S, lost, 'D2');
  return { text: L.join('\n') + '\n', ext: 'd2', lost };
}

function plantER(S: DgSpec): Converted {
  const lost: string[] = [], id = idMap(S);
  const L = ['@startuml', `title ${pu(S.title || S.id || '')}`, 'hide circle', 'skinparam linetype ortho', 'skinparam defaultFontName Pretendard'];
  for (const n of S.nodes.values()) {
    const row = (c: DgColumn) => `  ${c.null ? '' : '* '}${c.name} : ${pu(c.type)}${keyMark(c) ? ` <<${keyMark(c).replace(' ', ', ')}>>` : ''}${c.note ? ` ${pu(c.note)}` : ''}`;
    const pk = n.cols!.filter((c) => c.pk), rest = n.cols!.filter((c) => !c.pk);
    L.push(`entity "${pu(n.name !== n.id ? `${n.id} (${n.name})` : n.id)}" as ${id(n.id)} {`, ...pk.map(row), ...(pk.length ? ['  --'] : []), ...rest.map(row), '}');
  }
  for (const e of relations(S)) L.push(`${id(e.f)} ${foot(e.rel)} ${id(e.t)}${e.lb ? ` : ${pu(e.lb)}` : ''}`);
  L.push('@enduml');
  if (S.zones.length) lost.push('zones are not kept');
  commonLost(S, lost, 'PlantUML');
  return { text: L.join('\n') + '\n', ext: 'puml', lost };
}

export function toMermaid(S: DgSpec): Converted {
  if (isER(S)) return mermaidER(S);
  const lost: string[] = [];
  const id = idMap(S);
  const { top, free } = groups(S, lost);
  const L: string[] = [`---\ntitle: ${JSON.stringify(S.title.replace(/\n/g, ' ') || S.id)}\n---`, 'flowchart LR'];
  const node = (n: DgNode, ind: string) => {
    L.push(`${ind}${id(n.id)}["${q(label(n, '<br/>'))}"]`);
    if (n.st === 'plan' || n.st === 'skel') L.push(`${ind}class ${id(n.id)} plan`);
    if (n.st === 'dim') L.push(`${ind}class ${id(n.id)} dim`);
  };
  const group = (g: Group, ind: string) => {
    L.push(`${ind}subgraph ${id(g.id)}["${q(g.label)}"]`);
    L.push(`${ind}  direction LR`);
    for (const m of g.members) node(S.nodes.get(m)!, ind + '  ');
    for (const c of g.children) group(c, ind + '  ');
    L.push(`${ind}end`);
    if (g.kind === 'ours') L.push(`${ind}style ${id(g.id)} fill:#e8f1fb,stroke:#1c6fc4`);
  };
  for (const m of free) node(S.nodes.get(m)!, '  ');
  for (const g of top) group(g, '  ');
  const E = edgeList(S, lost);
  E.forEach((e) => {
    const s = lineOf(e.k);
    // end=: none -> plain link, both -> arrows at both ends, dot -> circle end
    const [b, h] = e.k === 'sync' ? ['==', '>'] : s.dash ? ['-.-', '>'] : ['--', '>'];
    const head = e.end === 'none' ? '' : e.end === 'dot' ? 'o' : h;
    const arrow = (e.end === 'both' ? '<' : '') + (e.end === 'none' ? (e.k === 'sync' ? '===' : s.dash ? '-.-' : '---') : b + head);
    L.push(`  ${id(e.f)} ${arrow}${e.lb ? `|"${q(e.lb)}"|` : ''} ${id(e.t)}`);
  });
  E.forEach((e, k) => L.push(`  linkStyle ${k} stroke:${lineOf(e.k).color}${lineOf(e.k).dash ? ',stroke-dasharray:6 4' : ''}`));
  L.push('  classDef plan stroke-dasharray:5 5', '  classDef dim opacity:0.45');
  commonLost(S, lost, 'Mermaid');
  return { text: L.join('\n') + '\n', ext: 'mmd', lost };
}

const d2s = (s: string) => JSON.stringify(s);

export function toD2(S: DgSpec): Converted {
  if (isER(S)) return d2ER(S);
  const lost: string[] = [];
  const { top, free } = groups(S, lost);
  const path = new Map<string, string>();
  const key = (s: string) => (/^[\p{L}\p{N}_-]+$/u.test(s) ? s : d2s(s));
  const L: string[] = [`# ${S.title.replace(/\n/g, ' ')}`, 'direction: right', ''];
  const node = (n: DgNode, pre: string, ind: string) => {
    path.set(n.id, pre + key(n.id));
    const st: string[] = [];
    if (n.st === 'plan' || n.st === 'skel') st.push('style.stroke-dash: 4');
    if (n.st === 'dim') st.push('style.opacity: 0.45');
    L.push(`${ind}${key(n.id)}: ${d2s(label(n, '\n'))}${st.length ? ` {${st.join('; ')}}` : ''}`);
  };
  const group = (g: Group, pre: string, ind: string) => {
    path.set(g.id, pre + key(g.id));
    L.push(`${ind}${key(g.id)}: ${d2s(g.label)} {`);
    if (g.kind === 'ours') L.push(`${ind}  style.fill: "#e8f1fb"`, `${ind}  style.stroke: "#1c6fc4"`);
    for (const m of g.members) node(S.nodes.get(m)!, pre + key(g.id) + '.', ind + '  ');
    for (const c of g.children) group(c, pre + key(g.id) + '.', ind + '  ');
    L.push(`${ind}}`);
  };
  for (const m of free) node(S.nodes.get(m)!, '', '');
  for (const g of top) group(g, '', '');
  L.push('');
  for (const e of edgeList(S, lost)) {
    const s = lineOf(e.k);
    const st = [`style.stroke: "${s.color}"`, ...(s.dash ? ['style.stroke-dash: 4'] : []), ...(e.k === 'sync' ? ['style.stroke-width: 3'] : [])];
    if (e.end === 'dot') st.push('target-arrowhead.shape: circle');
    const op = e.end === 'none' ? '--' : e.end === 'both' ? '<->' : '->';
    L.push(`${path.get(e.f)} ${op} ${path.get(e.t)}${e.lb ? `: ${d2s(e.lb)}` : ''} {${st.join('; ')}}`);
  }
  commonLost(S, lost, 'D2');
  return { text: L.join('\n') + '\n', ext: 'd2', lost };
}

const pu = (s: string) => s.replace(/"/g, "'").replace(/\n/g, '\\n');

export function toPlantUML(S: DgSpec): Converted {
  if (isER(S)) return plantER(S);
  const lost: string[] = [];
  const id = idMap(S);
  const { top, free } = groups(S, lost);
  const L: string[] = ['@startuml', `title ${pu(S.title || S.id || '')}`, 'left to right direction', 'skinparam componentStyle rectangle', 'skinparam defaultFontName Pretendard'];
  const node = (n: DgNode, ind: string) => {
    const st = n.st === 'plan' || n.st === 'skel' ? ' #line.dashed' : n.st === 'dim' ? ' #line:gray;text:gray' : '';
    L.push(`${ind}component "${pu(label(n, '\n'))}" as ${id(n.id)}${st}`);
  };
  const group = (g: Group, ind: string) => {
    L.push(`${ind}rectangle "${pu(g.label)}" as ${id(g.id)}${g.kind === 'ours' ? ' #E8F1FB' : ''} {`);
    for (const m of g.members) node(S.nodes.get(m)!, ind + '  ');
    for (const c of g.children) group(c, ind + '  ');
    L.push(`${ind}}`);
  };
  for (const m of free) node(S.nodes.get(m)!, '');
  for (const g of top) group(g, '');
  for (const e of edgeList(S, lost)) {
    const s = lineOf(e.k);
    L.push(`${id(e.f)} ${e.end === 'both' ? '<' : ''}-[${s.color}${s.dash ? ',dashed' : e.k === 'sync' ? ',bold' : ''}]-${e.end === 'none' ? '' : e.end === 'dot' ? 'o' : '>'} ${id(e.t)}${e.lb ? ` : ${pu(e.lb)}` : ''}`);
  }
  L.push('@enduml');
  commonLost(S, lost, 'PlantUML');
  return { text: L.join('\n') + '\n', ext: 'puml', lost };
}

const xa = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#xa;');

/** Points of an SVG path made of M, L, H, V, Z commands (the router only writes those). */
function pts(d: string): [number, number][] {
  const P: [number, number][] = [];
  let x = 0, y = 0;
  for (const m of d.matchAll(/([MLHVZ])\s*([-\d.\s,]*)/gi)) {
    const v = m[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
    const c = m[1].toUpperCase();
    if (c === 'H') for (const a of v) P.push([(x = a), y]);
    else if (c === 'V') for (const a of v) P.push([x, (y = a)]);
    else if (c !== 'Z') for (let i = 0; i + 1 < v.length; i += 2) P.push([(x = v[i]), (y = v[i + 1])]);
  }
  return P;
}

const REL_LINE = { color: '#5A5F66', dash: false };
const ERA: Record<string, string> = { one: 'ERmandOne', opt: 'ERzeroToOne', many: 'ERmany', many0: 'ERzeroToMany' };
/** Distance from a point to a shape: to its middle, or for tables (which have a size) to their border. */
const away = (a: { x: number; y: number; w?: number; h?: number }, p: [number, number]) =>
  a.h === undefined ? Math.hypot(a.x - p[0], a.y - p[1]) : Math.hypot(Math.max(0, Math.abs(a.x - p[0]) - a.w! / 2), Math.max(0, Math.abs(a.y - p[1]) - a.h / 2));

/** draw.io file with our layout: boxes at their centres, zones as their bounding boxes, lines with their bends. */
export function toDrawio(S: DgSpec, F: Figure): Converted {
  const lost: string[] = [];
  const cells: string[] = ['<mxCell id="0"/>', '<mxCell id="1" parent="0"/>'];
  let k = 0;
  // the deck packs boxes tighter than draw.io's 12px text needs: spread the layout and size each box to its words
  const K = 1.5, bh = 60;
  const sc = (P: [number, number][]) => P.map(([x, y]) => [Math.round(x * K * 10) / 10, Math.round(y * K * 10) / 10] as [number, number]);
  const zoneNames: { x: number; y: number; w: number }[] = [];
  F.zones.forEach((z) => {
    const P = sc(pts(z.d));
    if (!P.length) return;
    if (P.length > 5) lost.push(`zone ${z.label} is not a rectangle; drawn as its bounding box`);
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
    const ours = z.kind === 'ours';
    // nested zones share a corner: push the inner name right of the names already there
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = [...z.label].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 12.5 : 7.2), 0);
    let lx = x0 + 8;
    for (const o of zoneNames) if (lx < o.x + o.w + 8 && o.x < lx + w && Math.abs(y0 - o.y) < 16) lx = o.x + o.w + 12;
    zoneNames.push({ x: lx, y: y0, w });
    cells.push(`<mxCell id="z${++k}" value="${xa(z.label)}" style="rounded=0;whiteSpace=wrap;html=1;verticalAlign=top;align=left;spacingLeft=${Math.round(lx - x0)};fillColor=none;strokeColor=${ours ? '#1C6FC4' : '#ADB5BD'};fontColor=#5A5F66;" vertex="1" parent="1"><mxGeometry x="${Math.min(...xs)}" y="${Math.min(...ys)}" width="${Math.max(...xs) - Math.min(...xs)}" height="${Math.max(...ys) - Math.min(...ys)}" as="geometry"/></mxCell>`);
  });
  const at: { id: string; x: number; y: number; w?: number; h?: number }[] = [];
  for (const n0 of F.nodes as (DgNode & { x: number; y: number })[]) {
    const n = { ...n0, x: n0.x * K, y: n0.y * K };
    const tb = S.nodes.get(n0.id)?.cols;
    if (tb) { // a table keeps its size: header and one line per column
      const cid = `b${++k}`, w = Math.round((n0.bw as number) * K), h = Math.round((n0.bh as number) * K);
      at.push({ id: cid, x: n.x, y: n.y, w, h });
      cells.push(`<mxCell id="${cid}" value="${xa(n.name !== n.id ? `${n.id} (${n.name})` : n.id)}" tooltip="${xa(n.id)}" style="swimlane;startSize=${Math.round(34 * K)};html=0;align=left;spacingLeft=16;fontSize=20;fillColor=#FFFFFF;swimlaneFillColor=#FFFFFF;strokeColor=#5A5F66;" vertex="1" parent="1"><mxGeometry x="${Math.round(n.x - w / 2)}" y="${Math.round(n.y - h / 2)}" width="${w}" height="${h}" as="geometry"/></mxCell>`);
      tb.forEach((c, r) => cells.push(`<mxCell id="${cid}c${r}" value="${xa(colText(c))}" style="text;html=0;align=left;verticalAlign=middle;spacingLeft=16;fontSize=17;strokeColor=none;fillColor=none;" vertex="1" parent="${cid}"><mxGeometry y="${Math.round((34 + r * 25) * K)}" width="${w}" height="${Math.round(25 * K)}" as="geometry"/></mxCell>`));
      continue;
    }
    const longest = Math.max(...[`${n.no ? `${n.no}. ` : ''}${n.name}`, n.sub ?? ''].map((l) => [...l].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 12.5 : 7.2), 0)));
    const bw = Math.min(200, Math.max(100, Math.round(longest + 24)));
    const cid = `b${++k}`;
    at.push({ id: cid, x: n.x, y: n.y });
    const dash = n.st === 'plan' || n.st === 'skel' ? 'dashed=1;' : n.st === 'dim' ? 'opacity=45;' : '';
    cells.push(`<mxCell id="${cid}" value="${xa(n.no ? `${n.no}. ${n.name}` : n.name)}${n.sub ? '&#xa;' + xa(n.sub) : ''}" tooltip="${xa(n.id)}" style="rounded=1;whiteSpace=wrap;html=0;fillColor=#FFFFFF;strokeColor=#9AA1A8;${dash}" vertex="1" parent="1"><mxGeometry x="${Math.round(n.x - bw / 2)}" y="${Math.round(n.y - bh / 2)}" width="${bw}" height="${bh}" as="geometry"/></mxCell>`);
  }
  const near = (p: [number, number]) => {
    let best: { id: string; d: number } | null = null;
    for (const a of at) { const d = away(a, p); if (d < 110 * K && (!best || d < best.d)) best = { id: a.id, d }; }
    return best?.id;
  };
  for (const e of F.edges as { d: string; k?: string; lb?: string; lb2?: string; line?: string; end?: string; rel?: string }[]) {
    const P = sc(pts(e.d));
    if (P.length < 2) continue;
    const s = e.rel && !e.k ? REL_LINE : lineOf(e.k), src = near(P[0]), tgt = near(P[P.length - 1]);
    const lb = [e.lb, e.lb2].filter(Boolean).join('\n');
    const way = e.line === 'straight' ? '' : P.slice(1, -1).map((p) => `<mxPoint x="${p[0]}" y="${p[1]}"/>`).join('');
    const shape = e.line === 'straight' ? 'edgeStyle=none;' : e.line === 'curve' ? 'edgeStyle=orthogonalEdgeStyle;curved=1;' : 'edgeStyle=orthogonalEdgeStyle;rounded=1;';
    const ends = e.rel ? ((r: string[]) => `startArrow=${ERA[r[0]]};endArrow=${ERA[r[1]]};startSize=14;endSize=14;startFill=0;endFill=0;`)(e.rel.split(':')) : e.end === 'none' ? 'endArrow=none;' : e.end === 'dot' ? 'endArrow=oval;endFill=1;' : e.end === 'both' ? 'startArrow=open;endArrow=open;' : 'endArrow=open;';
    cells.push(`<mxCell id="e${++k}" value="${xa(lb)}" style="${shape}html=0;strokeColor=${s.color};fontColor=${s.color};${s.dash ? 'dashed=1;' : ''}${e.k === 'sync' ? 'strokeWidth=2;' : ''}${ends}" edge="1" parent="1"${src ? ` source="${src}"` : ''}${tgt ? ` target="${tgt}"` : ''}><mxGeometry relative="1" as="geometry"><mxPoint x="${P[0][0]}" y="${P[0][1]}" as="sourcePoint"/><mxPoint x="${P[P.length - 1][0]}" y="${P[P.length - 1][1]}" as="targetPoint"/>${way ? `<Array as="points">${way}</Array>` : ''}</mxGeometry></mxCell>`);
  }
  if ([...S.nodes.values()].some((n) => n.ic || n.lg)) lost.push('icons and logos are not kept (boxes are plain rectangles)');
  if ([...S.nodes.values()].some((n) => n.vw)) lost.push('drill-down (view=) is not kept');
  const name = xa(S.title || S.id || 'diagram');
  const text = `<mxfile host="archdeck"><diagram id="${xa(F.id)}" name="${name}"><mxGraphModel dx="${Math.round(F.w * K)}" dy="${Math.round(F.h * K)}" grid="0" page="0" pageWidth="${Math.round(F.w * K)}" pageHeight="${Math.round(F.h * K)}"><root>${cells.join('')}</root></mxGraphModel></diagram></mxfile>\n`;
  return { text, ext: 'drawio', lost };
}

const EXA: Record<string, string> = { one: 'crowfoot_one', opt: 'crowfoot_one', many: 'crowfoot_many', many0: 'crowfoot_many' };

/** Excalidraw scene with our layout: boxes, zones and routed lines (bends kept), hand-drawn look, labels bound to their shapes. */
export function toExcalidraw(S: DgSpec, F: Figure): Converted {
  const lost: string[] = [];
  const els: Record<string, unknown>[] = [];
  let k = 0;
  // our columns are spaced for icons; Excalidraw draws boxes with the text inside, so spread the layout out
  const K = 1.5;
  const sc = (P: [number, number][]) => P.map(([x, y]) => [x * K, y * K] as [number, number]);
  // the figure's look (style=) carries over: roughness, and colours for mono and blueprint
  const look = F.style ?? 'clean';
  const rough = look === 'sketch' ? 2 : look === 'clean' ? 0 : 1;
  const ink = look === 'blueprint' ? '#f1f6ff' : '#1e1e1e';
  const paper = look === 'blueprint' ? '#0f2d52' : '#ffffff';
  const lineColor = (k: unknown) => (look === 'mono' ? '#1e1e1e' : look === 'blueprint' ? ({ sync: '#ffd58a', dlq: '#ff9d9d', rule: '#ffd58a' } as Record<string, string>)[String(k)] ?? '#8ee3ff' : lineOf(k).color);
  // deterministic ids and seeds: the same .dg gives the same file
  const base = (type: string, x: number, y: number, w: number, h: number, o: Record<string, unknown> = {}) => {
    const n = ++k;
    const el: Record<string, unknown> = {
      id: `ad-${n}`, type, x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h), angle: 0,
      strokeColor: ink, backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid',
      roughness: rough, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1000 + n, version: 1, versionNonce: 2000 + n,
      isDeleted: false, boundElements: [], updated: 1, link: null, locked: false, index: `a${n.toString(36).padStart(4, '0')}`, ...o,
    };
    els.push(el);
    return el;
  };
  const text = (t: string, x: number, y: number, size: number, o: Record<string, unknown> = {}) => {
    const lines = t.split('\n');
    const w = Math.max(...lines.map((l) => [...l].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 1 : 0.6), 0))) * size;
    const h = lines.length * size * 1.25;
    return base('text', x - (o.textAlign === 'left' ? 0 : w / 2), y - h / 2, w, h, {
      strokeWidth: 1, text: t, originalText: t, fontSize: size, fontFamily: 5, textAlign: 'center', verticalAlign: 'middle',
      lineHeight: 1.25, autoResize: true, containerId: null, ...o,
    });
  };
  const zoneNames: { x: number; y: number; w: number }[] = [];
  F.zones.forEach((z) => {
    const P = sc(pts(z.d));
    if (!P.length) return;
    if (P.length > 5) lost.push(`zone ${z.label} is not a rectangle; drawn as its bounding box`);
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
    const ours = z.kind === 'ours';
    base('rectangle', Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), {
      strokeColor: look === 'blueprint' ? '#9fbadc' : look === 'mono' ? (ours ? '#495057' : '#adb5bd') : ours ? '#1c6fc4' : '#adb5bd',
      backgroundColor: 'transparent', strokeWidth: 1, strokeStyle: 'solid', roundness: null,
    });
    // nested zones share a corner: move a name right until it clears the names already placed
    let zx = Math.min(...xs) + 10;
    const zy = Math.min(...ys) + 14, zw = [...z.label].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 14 : 8.4), 0);
    for (const o of zoneNames) if (zx < o.x + o.w + 8 && o.x < zx + zw && Math.abs(zy - o.y) < 18) zx = o.x + o.w + 12;
    zoneNames.push({ x: zx, y: zy, w: zw });
    text(z.label, zx, zy, 14, { textAlign: 'left', strokeColor: look === 'blueprint' ? '#cfe0f7' : '#5a5f66' });
  });
  const bh = 64;
  const at: { el: Record<string, unknown>; x: number; y: number; w: number; h?: number }[] = [];
  for (const n0 of F.nodes as (DgNode & { x: number; y: number })[]) {
    const n = { ...n0, x: n0.x * K, y: n0.y * K };
    const tb = S.nodes.get(n0.id)?.cols;
    if (tb) {
      const w = (n0.bw as number) * K, h = (n0.bh as number) * K, x0 = n.x - w / 2, y0 = n.y - h / 2, tw = (n0.tw as number[]).map((v) => x0 + (12 + v) * K);
      const box = base('rectangle', x0, y0, w, h, { backgroundColor: look === 'blueprint' ? '#163a66' : '#ffffff', customData: { archDeckId: n.id } });
      if (tb.length) base('line', x0, y0 + 34 * K, w, 0, { points: [[0, 0], [Math.round(w), 0]], strokeWidth: 1, lastCommittedPoint: null, startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: null });
      text(n.name !== n.id ? `${n.id} (${n.name})` : n.id, x0 + 12 * K, y0 + 17 * K, 20, { textAlign: 'left' });
      tb.forEach((c, r) => {
        const y = y0 + (34 + (r + 0.5) * 25) * K;
        ([[keyMark(c), x0 + 12 * K], [c.name, tw[0]], [typeText(c), tw[1]], [c.note ?? '', tw[2]]] as [string, number][]).forEach(([s, x], q) => { if (s) text(s, x, y, q ? 16 : 13, { textAlign: 'left' }); });
      });
      at.push({ el: box, x: n.x, y: n.y, w, h });
      continue;
    }
    const longest = Math.max(...[`${n.no ? `${n.no}. ` : ''}${n.name}`, n.sub ?? ''].map((l) => [...l].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 1 : 0.6), 0)));
    const bw = Math.min(220, Math.max(110, Math.round(longest * 16 + 28)));
    const dim = n.st === 'dim', dash = n.st === 'plan' || n.st === 'skel';
    const box = base('rectangle', n.x - bw / 2, n.y - bh / 2, bw, bh, {
      backgroundColor: look === 'blueprint' ? '#163a66' : '#ffffff', strokeStyle: dash ? 'dashed' : 'solid', opacity: dim ? 45 : 100, roundness: { type: 3 }, link: null,
      customData: { archDeckId: n.id },
    });
    const t = text(`${n.no ? `${n.no}. ` : ''}${n.name}${n.sub ? '\n' + n.sub : ''}`, n.x, n.y, 16, { containerId: box.id, opacity: dim ? 45 : 100 });
    (box.boundElements as unknown[]).push({ id: t.id, type: 'text' });
    at.push({ el: box, x: n.x, y: n.y, w: bw });
  }
  // line labels: try spots along the longest straight pieces first and keep the first one that hits no box and no earlier label
  const seg = (P: [number, number][], i: number) => Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
  const taken: { x: number; y: number; w: number; h: number }[] = at.map((a) => ({ x: a.x - a.w / 2, y: a.y - (a.h ?? bh) / 2, w: a.w, h: a.h ?? bh }));
  const hit = (r: { x: number; y: number; w: number; h: number }) => taken.some((o) => r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h);
  const allLines = (F.edges as { d: string }[]).map((e) => sc(pts(e.d)));
  const onLine = (r: { x: number; y: number; w: number; h: number }) => allLines.some((Q) => Q.slice(0, -1).some((a, i) => {
    const b = Q[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    for (let k = 0; k <= n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n; if (x > r.x - 3 && x < r.x + r.w + 3 && y > r.y - 3 && y < r.y + r.h + 3) return true; }
    return false;
  }));
  const labelSpot = (P: [number, number][], lb: string) => {
    const lines = lb.split('\n');
    const w = Math.max(...lines.map((l) => [...l].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 14 : 8), 0))) + 8, h = lines.length * 18 + 4;
    const order = P.slice(0, -1).map((_, i) => i).sort((a, b) => seg(P, b) - seg(P, a));
    let first: { i: number; p: [number, number] } | null = null;
    for (const i of order) {
      if (seg(P, i) < 24) continue;
      for (const f of [0.5, 0.3, 0.7, 0.2, 0.8]) {
        const p: [number, number] = [P[i][0] + (P[i + 1][0] - P[i][0]) * f, P[i][1] + (P[i + 1][1] - P[i][1]) * f];
        const r = { x: p[0] - w / 2, y: p[1] - h / 2, w, h };
        first ??= { i, p };
        if (!hit(r)) { taken.push(r); return { i, p }; }
      }
    }
    // no room on the line: a loose label at the nearest free spot around the middle of its longest piece
    const c: [number, number] = [(P[order[0]][0] + P[order[0] + 1][0]) / 2, (P[order[0]][1] + P[order[0] + 1][1]) / 2];
    for (let d = 12; d <= 240; d += 12) for (let k = 0; k < 16; k++) {
      const p: [number, number] = [c[0] + d * Math.cos((k * Math.PI) / 8), c[1] + d * Math.sin((k * Math.PI) / 8)];
      const r = { x: p[0] - w / 2, y: p[1] - h / 2, w, h };
      if (!hit(r) && !onLine(r)) { taken.push(r); return { i: -1, p }; }
    }
    if (first) taken.push({ x: first.p[0] - w / 2, y: first.p[1] - h / 2, w, h });
    return first;
  };
  const near = (p: [number, number]) => {
    let best: { el: Record<string, unknown>; d: number } | null = null;
    for (const a of at) { const d = away(a, p); if (d < 110 * K && (!best || d < best.d)) best = { el: a.el, d }; }
    return best ? at.find((a) => a.el === best!.el) : undefined;
  };
  // put a line end on the box edge it faces: our lines start below the icon's text, Excalidraw boxes hold the text
  const clip = (end: [number, number], next: [number, number], b?: { x: number; y: number; w: number; h?: number }) => {
    if (!b || b.h !== undefined) return end; // relations already end on the table's border
    const gap = 6, hw = b.w / 2 + gap, hh = bh / 2 + gap;
    const [x, y] = end;
    if (Math.abs(next[1] - y) < 0.5 && Math.abs(y - b.y) <= hh) {
      const nx = next[0] > b.x ? b.x + hw : b.x - hw;
      return (next[0] - nx) * (next[0] - b.x) > 0 ? ([nx, y] as [number, number]) : end;
    }
    if (Math.abs(next[0] - x) < 0.5 && Math.abs(x - b.x) <= hw) {
      const ny = next[1] > b.y ? b.y + hh : b.y - hh;
      return (next[1] - ny) * (next[1] - b.y) > 0 ? ([x, ny] as [number, number]) : end;
    }
    return end;
  };
  for (const e of F.edges as { d: string; k?: string; lb?: string; lb2?: string; line?: string; end?: string; rel?: string }[]) {
    const P0 = sc(pts(e.d));
    if (P0.length < 2) continue;
    // line=straight: only the two ends; round and curve keep the bends and let Excalidraw round them
    const P = e.line === 'straight' ? [P0[0], P0[P0.length - 1]] : P0;
    const s = e.rel && !e.k ? { dash: false, color: look === 'clean' || look === 'sketch' ? '#5a5f66' : lineColor(e.k) } : { ...lineOf(e.k), color: lineColor(e.k) }, A = near(P[0]), B = near(P[P.length - 1]);
    const src = A?.el, tgt = B?.el;
    P[0] = clip(P[0], P[1], A);
    P[P.length - 1] = clip(P[P.length - 1], P[P.length - 2], B);
    const lb = [e.lb, e.lb2].filter(Boolean).join('\n');
    let spot: { i: number; p: [number, number] } | null = null;
    if (lb) {
      // Excalidraw puts a bound label at the arrow's middle point, so pick a free spot and make it that point
      spot = labelSpot(P, lb);
      if (spot && spot.i >= 0) {
        const at0 = spot;
        P.splice(at0.i + 1, 0, at0.p);
        let before = at0.i + 1, after = P.length - 1 - before;
        while (before !== after) {
          const side = before < after ? [0, before] : [before, P.length - 1];
          let m = side[0];
          for (let i = side[0]; i < side[1]; i++) if (seg(P, i) > seg(P, m)) m = i;
          P.splice(m + 1, 0, [(P[m][0] + P[m + 1][0]) / 2, (P[m][1] + P[m + 1][1]) / 2]);
          if (before < after) before++; else after++;
        }
      }
    }
    const [x0, y0] = P[0];
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
    const arrow = base('arrow', x0, y0, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), {
      strokeColor: s.color, strokeStyle: s.dash ? 'dashed' : 'solid', strokeWidth: e.k === 'sync' ? 3 : 2, roundness: e.line === 'round' || e.line === 'curve' ? { type: 2 } : null,
      points: P.map(([x, y]) => [Math.round(x - x0), Math.round(y - y0)]), lastCommittedPoint: null,
      startBinding: src ? { elementId: src.id, focus: 0, gap: 4 } : null, endBinding: tgt ? { elementId: tgt.id, focus: 0, gap: 4 } : null,
      startArrowhead: e.rel ? EXA[e.rel.split(':')[0]] : e.end === 'both' ? 'arrow' : null, endArrowhead: e.rel ? EXA[e.rel.split(':')[1]] : e.end === 'none' ? null : e.end === 'dot' ? 'dot' : 'arrow', elbowed: false,
    });
    for (const b of [src, tgt]) if (b) (b.boundElements as unknown[]).push({ id: arrow.id, type: 'arrow' });
    if (lb && spot && spot.i < 0) text(lb, spot.p[0], spot.p[1], 14, { strokeColor: s.color, customData: { archDeckLine: arrow.id } });
    else if (lb) {
      const c = P[(P.length - 1) / 2];
      const t = text(lb, c[0], c[1], 14, { containerId: arrow.id, strokeColor: s.color });
      (arrow.boundElements as unknown[]).push({ id: t.id, type: 'text' });
    }
  }
  if ([...S.nodes.values()].some((n) => n.ic || n.lg)) lost.push('icons and logos are not kept (boxes are plain rectangles)');
  if ([...S.nodes.values()].some((n) => n.vw)) lost.push('drill-down (view=) is not kept');
  // legend: a short line or a small box, then its words; in a row below or above the figure, in a column beside it
  const T = strings(/[가-힣]/.test(JSON.stringify([F.title, F.nodes.map((n) => n.name)])) ? 'ko' : 'en');
  const lg = [...(F.legend?.lines ?? []).map(([k, t]) => ({ k, t: t || T['line.' + k] || k, line: true })), ...(F.legend?.st ?? []).map(([k, t]) => ({ k, t, line: false }))];
  const beside = F.lgAt === 'right' || F.lgAt === 'left';
  const wide = Math.max(0, ...lg.map((it) => [...it.t].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 15 : 9), 0)));
  let lx = F.lgAt === 'right' ? F.w * K + 24 : F.lgAt === 'left' ? -wide - 74 : 24, ly = beside ? 36 : F.lgAt === 'top' ? -30 : F.h * K + 30;
  if (F.lgAt !== 'none') for (const it of lg) {
    if (it.line) {
      const st = lineOf(it.k);
      base('line', lx, ly, 40, 0, { strokeColor: lineColor(it.k), strokeStyle: st.dash ? 'dashed' : 'solid', points: [[0, 0], [40, 0]], lastCommittedPoint: null, startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: null });
    } else base('rectangle', lx + 8, ly - 10, 24, 20, { strokeStyle: it.k === 'plan' || it.k === 'skel' ? 'dashed' : 'solid', opacity: it.k === 'dim' ? 45 : 100, roundness: { type: 3 } });
    const t = text(it.t, lx + 50, ly, 14, { textAlign: 'left', strokeColor: look === 'blueprint' ? '#cfe0f7' : '#5a5f66' });
    if (beside) ly += 34; else lx += 50 + (t.width as number) + 30;
  }
  const scene = { type: 'excalidraw', version: 2, source: 'archdeck', elements: els, appState: { viewBackgroundColor: paper, gridSize: 20 }, files: {} };
  return { text: JSON.stringify(scene, null, 1) + '\n', ext: 'excalidraw', lost };
}

export function convert(S: DgSpec, fmt: ConvertFormat, F?: Figure): Converted {
  if (fmt === 'mermaid') return toMermaid(S);
  if (fmt === 'd2') return toD2(S);
  if (fmt === 'plantuml') return toPlantUML(S);
  if (!F) throw new Error(`${fmt} export needs the laid-out figure`);
  return fmt === 'excalidraw' ? toExcalidraw(S, F) : toDrawio(S, F);
}
