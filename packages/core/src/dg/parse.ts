// Diagram grammar (.dg) reader. Port of the Python reference (diagram.py parse()).
// Grammar summary: docs/grammar.md

/** Looks a figure can take (fig … style= or deck.json style). Colours, lines and shapes only: the layout stays the same. */
export const FIG_STYLES = ['clean', 'sketch', 'mono', 'blueprint'] as const;
/** Line shapes (a -> b line=…): right angles (default), rounded corners, smooth curve, one straight segment. */
export const LINE_SHAPES = ['ortho', 'round', 'curve', 'straight'] as const;
/** Line ends (a -> b end=…): arrow at b (default), none, arrows at both ends, a dot at b. */
export const LINE_ENDS = ['arrow', 'none', 'both', 'dot'] as const;

export const SPACE_DEFAULT = { gx: 32, gy: 44, lane: 22, zone: 16, label: 26, col: 110 } as const;
export type Space = { gx: number; gy: number; lane: number; zone: number; label: number; col: number };

/** A column of a table: `  user_id bigint fk=users.id null "note"` under a table line. */
export interface DgColumn { name: string; type: string; pk?: 1; uk?: 1; null?: 1; fk?: string; note?: string; _line: number }

export interface DgNode {
  id: string;
  name: string;
  sub: string;
  _line: number;
  _lane?: string;
  _col?: string;
  _row?: string;
  _order?: number;
  _pin?: [number, number];
  tl?: number;
  ic?: string;
  lg?: string;
  st?: string;
  tag?: string;
  no?: string;
  ev?: string;
  own?: string;
  ex?: string;
  dv?: string;
  x?: number;
  y?: number;
  vw?: string;
  alt?: string;
  /** The table's own name once its figure is opened inside another. */
  tn?: string;
  /** Set for tables (ERD): the columns, drawn as rows. */
  cols?: DgColumn[];
  [k: string]: unknown;
}

export interface DgEdge {
  f: string;
  t: string;
  _line: number;
  lb?: string;
  lb2?: string;
  gp?: number;
  k?: string;
  line?: string;
  end?: string;
  anim?: string;
  in?: string;
  out?: string;
  /** Relation between tables: the marks at both ends, `<start>:<end>` of one, opt (0 or 1), many, many0 (0 or more). */
  rel?: string;
  /** Column rows the relation meets (index into cols). */
  _fr?: number;
  _tr?: number;
  [k: string]: unknown;
}

export interface DgZone {
  id: string;
  label: string;
  kind: string;
  lane: boolean;
  members: string[];
  inset: number | null;
  lx?: number;
  ly?: number;
  /** Set by expandNode: the box this zone was expanded from (the viewer folds it back). */
  _exp?: string;
  _poly?: [number, number][][];
  _cov?: number[][];
  _lr?: number[];
}

export interface DgRegion { id: string; cols?: string; rows?: string; members: string[] }

/** `view id "title" : a b @zone * -c -@zone`: another figure from the same boxes, laid out on its own. */
export interface DgView { id: string; title: string; members: string[]; _line: number }

export interface DgSpec {
  id: string | null;
  title: string;
  pz: boolean;
  /** Words of older decks that made slides (build, step=, ev=): still read, nothing is drawn for them. */
  unused?: string[];
  /** `fig … flow`: dots run along every line. */
  flow?: boolean;
  style?: string;
  /** `fig … legend=`: where the legend sits. Unset: deck.json's, else below the figure. */
  legendAt?: LegendAt;
  /** `fig … box=`: icon (default: icon above the text), card (the icon in a framed tile above the text)
   *  or row (icon on the left, name and description on its right; dense pictures, lines meet the whole row). */
  box?: BoxStyle;
  gfs: number | null;
  cols: string[];
  rows: string[];
  zones: DgZone[];
  regions: DgRegion[];
  views: DgView[];
  nodes: Map<string, DgNode>;
  edges: DgEdge[];
  legend: { lines: [string, string][]; st: [string, string][] };
  space: Space;
}

export class DgError extends Error {
  constructor(message: string, public file = '?', public line = 0) {
    super(message);
    this.name = 'DgError';
  }
}

type Tok = ['kv', string, string] | ['s', string] | ['w', string];

// Python: ([A-Za-z][\w-]*)=(?:"([^"]*)"|(\S+))|"([^"]*)"|(\S+)   (\w is Unicode-aware in Python)
const TOK = /([A-Za-z][\p{L}\p{N}_-]*)=(?:"([^"]*)"|(\S+))|"([^"]*)"|(\S+)/gu;

export function toks(line: string): Tok[] {
  const out: Tok[] = [];
  for (const m of line.matchAll(TOK)) {
    const [, k, v1, v2, s, b] = m;
    if (k) out.push(['kv', k, v1 !== undefined ? v1 : v2]);
    else if (s !== undefined) out.push(['s', s]);
    else {
      if (b.startsWith('#')) break;
      out.push(['w', b]);
    }
  }
  return out;
}

export const NODE_KEYS: Record<string, string> = { icon: 'ic', logo: 'lg', st: 'st', tag: 'tag', no: 'no', ev: 'ev', own: 'own', ex: 'ex', dv: 'dv', view: 'vw', alt: 'alt', step: 'step' };
/** Box looks for fig … box= and deck.json box. */
/** Where a legend can sit; none hides it. The first is the default. */
export const LEGEND_AT = ['bottom', 'right', 'left', 'top', 'none'] as const;
export type LegendAt = (typeof LEGEND_AT)[number];
export const BOX_STYLES = ['icon', 'card', 'row'] as const;
export type BoxStyle = (typeof BOX_STYLES)[number];

/** Line kinds (k=). Anything else is drawn without a style of its own, so buildDeck warns. */
export const LINE_KINDS = ['data', 'sync', 'evt', 'ctrl', 'rule', 'met', 'dlq'] as const;
export const EDGE_KEYS = new Set(['k', 'g', 'gt', 'ev', 'via', 'from', 'to', 'd', 'lx', 'ly', 'anc', 'prio', 'gx', 'gy', 'rot', 'step', 'anim', 'line', 'end', 'no', 'rel', 'in', 'out']);
/** Keys of a table line; the rest of a box's keys (icon, logo …) have no place on a table. */
const TABLE_KEYS = new Set(['col', 'row', 'order', 'pin', 'st', 'tag', 'view', 'alt']);
/** rel= on a line between two tables -> marks at both ends. */
export const RELATIONS: Record<string, string> = { '1:1': 'one:one', '1:n': 'one:many', 'n:1': 'many:one', 'n:m': 'many:many' };

function num(v: string, file: string, line: number): number {
  const n = Number(v);
  if (v.trim() === '' || Number.isNaN(n)) throw new DgError(`${file}:${line}: not a number: ${v}`, file, line);
  return n;
}

/** One column line of a table: name, type (any words), pk · uk · null, fk=table.column, "note". */
function column(n: DgNode, T: Tok[], fname: string, no: number): void {
  const fail = (m: string): never => { throw new DgError(`${fname}:${no}: table ${n.id}: ${m}`, fname, no); };
  if (T[0][0] !== 'w') return fail('a column starts with its name');
  const c: DgColumn = { name: T[0][1], type: '', _line: no };
  if (n.cols!.some((x) => x.name === c.name)) fail(`duplicate column ${c.name}`);
  const type: string[] = [];
  for (const t of T.slice(1)) {
    if (t[0] === 's') c.note = t[1];
    else if (t[0] === 'kv') { if (t[1] !== 'fk') fail(`unknown column key ${t[1]} (fk)`); c.fk = t[2]; }
    else if (t[1] === 'pk' || t[1] === 'uk' || t[1] === 'null') c[t[1]] = 1;
    else type.push(t[1]);
  }
  c.type = type.join(' ');
  n.cols!.push(c);
}

/** fk= columns become relation lines (referenced table -> table with the key), and rel= is read.
 *  A line written between the same two tables gives its label to the relation, so nothing is drawn twice. */
function relations(S: DgSpec, fname: string): void {
  const fail = (no: number, m: string): never => { throw new DgError(`${fname}:${no}: ${m}`, fname, no); };
  for (const e of S.edges) {
    if (e.rel === undefined) continue;
    if (!(e.rel in RELATIONS)) fail(e._line, `rel must be ${Object.keys(RELATIONS).join(', ')} (got ${e.rel})`);
    if (!S.nodes.get(e.f)?.cols || !S.nodes.get(e.t)?.cols) fail(e._line, 'rel= joins two tables');
    e.rel = RELATIONS[e.rel];
  }
  const written = [...S.edges], used = new Set<DgEdge>();
  for (const n of S.nodes.values()) {
    const pks = (n.cols ?? []).filter((c) => c.pk).length;
    (n.cols ?? []).forEach((c, row) => {
      if (c.fk === undefined) return;
      const dot = c.fk.lastIndexOf('.'), whole = S.nodes.get(c.fk)?.cols;
      const to = whole || dot < 0 ? c.fk : c.fk.slice(0, dot), target = S.nodes.get(to)?.cols;
      if (!target) return fail(c._line, `fk=${c.fk}: unknown table ${to}`);
      const at = whole || dot < 0 ? Math.max(0, target.findIndex((x) => x.pk)) : target.findIndex((x) => x.name === c.fk!.slice(dot + 1));
      if (at < 0) fail(c._line, `fk=${c.fk}: table ${to} has no column ${c.fk!.slice(dot + 1)}`);
      const one = c.null ? 'opt' : 'one', many = c.uk || (c.pk && pks === 1) ? 'opt' : 'many0';
      const e = written.find((x) => !used.has(x) && ((x.f === to && x.t === n.id) || (x.f === n.id && x.t === to)));
      if (!e) { S.edges.push({ f: to, t: n.id, rel: `${one}:${many}`, _fr: at, _tr: row, _line: c._line }); return; }
      used.add(e);
      const same = e.f === to;
      e.rel ??= same ? `${one}:${many}` : `${many}:${one}`;
      [e._fr, e._tr] = same ? [at, row] : [row, at];
    });
  }
}

export function parse(text: string, fname = '?'): DgSpec {
  const S: DgSpec = {
    id: null, title: '', pz: false, gfs: null, cols: [], rows: [], zones: [], regions: [], views: [],
    nodes: new Map(), edges: [], legend: { lines: [], st: [] }, space: { ...SPACE_DEFAULT },
  };
  const err = (no: number, msg: string): never => { throw new DgError(`${fname}:${no}: ${msg}`, fname, no); };
  // figure and view ids become file names (export, md): nothing that leads to another folder
  const fileId = (no: number, id: string) => { if (/[/\\:*?"<>|]/.test(id)) err(no, `id ${id}: use letters, digits, _ and -`); return id; };
  const lines = text.split(/\r?\n/);
  const indent = (l: string) => (l.match(/^\s*/) as RegExpMatchArray)[0].length;
  let table: { n: DgNode; at: number } | null = null; // the table whose indented column lines are being read
  for (let idx = 0; idx < lines.length; idx++) {
    const no = idx + 1;
    const line = lines[idx].trim();
    if (!line || line.startsWith('#')) continue;
    let T = toks(line);
    if (!T.length) continue;
    if (table && indent(lines[idx]) > table.at) { column(table.n, T, fname, no); continue; }
    table = null;
    let mem: string[] | null = null;
    const ci = T.findIndex((t) => t[0] === 'w' && t[1] === ':');
    if (ci >= 0) {
      mem = T.slice(ci + 1).filter((t) => t[0] === 'w').map((t) => t[1]);
      T = T.slice(0, ci);
    }
    const kw = T[0][0] === 'w' ? T[0][1] : null;
    const rest = T.slice(1);
    const strs = rest.filter((t): t is ['s', string] => t[0] === 's').map((t) => t[1]);
    const kv: Record<string, string> = {};
    for (const t of rest) if (t[0] === 'kv') kv[t[1]] = t[2];
    const words = rest.filter((t): t is ['w', string] => t[0] === 'w').map((t) => t[1]);
    if (kw === 'fig') {
      if (!words.length) err(no, 'fig needs an id');
      if (S.id !== null) err(no, `a second figure ${words[0]} in one file: give it its own .dg file`);
      S.id = fileId(no, words[0]);
      S.title = strs.length ? strs[0] : '';
      S.pz = words.includes('pz');
      if (words.includes('build')) S.unused = ['build'];
      if (words.includes('flow')) S.flow = true;
      const bad = words.slice(1).filter((w) => !['pz', 'build', 'flow'].includes(w));
      if (bad.length) err(no, `unknown word ${bad[0]} (fig words: pz flow)`);
      if ('gfs' in kv) S.gfs = num(kv.gfs, fname, no);
      if ('style' in kv) {
        if (!(FIG_STYLES as readonly string[]).includes(kv.style)) err(no, `style must be ${FIG_STYLES.join(', ')} (got ${kv.style})`);
        S.style = kv.style;
      }
      if ('box' in kv) {
        if (!(BOX_STYLES as readonly string[]).includes(kv.box)) err(no, `box must be ${BOX_STYLES.join(', ')} (got ${kv.box})`);
        S.box = kv.box as BoxStyle;
      }
      if ('legend' in kv) {
        if (!(LEGEND_AT as readonly string[]).includes(kv.legend)) err(no, `legend must be ${LEGEND_AT.join(', ')} (got ${kv.legend})`);
        S.legendAt = kv.legend as LegendAt;
      }
    } else if (kw === 'space') {
      for (const [k, v] of Object.entries(kv)) {
        if (!(k in SPACE_DEFAULT)) err(no, `unknown space key ${k} (${Object.keys(SPACE_DEFAULT).join(' ')})`);
        (S.space as Record<string, number>)[k] = num(v, fname, no);
      }
    } else if (kw === 'cols') S.cols = words;
    else if (kw === 'rows') S.rows = words;
    else if (kw === 'lane' || kw === 'zone') {
      if (!words.length || !strs.length) err(no, `${kw} needs an id and a "label"`);
      S.zones.push({
        id: words[0], label: strs[0], kind: kv.kind ?? '', lane: kw === 'lane',
        members: mem ?? [], inset: 'inset' in kv ? num(kv.inset, fname, no) : null,
      });
    } else if (kw === 'region') {
      S.regions.push({ id: words[0], cols: kv.cols, rows: kv.rows, members: mem ?? [] });
    } else if (kw === 'view') {
      if (!words.length || !mem?.length) err(no, 'view needs an id and members after ":" (box ids, @zone, *, -id)');
      S.views.push({ id: fileId(no, words[0]), title: strs[0] ?? '', members: mem!, _line: no });
    } else if (kw === 'legend') {
      if (words[0] === 'line') S.legend.lines.push([words[1], strs[0]]);
      else if (words[0] === 'st') S.legend.st.push([words[1], strs[0]]);
      else err(no, 'legend line|st');
    } else if (kw === 'node' || kw === 'table') {
      if (!words.length) err(no, `${kw} needs an id`);
      const nid = words[0];
      if (S.nodes.has(nid)) err(no, `duplicate node ${nid}`);
      const n: DgNode = { id: nid, name: strs.length ? strs[0] : nid, sub: strs.length > 1 ? strs[1] : '', _line: no };
      for (const w of words.slice(1)) {
        if (w.startsWith('@')) n._lane = w.slice(1);
        else if (w === 'tl') n.tl = 1;
        else err(no, `unknown word ${w}`);
      }
      if (kw === 'table') {
        n.cols = [];
        table = { n, at: indent(lines[idx]) };
        const bad = Object.keys(kv).find((k) => !TABLE_KEYS.has(k));
        if (bad) err(no, `unknown table key ${bad} (${[...TABLE_KEYS].join(' ')})`);
      }
      for (const [k, v] of Object.entries(kv)) {
        if (k in NODE_KEYS) n[NODE_KEYS[k]] = v;
        else if (k === 'col') n._col = v;
        else if (k === 'row') n._row = v;
        else if (k === 'order') n._order = num(v, fname, no);
        else if (k === 'pin') {
          const [x, y] = v.split(',');
          n._pin = [num(x, fname, no), num(y, fname, no)];
        } else err(no, `unknown node key ${k}`);
      }
      S.nodes.set(nid, n);
    } else if (T.length >= 3 && T[1][0] === 'w' && T[1][1] === '->') {
      const e: DgEdge = { f: T[0][1], t: T[2][1], _line: no };
      for (const t of T.slice(3)) {
        if (t[0] === 's') {
          if (!('lb' in e)) e.lb = t[1];
          else if (!('lb2' in e)) e.lb2 = t[1];
        } else if (t[0] === 'kv') {
          if (!EDGE_KEYS.has(t[1])) err(no, `unknown edge key ${t[1]}`);
          e[t[1]] = t[2];
        } else if (t[1] === 'gp') e.gp = 1;
        else err(no, `unknown word ${t[1]}`);
      }
      S.edges.push(e);
    } else err(no, `unknown line: ${line.slice(0, 40)}`);
  }
  // checks
  const N = S.nodes;
  relations(S, fname);
  const zids = new Set(S.zones.map((z) => z.id));
  for (const e of S.edges) {
    for (const end of [e.f, e.t]) {
      if (end.startsWith('@') && !zids.has(end.slice(1))) throw new DgError(`${fname}:${e._line}: unknown zone ${end}`, fname, e._line);
    }
    if (!N.has(e.f) && !e.f.startsWith('@')) throw new DgError(`${fname}:${e._line}: unknown node ${e.f}`, fname, e._line);
    const t = e.t;
    if (t.startsWith('@')) continue;
    if (t.includes('~')) {
      const [a, b] = t.split('~');
      if (!S.edges.some((x) => x.f === a && x.t === b)) throw new DgError(`${fname}:${e._line}: unknown edge ${a}->${b}`, fname, e._line);
    } else if (!N.has(t)) throw new DgError(`${fname}:${e._line}: unknown node ${t}`, fname, e._line);
  }
  for (const z of S.zones) {
    if (z.lane) z.members = [...N.values()].filter((n) => n._lane === z.id).map((n) => n.id);
    const bad = z.members.filter((m) => !N.has(m));
    if (bad.length) throw new DgError(`${fname}: zone ${z.id} has unknown nodes ${bad.join(' ')}`, fname, 0);
  }
  for (const v of S.views) {
    if (v.id === S.id) throw new DgError(`${fname}:${v._line}: view ${v.id} has the figure's own id`, fname, v._line);
    for (const m of v.members) {
      const x = m.replace(/^-/, '');
      if (x === '*' ? m !== '*' : x.startsWith('@') ? !zids.has(x.slice(1)) : !N.has(x)) throw new DgError(`${fname}:${v._line}: view ${v.id}: unknown member ${m}`, fname, v._line);
    }
  }
  for (const k of ['ev', 'step'] as const) if ([...N.values(), ...S.edges].some((x) => x[k] !== undefined)) S.unused = [...(S.unused ?? []), `${k}=`];
  for (const e of S.edges) {
    if (e.anim !== undefined && e.anim !== 'flow' && e.anim !== 'none') throw new DgError(`${fname}:${e._line}: anim must be flow or none (got ${e.anim})`, fname, e._line);
    if (e.line !== undefined && !(LINE_SHAPES as readonly unknown[]).includes(e.line)) throw new DgError(`${fname}:${e._line}: line must be ${LINE_SHAPES.join(', ')} (got ${e.line})`, fname, e._line);
    if (e.end !== undefined && !(LINE_ENDS as readonly unknown[]).includes(e.end)) throw new DgError(`${fname}:${e._line}: end must be ${LINE_ENDS.join(', ')} (got ${e.end})`, fname, e._line);
  }
  const lanes = new Set(S.zones.filter((z) => z.lane).map((z) => z.id));
  for (const n of N.values()) {
    if (n._lane && !lanes.has(n._lane)) throw new DgError(`${fname}:${n._line}: unknown lane @${n._lane}`, fname, n._line);
  }
  return S;
}

/** The boxes of a view: members in order, `*` = all, `@zone` = its boxes, a leading `-` removes. */
export function viewMembers(S: DgSpec, v: DgView): Set<string> {
  const out = new Set<string>();
  for (const m of v.members) {
    const neg = m.startsWith('-'), x = neg ? m.slice(1) : m;
    const ids = x === '*' ? [...S.nodes.keys()] : x.startsWith('@') ? S.zones.find((z) => z.id === x.slice(1))!.members : [x];
    for (const id of ids) if (neg) out.delete(id); else out.add(id);
  }
  return out;
}

/**
 * A view as a figure spec of its own: kept boxes, the lines between them, zones and lanes that still hold a box,
 * and only the columns (rows) the boxes name when every box names one (so the layout closes the gaps).
 * Legend entries for line kinds and box states the view no longer has are dropped. Regions (pan-zoom areas of the full figure) are not carried over.
 */
export function viewSpec(S: DgSpec, v: DgView): DgSpec {
  const keep = viewMembers(S, v);
  const nodes = new Map([...S.nodes].filter(([k]) => keep.has(k)));
  const zones = S.zones.map((z) => ({ ...z, members: z.members.filter((m) => keep.has(m)) })).filter((z) => z.members.length);
  const zids = new Set(zones.map((z) => z.id));
  const has = (end: string) => (end.startsWith('@') ? zids.has(end.slice(1)) : nodes.has(end));
  const kept = S.edges.filter((e) => has(e.f) && (e.t.includes('~') || has(e.t)));
  const edges = kept.filter((e) => !e.t.includes('~') || kept.some((x) => `${x.f}~${x.t}` === e.t));
  const ns = [...nodes.values()].filter((n) => !n._pin);
  const used = (key: '_col' | '_row', all: string[]) =>
    all.length && ns.length && ns.every((n) => n[key] !== undefined) ? all.filter((c) => ns.some((n) => n[key] === c)) : [...all];
  return {
    ...S, id: v.id, title: v.title || S.title, views: [], nodes, edges, zones, regions: [],
    cols: used('_col', S.cols), rows: used('_row', S.rows),
    legend: {
      lines: S.legend.lines.filter(([k]) => edges.some((e) => (e.k ?? 'data') === k)),
      st: S.legend.st.filter(([s]) => [...nodes.values()].some((n) => String(n.st ?? '').split(/\s+/).includes(s))),
    },
  };
}
