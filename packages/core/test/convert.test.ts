import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { convert, layout, parse } from '../dist/index.js';

const src = `fig f "Shop"
lane web "Web"
lane back "Back end"
zone ours "Ours" kind=ours : api db
node ui "UI" "browser" @web icon=screen
node api "API" "orders" @back no=1 ev=k
node db "DB" @back st=plan
node 결제 "Pay" @back
ui -> api "HTTPS" k=sync
api -> db k=data
api -> 결제 k=dlq
db -> api~db k=ctrl
view v "only API" : api db`;
const S = parse(src, 'f.dg');

describe('convert', () => {
  it('Mermaid: lanes as subgraphs, a zone inside its lane, ASCII ids, line kinds as arrows and colours', () => {
    const r = convert(S, 'mermaid');
    assert.match(r.text, /^---\ntitle: "Shop"\n---\nflowchart LR\n/);
    assert.match(convert(parse('fig a "A: b"\nnode x "X"'), 'mermaid').text, /^---\ntitle: "A: b"\n/);
    assert.match(r.text, /subgraph back\["Back end"\]\n(.*\n)*? {4}subgraph ours\["Ours"\]\n {6}direction LR\n {6}api\["1\. API<br\/>orders"\]/);
    assert.match(r.text, /n1_\["Pay"\]/);
    assert.match(r.text, /ui ==>\|"HTTPS"\| api/);
    assert.match(r.text, /api -\.-> n1_/);
    assert.match(r.text, /class db plan/);
    assert.match(r.text, /linkStyle 2 stroke:#e03131,stroke-dasharray:6 4/);
    assert.ok(r.lost.some((x) => x.includes('ends on another line')));
    assert.ok(r.lost.some((x) => x.includes('views (v)')));
  });
  it('D2: nested keys and full paths on lines', () => {
    const r = convert(S, 'd2');
    assert.match(r.text, /back: "Back end" \{\n(.*\n)*? {2}ours: "Ours" \{/);
    assert.match(r.text, /web\.ui -> back\.ours\.api: "HTTPS" \{style\.stroke: "#e8590c"; style\.stroke-width: 3\}/);
    assert.match(r.text, /back\.ours\.api -> back\.결제/);
  });
  it('PlantUML: rectangles, components and coloured arrows', () => {
    const r = convert(S, 'plantuml');
    assert.match(r.text, /^@startuml\n/);
    assert.match(r.text, /component "DB" as db #line\.dashed/);
    assert.match(r.text, /api -\[#e03131,dashed\]-> n1_/);
    assert.match(r.text, /@enduml\n$/);
  });
  it('draw.io: keeps our layout, lines connect to the boxes they start and end at', () => {
    const F = layout(S).figure;
    const r = convert(S, 'drawio', F);
    assert.match(r.text, /^<mxfile host="archdeck"><diagram id="f"/);
    assert.equal(r.text.match(/vertex="1"/g)!.length, 4 + F.zones.length);
    const edges = [...r.text.matchAll(/<mxCell id="e\d+"[^>]*source="(b\d+)" target="(b\d+)"/g)];
    assert.equal(edges.length, F.edges.length);
    assert.ok(!/[<]b>|&lt;b&gt;/.test(r.text));
  });
  it('Excalidraw: a scene with our layout; labels sit in their boxes, arrows are bound to both boxes', () => {
    const F = layout(S).figure;
    const r = convert(S, 'excalidraw', F);
    assert.equal(r.ext, 'excalidraw');
    const j = JSON.parse(r.text);
    assert.equal(j.type, 'excalidraw');
    assert.equal(j.version, 2);
    const els = j.elements as { id: string; type: string; containerId?: string; boundElements: { id: string; type: string }[]; startBinding?: { elementId: string }; endBinding?: { elementId: string }; points?: number[][]; customData?: { archDeckId: string } }[];
    const byId = new Map(els.map((e) => [e.id, e]));
    const boxes = els.filter((e) => e.customData?.archDeckId);
    assert.deepEqual(boxes.map((b) => b.customData!.archDeckId).sort(), ['api', 'db', 'ui', '결제'].sort());
    for (const b of boxes) assert.ok(b.boundElements.some((x) => x.type === 'text' && byId.get(x.id)!.containerId === b.id));
    const arrows = els.filter((e) => e.type === 'arrow');
    assert.equal(arrows.length, F.edges.length);
    for (const a of arrows) {
      assert.deepEqual(a.points![0], [0, 0]);
      for (const end of [a.startBinding, a.endBinding]) if (end) assert.ok(byId.get(end.elementId)!.boundElements.some((x) => x.id === a.id));
    }
    assert.ok(arrows.filter((a) => a.startBinding && a.endBinding).length >= F.edges.length - 1);
    assert.equal(new Set(els.map((e) => e.id)).size, els.length);
    assert.equal(convert(S, 'excalidraw', F).text, r.text, 'same input, same file');
  });
  it('draw.io: boxes of the examples do not overlap (the deck packs boxes tighter than draw.io text needs)', () => {
    for (const ex of ['web-service/diagrams/web.dg', 'event-pipeline/diagrams/pipe.dg']) {
      const S2 = parse(readFileSync(new URL('../../../examples/' + ex, import.meta.url), 'utf8'));
      const t = convert(S2, 'drawio', layout(S2).figure).text;
      const B = [...t.matchAll(/<mxCell id="b\d+"[^>]*><mxGeometry x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
      assert.ok(B.length >= 5);
      for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
        const [a, b] = [B[i], B[j]];
        assert.ok(!(a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]), `${ex}: boxes ${i} and ${j} overlap`);
      }
    }
  });
  it('excalidraw line labels sit where Excalidraw puts them (the middle point) and miss each other and the boxes', () => {
    for (const ex of ['web-service/diagrams/web.dg', 'event-pipeline/diagrams/pipe.dg']) {
      const S2 = parse(readFileSync(new URL('../../../examples/' + ex, import.meta.url), 'utf8'));
      const els = JSON.parse(convert(S2, 'excalidraw', layout(S2).figure).text).elements as { id: string; type: string; x: number; y: number; width: number; height: number; points?: number[][]; containerId?: string; text?: string }[];
      const rects: { x: number; y: number; w: number; h: number; n: string }[] = els.filter((e) => e.type === 'rectangle' && els.some((t) => t.containerId === e.id)).map((e) => ({ x: e.x, y: e.y, w: e.width, h: e.height, n: 'box' }));
      for (const t of els.filter((e) => e.type === 'text' && e.containerId)) {
        const a = els.find((e) => e.id === t.containerId)!;
        if (a.type !== 'arrow') continue;
        assert.equal(a.points!.length % 2, 1, 'odd point count: the label point is the middle one');
        const m = a.points![(a.points!.length - 1) / 2];
        const lines = t.text!.split('\n'), w = Math.max(...lines.map((l) => l.length)) * 7, h = lines.length * 16;
        const r = { x: a.x + m[0] - w / 2, y: a.y + m[1] - h / 2, w, h, n: t.text! };
        const o = rects.find((q) => r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h);
        assert.equal(o, undefined, `${ex}: label "${t.text}" overlaps ${o?.n}`);
        rects.push(r);
      }
      for (const t of els.filter((e) => e.type === 'text' && (e as { customData?: { archDeckLine?: string } }).customData?.archDeckLine)) {
        const r = { x: t.x, y: t.y, w: t.width, h: t.height, n: t.text! };
        const o = rects.find((q) => r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h);
        assert.equal(o, undefined, `${ex}: loose label "${t.text}" overlaps ${o?.n}`);
        rects.push(r);
      }
    }
  });
});
