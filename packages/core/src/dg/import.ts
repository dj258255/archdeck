// Mermaid flowchart -> diagram grammar (.dg). The reverse of convert.ts toMermaid, for moving existing diagrams in.
// Columns come from the longest path from a source (left to right); boxes that share a column stack.
// Read: flowchart/graph header, node shapes, edges (-->, ---, -.->, ==>, labels |x| and -- x -->), chains (a --> b --> c),
// & groups (a & b --> c), subgraph … end (a zone), %% comments. Everything else is listed in lost.

export interface Imported { dg: string; lost: string[] }

interface MNode { id: string; label: string; icon?: string; line: number }
interface MEdge { f: string; t: string; label: string; k: string }

// [text] (text) ([text]) [(text)] ((text)) {text} {{text}} [[text]] >text] [/text/] [\text\]
const SHAPE = /^([A-Za-z0-9_\u00C0-\uFFFF-]+)\s*(\[\(|\(\[|\(\(|\[\[|\{\{|\[\/|\[\\|\[|\(|\{|>)(.*?)(\)\]|\]\)|\)\)|\]\]|\}\}|\/\]|\\\]|\]|\)|\})/u;
const ICON: Record<string, string> = { '[(': 'storage', '((': 'endpoint', '{': 'approve', '{{': 'pipeline', '[[': 'server' };
// --> --- -.-> -.- ==> === --o --x, with an optional |label| after, or -- label --> in the middle
const LINK = /^(?:--\s+([^-|][^>]*?)\s+(-->|---)|-\.\s+([^.]+?)\s+\.->|==\s+([^=]+?)\s+==>|(-->|---|-\.->|-\.-|==>|===|--o|--x|<-->))\s*(?:\|([^|]*)\|)?/;

const clean = (s: string) => s.trim().replace(/^"(.*)"$/s, '$1').replace(/<br\s*\/?>/gi, ' ').replace(/"/g, "'").replace(/\s+/g, ' ');
const idOf = (s: string) => s.replace(/[^\p{L}\p{N}_-]/gu, '_').replace(/^([^A-Za-z\p{L}])/u, 'n$1');

export function fromMermaid(src: string, figId = 'imported'): Imported {
  const lost: string[] = [];
  const nodes = new Map<string, MNode>();
  const edges: MEdge[] = [];
  const zones: { id: string; label: string; members: string[] }[] = [];
  const stack: { id: string; label: string; members: string[] }[] = [];
  let title = '';
  let dir = '';
  let text = src.replace(/\r\n?/g, '\n');
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  const skip = fm ? fm[0].split('\n').length - 1 : 0; // line numbers count the front matter too
  if (fm) {
    const t = fm[1].match(/^title:\s*(.+)$/m);
    if (t) title = clean(t[1]);
    text = text.slice(fm[0].length);
  }
  const node = (raw: string, line: number): string | null => {
    const s = raw.trim().replace(/:::\S+$/, '');
    if (!s) return null;
    const m = s.match(SHAPE);
    let id: string, label: string | undefined, icon: string | undefined;
    if (m && m[0].length === s.length) { id = m[1]; label = clean(m[3]); icon = ICON[m[2]]; }
    else if (/^[A-Za-z0-9_\u00C0-\uFFFF-]+$/u.test(s)) id = s;
    else { lost.push(`line ${line}: could not read node "${s}"`); return null; }
    const k = idOf(id);
    const old = nodes.get(k);
    // a node belongs to the subgraph it first appears in, or one that names it alone (as Mermaid does)
    if (!old) { nodes.set(k, { id: k, label: label ?? id, icon, line }); if (stack.length) stack[stack.length - 1].members.push(k); }
    else if (label !== undefined) { old.label = label; old.icon = icon ?? old.icon; }
    return k;
  };
  const kindOf = (op: string) => (op.startsWith('-.') ? 'evt' : op.startsWith('==') ? 'sync' : 'data');

  text.split('\n').forEach((raw, n) => {
    const line = n + 1 + skip;
    const s = raw.replace(/%%.*$/, '').trim().replace(/;$/, '');
    if (!s) return;
    const head = s.match(/^(flowchart|graph)\s*(LR|RL|TD|TB|BT)?\s*$/i);
    if (head) { dir = (head[2] ?? 'TD').toUpperCase(); return; }
    if (/^(classDef|class|style|linkStyle|click|direction)\b/.test(s)) { lost.push(`line ${line}: ${s.split(/\s/)[0]} (styling and links are not carried over)`); return; }
    const sg = s.match(/^subgraph\s+(.+)$/);
    if (sg) {
      const m = sg[1].match(/^([^\s[]+)\s*\[(.*)\]\s*$/);
      const id = idOf(m ? m[1] : sg[1].trim()), label = clean(m ? m[2] : sg[1]);
      stack.push({ id: `z_${id}`, label, members: [] });
      return;
    }
    if (s === 'end') {
      const z = stack.pop();
      if (!z) { lost.push(`line ${line}: end without subgraph`); return; }
      if (z.members.length) zones.push({ ...z, members: [...new Set(z.members)] });
      if (stack.length) stack[stack.length - 1].members.push(...z.members);
      return;
    }
    // a statement: groups joined by links. Split on links while keeping text in brackets whole
    let rest = s, prev: string[] | null = null, pend: { label: string; k: string } | null = null;
    while (rest.length) {
      // the next group: up to the first link outside brackets
      let depth = 0, cut = rest.length;
      for (let i = 0; i < rest.length; i++) {
        const c = rest[i];
        if ('[({'.includes(c)) depth++;
        else if ('])}'.includes(c)) depth--;
        else if (depth === 0 && /^\s*(--|-\.|==|<--)/.test(rest.slice(i)) && i > 0) { cut = i; break; }
      }
      const ids = rest.slice(0, cut).split('&').map((x) => node(x, line)).filter((x): x is string => !!x);
      if (prev && pend) for (const f of prev) for (const t of ids) edges.push({ f, t, ...pend });
      prev = ids;
      rest = rest.slice(cut).trim();
      if (!rest) break;
      const L = rest.match(LINK);
      if (!L) { lost.push(`line ${line}: could not read "${rest}"`); break; }
      const op = L[2] ?? (L[3] !== undefined ? '-.->' : L[4] !== undefined ? '==>' : L[5]);
      if (op === '<-->') lost.push(`line ${line}: two-way line drawn one way`);
      if (op === '--o' || op === '--x') lost.push(`line ${line}: ${op} end mark drawn as an arrow`);
      pend = { label: clean(L[1] ?? L[3] ?? L[4] ?? L[6] ?? ''), k: kindOf(op) };
      rest = rest.slice(L[0].length).trim();
    }
    // a node named alone inside a subgraph moves into it even if it appeared before
    if (!pend && prev && stack.length) stack[stack.length - 1].members.push(...prev);
  });
  if (!dir) lost.push('no flowchart header: read as flowchart LR');
  else if (dir !== 'LR') lost.push(`flowchart ${dir}: drawn left to right (columns follow the flow)`);
  if (stack.length) lost.push('subgraph without end');
  if (!nodes.size) return { dg: '', lost: [...lost, 'no nodes found'] };

  // columns: longest path from a source, ignoring lines that close a loop
  const out = new Map<string, string[]>();
  for (const e of edges) if (e.f !== e.t) out.set(e.f, [...(out.get(e.f) ?? []), e.t]);
  const rank = new Map<string, number>();
  const state = new Map<string, 1 | 2>();
  const order: string[] = [];
  const visit = (k: string) => { state.set(k, 1); for (const t of out.get(k) ?? []) if (!state.has(t)) visit(t); state.set(k, 2); order.push(k); };
  for (const k of nodes.keys()) if (!state.has(k)) visit(k);
  order.reverse();
  const pos = new Map(order.map((k, i) => [k, i]));
  for (const k of order) {
    const r = rank.get(k) ?? 0;
    rank.set(k, r);
    for (const t of out.get(k) ?? []) if ((pos.get(t) as number) > (pos.get(k) as number)) rank.set(t, Math.max(rank.get(t) ?? 0, r + 1));
  }
  const ncol = Math.max(...rank.values()) + 1;
  const cols = Array.from({ length: ncol }, (_, i) => `c${i + 1}`);

  const q = (s: string) => `"${s}"`;
  const lines = [
    '# imported from Mermaid',
    `fig ${idOf(figId)} ${q(title || 'Imported diagram')}`,
    `cols ${cols.join(' ')}`,
    '',
    ...zones.map((z) => `zone ${z.id} ${q(z.label)} : ${z.members.join(' ')}`),
    ...(zones.length ? [''] : []),
    ...[...nodes.values()].sort((a, b) => (rank.get(a.id) as number) - (rank.get(b.id) as number) || a.line - b.line)
      .map((n) => `node ${n.id} ${q(n.label)} col=${cols[rank.get(n.id) as number]}${n.icon ? ` icon=${n.icon}` : ''}`),
    '',
    ...edges.filter((e) => e.f !== e.t || !lost.push(`line from ${e.f} to itself dropped`))
      .map((e) => `${e.f} -> ${e.t}${e.label ? ' ' + q(e.label) : ''} k=${e.k}`),
  ];
  return { dg: lines.join('\n') + '\n', lost };
}
