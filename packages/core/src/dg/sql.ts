// Database schema -> tables of the diagram grammar (.dg): SQL DDL (CREATE TABLE, ALTER TABLE … FOREIGN KEY, COMMENT ON)
// of PostgreSQL, MySQL and SQLite, and Mermaid erDiagram. Statements that hold no table are skipped and listed in lost.
import type { Imported } from './import.js';

interface Col { name: string; type: string; pk?: boolean; uk?: boolean; notNull?: boolean; fk?: string; note?: string }
interface Table { id: string; label?: string; cols: Col[] }

type Tok = { t: 'w' | 'q' | 's' | 'p'; v: string };
/** Words, "quoted" / `quoted` / [quoted] names, 'strings' and punctuation; comments are gone. */
function lex(sql: string): Tok[] {
  const out: Tok[] = [];
  const re = /--[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|'((?:[^'\\]|''|\\.)*)'|"((?:[^"]|"")*)"|`([^`]*)`|\[([A-Za-z_][^\]]*)\]|\$(\w*)\$[\s\S]*?\$\5\$|([\p{L}\p{N}_$]+(?:\.\d+)?)|([^\s])/gu;
  for (const m of sql.matchAll(re)) {
    if (m[1] !== undefined) out.push({ t: 's', v: m[1].replace(/''/g, "'") });
    else if (m[2] !== undefined || m[3] !== undefined || m[4] !== undefined) out.push({ t: 'q', v: m[2] ?? m[3] ?? m[4] });
    else if (m[6] !== undefined) out.push({ t: 'w', v: m[6] });
    else if (m[7] !== undefined) out.push({ t: 'p', v: m[7] });
  }
  return out;
}

const idOf = (s: string) => s.replace(/[^\p{L}\p{N}_-]/gu, '_');
const say = (s: string) => `"${s.replace(/"/g, "'").replace(/\s+/g, ' ').trim()}"`;

/** Tables as .dg text: one table statement each, columns under it, keys as fk=. */
function write(figId: string, title: string, tables: Map<string, Table>, extra: string[], lost: string[]): Imported {
  if (!tables.size) return { dg: '', lost: [...lost, 'no tables found'] };
  const L = [`fig ${idOf(figId)} ${say(title || figId)}`];
  for (const t of tables.values()) {
    L.push('', `table ${t.id}${t.label ? ` ${say(t.label)}` : ''}`);
    const pks = t.cols.filter((c) => c.pk).length;
    for (const c of t.cols) {
      if (c.fk !== undefined) {
        const [to, col] = c.fk.split('.'), target = tables.get(to);
        const known = target && (!col || target.cols.some((x) => x.name === col));
        if (!known) { lost.push(`${t.id}.${c.name}: refers to ${c.fk}, which is not in the file`); c.fk = undefined; }
      }
      L.push(['  ' + c.name, c.type, !c.pk && !c.notNull && 'null', c.pk && 'pk', c.uk && !(c.pk && pks === 1) && 'uk', c.fk !== undefined && `fk=${c.fk}`, c.note && say(c.note)].filter(Boolean).join(' '));
    }
  }
  if (extra.length) L.push('', ...extra);
  return { dg: L.join('\n') + '\n', lost };
}

const TYPE_END = new Set(['not', 'null', 'primary', 'unique', 'references', 'default', 'check', 'constraint', 'comment', 'collate', 'generated', 'auto_increment', 'autoincrement', 'on', 'as', 'identity', 'key', 'charset', 'invisible']);

export function isSQL(text: string): boolean {
  return /\bcreate\s+(?:(?:global|local|temp|temporary|unlogged|foreign)\s+)*table\b/i.test(text);
}

export function fromSQL(sql: string, figId = 'schema'): Imported {
  const lost: string[] = [];
  const tables = new Map<string, Table>();
  const K = lex(sql);
  let i = 0;
  const low = (k = i) => (K[k]?.t === 'w' ? K[k].v.toLowerCase() : K[k]?.t === 'p' ? K[k].v : '');
  const eat = (...ws: string[]) => { for (let j = 0; j < ws.length; j++) if (low(i + j) !== ws[j]) return false; i += ws.length; return true; };
  /** a, b.c, "x"."y": the last part (schemas are dropped) */
  const name = () => { let v = K[i++]?.v ?? ''; while (low() === '.') { i++; v = K[i++]?.v ?? ''; } return idOf(v); };
  const list = () => { const out: string[] = []; if (!eat('(')) return out; let d = 1; let first = true; while (i < K.length && d) { const p = low(); if (p === '(') d++; else if (p === ')') d--; else if (p === ',' && d === 1) { first = true; i++; continue; } else if (first && d === 1) { out.push(idOf(K[i].v)); first = false; } i++; } return out; };
  /** to the end of this item: a comma or bracket at depth 0 */
  const skip = () => { let d = 0; while (i < K.length) { const p = low(); if (!d && (p === ',' || p === ')' || p === ';')) return; if (p === '(') d++; else if (p === ')') d--; i++; } };
  const statement = () => { while (i < K.length && low() !== ';') i++; i++; };
  const col = (t: Table | undefined, c: string) => t?.cols.find((x) => x.name === c);
  const refer = (t: Table, cols: string[]) => {
    const to = name(), into = list();
    cols.forEach((c, k) => { const x = col(t, c); if (x) x.fk = into[k] ? `${to}.${into[k]}` : to; });
    if (cols.length > 1) lost.push(`${t.id} (${cols.join(', ')}): a key of ${cols.length} columns is drawn as ${cols.length} relations`);
  };
  /** PRIMARY KEY (…), UNIQUE (…), FOREIGN KEY (…) REFERENCES … ; false when the item is a column */
  const constraint = (t: Table): boolean => {
    const from = i;
    const named = eat('constraint');
    if (named && !['primary', 'unique', 'foreign', 'check', 'exclude'].includes(low())) i++;
    if (eat('primary', 'key')) { while (i < K.length && low() !== '(' && ![',', ')', ';'].includes(low())) i++; for (const c of list()) { const x = col(t, c); if (x) x.pk = true; } }
    else if (eat('foreign', 'key')) { if (low() !== '(') i++; const cs = list(); if (eat('references')) refer(t, cs); }
    else if (low() === 'unique' && (low(i + 1) === '(' || ['key', 'index', 'nulls'].includes(low(i + 1)) || low(i + 2) === '(')) { while (i < K.length && low() !== '(') i++; const cs = list(); const x = cs.length === 1 ? col(t, cs[0]) : undefined; if (x) x.uk = true; }
    else if ((['key', 'index', 'fulltext', 'spatial'].includes(low()) && K[i + 1] && (low(i + 1) === '(' || low(i + 2) === '(' || ['key', 'index'].includes(low(i + 1)))) || (['check', 'exclude'].includes(low()) && ['(', 'using'].includes(low(i + 1))) || low() === 'like' || low() === 'period') { /* no row of its own */ }
    else { i = from; return false; }
    skip();
    return true;
  };
  const column = (t: Table) => {
    const c: Col = { name: idOf(K[i++].v), type: '' };
    while (i < K.length && ![',', ')', ';'].includes(low()) && !(K[i].t === 'w' && TYPE_END.has(low()))) {
      if (low() === '(') { const from = i; let d = 0; do { if (low() === '(') d++; if (low() === ')') d--; i++; } while (i < K.length && d); c.type += K.slice(from, i).map((x) => (x.t === 's' ? `'${x.v}'` : x.v)).join('').replace(/"/g, "'"); continue; }
      if (eat('character', 'set')) { i++; continue; }
      const p = K[i].v; i++;
      c.type += c.type && !/^[[\].]$/.test(p) && !/[[.]$/.test(c.type) ? ` ${p}` : p;
    }
    c.type = c.type.toLowerCase().replace(/\bcharacter varying\b/, 'varchar').replace(/\btimestamp with time zone\b/, 'timestamptz').replace(/\btimestamp without time zone\b/, 'timestamp');
    t.cols.push(c);
    if (/^(small|big)?serial$/.test(c.type)) c.notNull = true;
    while (i < K.length && ![',', ')', ';'].includes(low())) {
      if (eat('not', 'null')) c.notNull = true;
      else if (eat('primary', 'key')) c.pk = true;
      else if (eat('unique')) c.uk = true;
      else if (eat('references')) refer(t, [c.name]);
      else if (low() === 'comment' && K[i + 1]?.t === 's') { c.note = K[i + 1].v; i += 2; }
      else if (low() === '(') list();
      else i++;
    }
  };
  while (i < K.length) {
    const start = i;
    if (eat('create')) {
      while (['global', 'local', 'temp', 'temporary', 'unlogged', 'foreign'].includes(low())) i++;
      if (!eat('table')) { const what = low(); if (['view', 'materialized', 'type', 'trigger', 'function'].includes(what)) lost.push(`create ${what} ${K[i + 1]?.v ?? ''}`.trim()); statement(); continue; }
      eat('if', 'not', 'exists');
      const t: Table = { id: name(), cols: [] };
      if (low() !== '(') { lost.push(`${t.id}: no column list (create table as, partition of)`); statement(); continue; }
      i++;
      tables.set(t.id, t);
      while (i < K.length && low() !== ')') {
        if (!constraint(t)) column(t);
        if (low() === ',') i++; else if (low() !== ')') break;
      }
      i++;
      while (i < K.length && low() !== ';' && low() !== 'create') { if (low() === 'comment') { i++; if (low() === '=') i++; if (K[i]?.t === 's') t.label = K[i].v; } i++; }
      if (low() === ';') i++;
    } else if (eat('alter', 'table')) {
      eat('if', 'exists'); eat('only');
      const t = tables.get(name());
      while (t && i < K.length && low() !== ';') {
        if (eat('add')) { if (!constraint(t)) { if (eat('column')) eat('if', 'not', 'exists'); if (low() === '(') i++; if (K[i] && !['index', 'key', 'partition'].includes(low())) column(t); } }
        skip();
        if (i < K.length && low() !== ';') i++;
      }
      statement();
    } else if (eat('comment', 'on')) {
      const what = low(); i++;
      const path: string[] = [];
      while (i < K.length && low() !== 'is' && low() !== ';') { if (low() !== '.') path.push(idOf(K[i].v)); i++; }
      i++;
      const s = K[i]?.t === 's' ? K[i].v : '';
      if (what === 'table') { const t = tables.get(path[path.length - 1]); if (t && s) t.label = s; }
      if (what === 'column') { const c = col(tables.get(path[path.length - 2]), path[path.length - 1]); if (c && s) c.note = s; }
      statement();
    } else statement();
    if (i <= start) i = start + 1;
  }
  return write(figId, figId, tables, [], lost);
}

const MARK: Record<string, 'one' | 'many'> = { '||': 'one', '|o': 'one', 'o|': 'one', '}|': 'many', '|{': 'many', '}o': 'many', 'o{': 'many' };

export function isMermaidER(text: string): boolean {
  return /^\s*erDiagram\b/m.test(text.replace(/^---\n[\s\S]*?\n---\n/, ''));
}

export function fromMermaidER(src: string, figId = 'schema'): Imported {
  const lost: string[] = [], tables = new Map<string, Table>(), extra: string[] = [];
  const title = src.match(/^---\n[\s\S]*?^title:\s*(.+)$[\s\S]*?\n---\n/m)?.[1]?.replace(/^"(.*)"$/, '$1') ?? '';
  const get = (raw: string): Table => {
    const m = raw.match(/^"?([^"[]+)"?(?:\["?([^"\]]*)"?\])?$/), id = idOf((m?.[1] ?? raw).trim());
    let t = tables.get(id);
    if (!t) tables.set(id, (t = { id, cols: [] }));
    // our own export writes `id (name)` so the real table name stays visible there
    if (m?.[2]) t.label = m[2].startsWith(`${m[1]} (`) && m[2].endsWith(')') ? m[2].slice(m[1].length + 2, -1) : m[2];
    return t;
  };
  let open: Table | null = null;
  src.replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, (m) => '\n'.repeat(m.split('\n').length - 1)).split('\n').forEach((raw, n) => {
    const s = raw.replace(/%%.*$/, '').trim();
    if (!s || s === 'erDiagram') return;
    if (open) {
      if (s === '}') { open = null; return; }
      const m = s.match(/^(\S+)\s+(\*?[^\s"]+)\s*((?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*)?\s*(?:"([^"]*)")?$/);
      if (!m) { lost.push(`line ${n + 1}: could not read "${s}"`); return; }
      const keys = m[3] ?? '';
      open.cols.push({ name: idOf(m[2].replace(/^\*/, '')), type: m[1], pk: /PK/.test(keys) || m[2].startsWith('*'), uk: /UK/.test(keys), notNull: true, note: m[4] });
      return;
    }
    const rel = s.match(/^("[^"]+"|[^\s"]+)\s+(\|\||\|o|\}\||\}o)(--|\.\.)(\|\||o\||\|\{|o\{)\s+("[^"]+"|[^\s":]+)\s*(?::\s*(.*))?$/);
    if (rel) {
      const a = get(rel[1]), b = get(rel[5]), label = (rel[6] ?? '').trim().replace(/^"(.*)"$/, '$1');
      extra.push(`${a.id} -> ${b.id}${label ? ` ${say(label)}` : ''} rel=${MARK[rel[2]] === 'one' ? '1' : 'n'}:${MARK[rel[4]] === 'one' ? '1' : MARK[rel[2]] === 'many' ? 'm' : 'n'}`);
      return;
    }
    const block = s.match(/^("[^"]+"(?:\[[^\]]*\])?|[^\s{"]+(?:\["[^"]*"\])?)\s*(\{)?\s*(\})?$/);
    if (block) { const t = get(block[1]); if (block[2] && !block[3]) open = t; return; }
    lost.push(`line ${n + 1}: could not read "${s}"`);
  });
  return write(figId, title, tables, extra, lost);
}
