import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DgError, fmtG, layout, parse, pyRound } from '../dist/index.js';

describe('number helpers match Python', () => {
  it('round half to even', () => {
    assert.equal(pyRound(0.25, 1), 0.2);
    assert.equal(pyRound(0.35, 1), 0.3); // 0.35 is slightly below .35 in binary
    assert.equal(pyRound(2.5), 2);
    assert.equal(pyRound(3.5), 4);
    assert.equal(pyRound(-0.25, 1), -0.2);
    assert.equal(pyRound(1.26, 1), 1.3);
  });
  it('%g formatting', () => {
    assert.equal(fmtG(166), '166');
    assert.equal(fmtG(3015.5), '3015.5');
    assert.equal(fmtG(1234.5678), '1234.57');
    assert.equal(fmtG(0.0001), '0.0001');
    assert.equal(fmtG(1234567), '1.23457e+06');
  });
});

describe('parse', () => {
  const src = `fig f "Title" pz
cols a b
rows r1 r2
lane L "Lane"
zone z "Zone" kind=ours : x y
node x "X" "sub" @L col=a icon=server ev=p1 no=1
node y "Y" @L col=b
x -> y "label" "second" k=data g=al
y -> x~y k=ctrl # comment
legend line data "Data"`;
  it('reads every line kind', () => {
    const S = parse(src, 't.dg');
    assert.equal(S.id, 'f');
    assert.equal(S.pz, true);
    assert.deepEqual(S.cols, ['a', 'b']);
    const x = S.nodes.get('x')!;
    assert.deepEqual([x.name, x.sub, x.ic, x.ev, x.no, x._lane, x._col], ['X', 'sub', 'server', 'p1', '1', 'L', 'a']);
    const e = S.edges[0];
    assert.deepEqual([e.f, e.t, e.lb, e.lb2, e.k, e.g], ['x', 'y', 'label', 'second', 'data', 'al']);
    assert.deepEqual(S.zones.find((z) => z.id === 'L')?.members, ['x', 'y']);
    assert.deepEqual(S.zones.find((z) => z.id === 'z')?.members, ['x', 'y']);
    assert.deepEqual(S.legend.lines, [['data', 'Data']]);
  });
  it('reports the line of an error', () => {
    assert.throws(() => parse('fig f\nnode a "A"\na -> b', 'e.dg'), (e: unknown) => e instanceof DgError && e.line === 3 && /unknown node b/.test(e.message));
  });
  it('rejects unknown keys', () => {
    assert.throws(() => parse('fig f\nnode a "A" colour=red', 'e.dg'), /unknown node key colour/);
  });
});

describe('layout', () => {
  const S = parse(`fig f "T"
cols a b c
node a "A" col=a
node b "B" col=b
node c "C" col=c
node d "D" col=b
a -> b "one"
b -> c
a -> d
d -> c`, 't.dg');
  const r = layout(S);
  it('places columns left to right without overlapping boxes', () => {
    const n = Object.fromEntries(r.figure.nodes.map((x) => [x.id, x as { x: number; y: number }]));
    assert.ok(n.a.x < n.b.x && n.b.x < n.c.x);
    assert.equal(n.b.x, n.d.x);
    assert.ok(Math.abs(n.b.y - n.d.y) > 60);
  });
  it('draws orthogonal edges with no crossings and none through boxes', () => {
    for (const e of r.figure.edges) assert.match(String(e.d), /^M[\d.]+ [\d.]+([HV][\d.]+)+$/);
    assert.equal(r.metrics.crossings, 0);
    assert.equal(r.metrics.edge_through_node, 0);
  });
  it('places edge labels', () => {
    assert.equal(typeof r.figure.edges.find((x) => x.lb === 'one')?.lx, 'number');
  });
  it('is deterministic', () => {
    const t = `fig f\nnode a "A"\nnode b "B"\na -> b`;
    assert.equal(JSON.stringify(layout(parse(t, 'x')).figure), JSON.stringify(layout(parse(t, 'x')).figure));
  });
});
