import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fromMermaid, layout, parse, toMermaid } from '../dist/index.js';

const src = `---
title: Order flow
---
flowchart LR
  %% comment
  web[Web app] -->|HTTPS| api(API gateway)
  api --> svc{{Order service}} & auth([Auth])
  svc -.->|order.created| q[[Queue]] --> worker
  svc ==> db[(Orders DB)]
  worker -- writes --> db
  subgraph back [Back end]
    svc
    worker[Worker]
  end
  classDef hot fill:#f00
  db --> svc`;

describe('import from Mermaid', () => {
  const r = fromMermaid(src, 'orders');
  const S = parse(r.dg, 'orders.dg');
  it('reads title, shapes, labels, chains, & groups and subgraphs', () => {
    assert.match(r.dg, /^fig orders "Order flow"$/m);
    assert.deepEqual([...S.nodes.keys()], ['web', 'api', 'svc', 'auth', 'q', 'worker', 'db']);
    assert.equal(S.nodes.get('db')!.ic, 'storage');
    assert.equal(S.nodes.get('worker')!.name, 'Worker');
    assert.match(r.dg, /^zone z_back "Back end" : svc worker$/m);
    assert.match(r.dg, /^web -> api "HTTPS" k=data$/m);
    assert.match(r.dg, /^svc -> q "order.created" k=evt$/m);
    assert.match(r.dg, /^q -> worker k=data$/m);
    assert.match(r.dg, /^svc -> db k=sync$/m);
    assert.match(r.dg, /^worker -> db "writes" k=data$/m);
    assert.match(r.dg, /^api -> auth k=data$/m);
  });
  it('columns follow the longest path; a line that closes a loop does not push boxes right', () => {
    const col = (id: string) => S.nodes.get(id)!._col;
    assert.deepEqual(['web', 'api', 'svc', 'q', 'worker', 'db'].map(col), ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']);
    assert.equal(col('auth'), 'c3');
  });
  it('lays out cleanly and lists what it dropped', () => {
    const L = layout(S);
    assert.deepEqual(L.warnings, []);
    assert.equal(L.metrics.crossings, 0);
    assert.deepEqual(r.lost, ['line 15: classDef (styling and links are not carried over)']);
  });
  it('notes a top-down chart, missing header and unreadable text', () => {
    assert.ok(fromMermaid('graph TD\nA-->B').lost.some((l) => /flowchart TD: drawn left to right/.test(l)));
    assert.ok(fromMermaid('A-->B').lost.includes('no flowchart header: read as flowchart LR'));
    assert.ok(fromMermaid('flowchart LR\nA --> ??? weird').lost.some((l) => /line 2/.test(l)));
    assert.equal(fromMermaid('flowchart LR').dg, '');
  });
  it('round trip: our Mermaid export comes back as the same boxes and lines', () => {
    const dg = 'fig f "F"\ncols a b c\nnode x "X" col=a\nnode y "Y" col=b\nnode z "Z" col=c\nx -> y "go" k=data\ny -> z k=evt';
    const back = parse(fromMermaid(toMermaid(parse(dg, 'f.dg')).text, 'f').dg, 'b.dg');
    assert.deepEqual([...back.nodes.values()].map((n) => [n.id, n.name, n._col]), [['x', 'X', 'c1'], ['y', 'Y', 'c2'], ['z', 'Z', 'c3']]);
    assert.deepEqual(back.edges.map((e) => [e.f, e.t, e.k]), [['x', 'y', 'data'], ['y', 'z', 'evt']]);
  });
});
