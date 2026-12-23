import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { addEdge, addNode, layout, moveNode, parse, placeAt, removeEdge, removeNode, renameNode, setNodeIcon, setNodeView } from '../dist/index.js';

const PIPE = readFileSync(new URL('../../../examples/event-pipeline/diagrams/pipe.dg', import.meta.url), 'utf8');
const ok = (src: string) => { const r = layout(parse(src)); return r; };
const pos = (src: string, id: string) => (ok(src).figure.nodes as { id: string; x: number; y: number }[]).find((n) => n.id === id)!;

describe('canvas edits (.dg text)', () => {
  it('addNode puts a box in the column and lane under the drop point and the text still lays out', () => {
    const fig = ok(PIPE).figure;
    const sp = pos(PIPE, 'sp');
    const p = placeAt(PIPE, fig, sp.x + 4, sp.y + 6);
    assert.deepEqual([p.col, p.lane, p.row], ['처리', 'plat', '본선']);
    const r = addNode(PIPE, { name: '새 상자', icon: 'server', place: p });
    assert.equal(r.id, 'server');
    assert.match(r.text, /^node server "새 상자" @plat col=처리 row=본선 icon=server$/m);
    assert.ok(pos(r.text, 'server'));
    assert.equal(addNode(r.text, { name: 'x', icon: 'server', place: p }).id, 'server2');
  });
  it('a drop outside every lane goes to the nearest lane', () => {
    const fig = ok(PIPE).figure;
    const dlq = pos(PIPE, 'dlq');
    assert.equal(placeAt(PIPE, fig, dlq.x, dlq.y + 300).lane, 'plat');
    const app = pos(PIPE, 'app');
    assert.equal(placeAt(PIPE, fig, app.x - 200, app.y).lane, 'src');
  });
  it('a drop past the last column or below the last row adds a column or row', () => {
    const src = 'fig f "F"\ncols a b\n\nnode x "X" col=a\nnode y "Y" col=b\n\nx -> y\n';
    const fig = ok(src).figure;
    const y = pos(src, 'y');
    const right = placeAt(src, fig, y.x + 400, y.y);
    assert.equal(right.newCol, true);
    const t1 = addNode(src, { name: 'Z', place: right }).text;
    assert.match(t1, /^cols a b c3$/m);
    assert.ok(pos(t1, 'box').x > y.x + 50);
    const below = placeAt(src, fig, y.x, y.y + 400);
    assert.equal(below.newRow, true);
    const t2 = addNode(src, { name: 'W', place: below }).text;
    assert.match(t2, /^rows main r2$/m);
    assert.ok(pos(t2, 'box').y > y.y + 50);
  });
  it('moveNode rewrites col=, row= and the lane, keeps the rest of the line and its comment', () => {
    const src = 'fig f "F"\ncols a b c\nrows m n\nlane l1 "L1"\nlane l2 "L2"\nnode x "X" "sub" @l1 col=a icon=server # keep\nnode y "Y" @l1 col=b\n';
    const t = moveNode(src, 'x', { col: 'c', row: 'n', lane: 'l2' });
    assert.match(t, /^node x "X" "sub" @l2 col=c icon=server row=n # keep$/m);
    ok(t);
  });
  it('addEdge adds a line once, removeEdge and removeNode take lines and members away', () => {
    let t = addEdge(PIPE, 'app', 'bi');
    assert.match(t, /^app -> bi$/m);
    assert.equal(addEdge(t, 'app', 'bi'), t);
    assert.equal(addEdge(t, 'app', 'app'), t);
    t = removeEdge(t, 'app', 'bi');
    assert.equal(t, PIPE);
    const r = removeNode(PIPE, 'tp');
    assert.doesNotMatch(r, /^node tp|tp ->|-> tp/m);
    assert.match(r, /^zone core "스트림 구간" kind=ours : in sp$/m);
    ok(r);
  });
  it('setNodeView links, replaces and takes off a detail, on boxes and tables, keeping comments', () => {
    const t = 'fig a "A"\nnode x "X" icon=server # keep\ntable u "U"\n  id int pk\n';
    const on = setNodeView(setNodeView(t, 'x', 'd'), 'u', 'e');
    assert.equal(parse(on).nodes.get('x')!.vw, 'd');
    assert.equal(parse(on).nodes.get('u')!.vw, 'e');
    assert.match(on, /view=d\s+# keep/);
    assert.equal(parse(setNodeView(on, 'x', 'z')).nodes.get('x')!.vw, 'z');
    assert.equal(setNodeView(setNodeView(on, 'x', null), 'u', null), t);
    assert.equal(setNodeView(t, 'none', 'd'), t);
  });
  it('renameNode and setNodeIcon change only their piece', () => {
    const t = setNodeIcon(renameNode(PIPE, 'lk', '데이터 "호수"'), 'lk', 'model');
    assert.match(t, /^node lk "데이터 '호수'" "열 형식 파일" @plat col=저장 icon=model view=lake$/m);
  });
  it('without any col= the lines set the columns (left to right)', () => {
    const src = 'fig f "F"\nnode u "User"\nnode api "API"\nnode db "DB"\nnode log "Log"\nu -> api\napi -> db\napi -> log\n';
    const P = (id: string) => pos(src, id);
    assert.ok(P('u').x < P('api').x && P('api').x < P('db').x);
    assert.equal(P('db').x, P('log').x);
  });
  it('a figure without cols gets a cols line from the first drop', () => {
    const src = 'fig f "F"\n';
    const r = addNode(src, { name: 'A', icon: 'server', place: { col: 'c1', newCol: true } });
    assert.match(r.text, /^fig f "F"\ncols c1\nnode server "A" col=c1 icon=server/);
    ok(r.text);
  });
});
