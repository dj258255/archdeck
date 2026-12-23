import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { buildDeck, deckPage, EXP, everyBox, expandAll, expandNode, layout, openBoxes, parse, placeOf } from '../dist/index.js';

const ex = (f: string) => parse(readFileSync(new URL(`../../../examples/event-pipeline/diagrams/${f}`, import.meta.url), 'utf8'));

describe('expand a box in place (expandNode)', () => {
  it('the box becomes a zone with the detail; columns go in its place and lines reconnect', () => {
    const P = ex('pipe.dg'), C = ex('lake.dg');
    const M = expandNode(P, 'lk', C);
    assert.ok(!M.nodes.has('lk'));
    assert.deepEqual([...M.nodes.keys()].filter((k) => k.startsWith('lk.')), [...C.nodes.keys()].map((k) => `lk.${k}`));
    const i = P.cols.indexOf('저장');
    assert.deepEqual(M.cols.slice(i, i + C.cols.length), C.cols.map((c) => `lk.${c}`));
    const z = M.zones.find((x) => x.id === `${EXP}lk`)!;
    assert.equal(z.label, P.nodes.get('lk')!.name);
    // lines into the box go to the first box with nothing coming in, lines out leave from the first with nothing going out
    assert.ok(M.edges.some((e) => e.f === 'sp' && e.t === 'lk.w'));
    assert.ok(M.edges.some((e) => e.f === 'lk.q' && !e.t.startsWith('lk.')));
    // the result lays out with no warnings and the parent's other boxes keep their columns
    const r = layout(M);
    assert.equal(r.figure.nodes.length, P.nodes.size - 1 + C.nodes.size);
    assert.equal(M.nodes.get('in')!._col, P.nodes.get('in')!._col);
  });
  it('a child without columns gets them from its lines, and an expanded box can be expanded again', () => {
    const P = parse('fig a "A"\ncols x y z\nnode u "U" col=x\nnode s "S" col=y view=b\nnode d "D" col=z\nu -> s\ns -> d\n');
    const C = parse('fig b "B"\nnode p "P" view=c\nnode q "Q"\np -> q\n');
    const M = expandNode(P, 's', C);
    assert.deepEqual(M.cols, ['x', 's.c1', 's.c2', 'z']);
    assert.equal(M.nodes.get('s.q')!._col, 's.c2');
    const M2 = expandNode(M, 's.p', parse('fig c "C"\nnode k "K"\n'));
    assert.ok(M2.nodes.has('s.p.k'));
    assert.ok(M2.edges.some((e) => e.f === 's.p.k' && e.t === 's.q'));
    assert.equal(layout(M2).figure.nodes.length, 4);
  });
  it('without columns in the parent everything is laid out by its lines', () => {
    const P = parse('fig a "A"\nnode u "U"\nnode s "S"\nu -> s\n');
    const M = expandNode(P, 's', parse('fig b "B"\nnode p "P"\nnode q "Q"\np -> q\n'));
    assert.deepEqual(M.cols, []);
    const f = layout(M).figure;
    const x = (id: string) => (f.nodes.find((n: { id: string }) => n.id === id) as { x: number }).x;
    assert.ok(x('u') < x('s.p') && x('s.p') < x('s.q'));
  });
});

const shop = () => {
  const at = new URL('../../../examples/online-shop/', import.meta.url), read = (f: string) => readFileSync(new URL(f, at), 'utf8');
  return buildDeck({ 'deck.json': read('deck.json'), ...Object.fromEntries(readdirSync(new URL('diagrams/', at)).filter((f) => f.endsWith('.dg')).map((f) => [`diagrams/${f}`, read(`diagrams/${f}`)])) });
};
type Box = [number, number, number, number];
const outline = (d: string): Box => {
  const X: number[] = [], Y: number[] = [];
  for (const m of d.matchAll(/([MLHV])\s*(-?[\d.]+)(?:[ ,]+(-?[\d.]+))?/g)) {
    if (m[1] !== 'V') X.push(Number(m[2]));
    if (m[1] === 'V') Y.push(Number(m[2])); else if (m[3]) Y.push(Number(m[3]));
  }
  return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
};

describe('open boxes (expandAll, everyBox, openBoxes, the page)', () => {
  it('opens in order, skips what has no detail, and stops where details lead back', () => {
    const figs = { a: parse('fig a "A"\nnode s "S" view=b\nnode t "T"\ns -> t\n'), b: parse('fig b "B"\nnode p "P" view=a\n') } as Record<string, ReturnType<typeof parse>>;
    const find = (id: string) => figs[id];
    assert.deepEqual(expandAll(figs.a, ['t', 'nope', 's'], find).opened, ['s']);
    assert.deepEqual(everyBox(figs.a, find), ['s', 's.p', 's.p.s', 's.p.s.p']);
  });
  it('zones beside an opened box do not run into each other; tables keep their names', () => {
    const r = shop();
    for (const open of [['order'], ['db'], ['order', 'db'], 'all'] as const) {
      const f = openBoxes(r, open === 'all' ? 'all' : [...open]).figures.shop;
      assert.notEqual(f, r.figures.shop);
      const z = (f.zones as { d?: string; label?: string }[]).filter((x) => x.d).map((x) => ({ l: x.label, b: outline(x.d!) }));
      const inside = (p: Box, q: Box) => p[0] >= q[0] && p[1] >= q[1] && p[2] <= q[2] && p[3] <= q[3];
      z.forEach(({ l, b: a }, i) => z.slice(i + 1).forEach(({ l: m, b }) => {
        const cross = a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
        assert.ok(!cross || inside(a, b) || inside(b, a), `${open}: ${l} runs into ${m}`);
      }));
    }
    assert.match(JSON.stringify(openBoxes(r, 'all').figures.shop.nodes), /"tn":"orders"/);
  });
  it('a line that has nothing to do with an opened box goes around it', () => {
    const r = shop(), find = (id: string) => r.specs[id];
    const { spec } = expandAll(r.specs.shop, everyBox(r.specs.shop, find), find), f = layout(spec).figure;
    assert.equal(f.edges.length, spec.edges.length); // drawn in the order they are written
    const passing: string[] = [];
    for (const z of f.zones as { d?: string; exp?: string }[]) {
      if (!z.exp) continue;
      const [x0, y0, x1, y1] = outline(z.d!);
      spec.edges.forEach((e, k) => {
        if ([e.f, e.t].some((id) => id.replace(/^@x-/, '').startsWith(`${z.exp}.`))) return;
        let at: [number, number] | null = null;
        for (const m of String((f.edges[k] as { d: string }).d).matchAll(/([MLHV])(-?[\d.]+)(?: (-?[\d.]+))?/g)) {
          const to: [number, number] = m[1] === 'H' ? [Number(m[2]), at![1]] : m[1] === 'V' ? [at![0], Number(m[2])] : [Number(m[2]), Number(m[3])];
          if (at && Math.max(at[0], to[0]) > x0 + 1 && Math.min(at[0], to[0]) < x1 - 1 && Math.max(at[1], to[1]) > y0 + 1 && Math.min(at[1], to[1]) < y1 - 1) passing.push(`${e.f}>${e.t} through ${z.exp}`);
          at = to;
        }
      });
    }
    assert.deepEqual(passing, []);
  });
  it('a detail that repeats its neighbours is joined to them: no box twice, and its own lines say what goes where', () => {
    const P = parse('fig a "A"\nnode web "Web"\nnode api "API" view=b\nnode cache "Cache"\nnode db "DB"\nweb -> api "HTTP"\napi -> cache "use"\napi -> db "write"\n');
    const C = parse('fig b "API"\nzone in "API" : seats book\nnode web "Web"\nnode seats "Seats"\nnode book "Book"\nnode cache "Cache"\nnode db "Other DB"\nweb -> seats "look"\nweb -> book "book"\nseats -> cache "read"\nbook -> cache "clear"\n');
    const M = expandNode(P, 'api', C), lines = M.edges.map((e) => `${e.f}>${e.t} ${e.lb}`).sort();
    assert.deepEqual([...M.nodes.keys()], ['web', 'api.seats', 'api.book', 'api.db', 'cache', 'db']); // another name, another box
    assert.deepEqual(lines, ['@x-api>db write', 'api.book>cache clear', 'api.seats>cache read', 'web>api.book book', 'web>api.seats look']);
    assert.deepEqual(M.zones.map((z) => z.id), ['x-api', 'x-api.in']);
    assert.ok(layout(M).figure.edges.length === 5);
  });
  it('in= and out= name the box inside; without them a line stops at the border rather than guess', () => {
    const P = parse('fig a "A"\nnode api "API"\nnode db "DB" view=erd\napi -> db "book" in=bookings\napi -> db "log"\n');
    const E = parse('fig erd "ERD"\ntable users "Users"\n  id int pk\ntable bookings "Bookings"\n  id int pk\n  user_id int fk=users.id\n');
    const M = expandNode(P, 'db', E), out = M.edges.filter((e) => e.f === 'api').map((e) => e.t);
    assert.deepEqual(out, ['db.bookings', '@x-db']);
    const f = layout(M).figure, x = (id: string) => (f.nodes.find((n) => n.id === id) as { x: number }).x;
    assert.ok(x('api') < x('db.users'), 'the box before stays before');
  });
  it('in= to a box that is not there is reported; the inside of a deeper detail can be named', () => {
    const deck = (l: string) => buildDeck({ 'diagrams/a.dg': `fig a "A"\nnode x "X"\nnode d "D" view=d\n${l}\n`, 'diagrams/d.dg': 'fig d "D"\nnode p "P" view=e\n', 'diagrams/e.dg': 'fig e "E"\nnode q "Q"\n' }).diagnostics.map((d) => `${d.line}: ${d.message}`);
    assert.deepEqual(deck('x -> d "a" in=p.q'), []);
    assert.deepEqual(deck('x -> d "a" in=nope'), ['4: in=nope: no such box in d']);
    assert.deepEqual(deck('x -> d "a" in=p.nope'), ['4: in=p.nope: no such box in e']);
    assert.deepEqual(deck('x -> d "a" out=p'), ['4: out=p: x has no view=']);
  });
  it('a label does not sit beyond the line next to its own', () => {
    const f = layout(parse(`fig api "API"
cols client entry fill store
rows top mid low
zone inside "API" kind=ours : seats load book
node web "Web" "screen" icon=screen col=client row=mid
node seats "Seats" "seats()" icon=endpoint col=entry row=top
node load "Fill cache" "load_and_cache()" icon=pipeline col=fill row=mid
node book "Book" "book()" icon=endpoint col=entry row=low
node cache "Cache" "Redis 7" icon=storage col=store row=top
web -> seats "see seats" k=sync
web -> book "book" k=sync
seats -> cache "read first" k=rule
seats -> load "not cached" k=sync
load -> cache "store"
book -> cache "clear" k=ctrl
`)).figure.edges as { lb: string; lx: number; anc: string; d: string }[];
    const at = (lb: string) => { const e = f.find((x) => x.lb === lb)!; return { x: e.lx, up: Number(/V|H([\d.]+)V/.exec(e.d)?.[1] ?? /^M([\d.]+)/.exec(e.d)![1]) }; };
    assert.ok(at('see seats').x < at('not cached').x, 'each on the side of its own line');
  });
  it('the page carries the engine only when a box has a detail, and no comments from the files', () => {
    const page = deckPage(shop());
    assert.match(page, /archdeckPage\.start/);
    assert.ok(!page.includes('지어낸 예시'), 'a comment of shop.dg');
    assert.doesNotMatch(deckPage(buildDeck({ 'diagrams/a.dg': 'fig a "A"\nnode s "S"\n' })), /archdeckPage/);
  });
  it('placeOf reads the figures of an address and refuses unknown or broken ones', () => {
    const figs = { shop: 1, order: 1 };
    assert.deepEqual(placeOf('shop/order+cart', figs), ['shop', 'order']);
    assert.equal(placeOf('shop/gone', figs), null);
    assert.equal(placeOf('%E0%A4%A', figs), null);
  });
});
