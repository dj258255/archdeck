import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { describe, it } from 'node:test';
import { convert, fromDrawio, layout, parse } from '../dist/index.js';

const MODEL = `<mxGraphModel><root>
<mxCell id="0"/><mxCell id="1" parent="0"/>
<mxCell id="g" value="Back end" style="swimlane;" vertex="1" parent="1"><mxGeometry x="200" y="0" width="400" height="300" as="geometry"/></mxCell>
<mxCell id="u" value="User&lt;br&gt;browser" style="shape=umlActor;" vertex="1" parent="1"><mxGeometry x="0" y="100" width="40" height="60" as="geometry"/></mxCell>
<mxCell id="a" value="API" style="rounded=1;" vertex="1" parent="g"><mxGeometry x="20" y="100" width="120" height="60" as="geometry"/></mxCell>
<object label="Orders DB" id="d"><mxCell style="shape=cylinder3;" vertex="1" parent="g"><mxGeometry x="240" y="100" width="60" height="80" as="geometry"/></mxCell></object>
<mxCell id="t" value="note" style="text;strokeColor=none;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="60" height="20" as="geometry"/></mxCell>
<mxCell id="e1" value="HTTPS" style="edgeStyle=orthogonalEdgeStyle;" edge="1" parent="1" source="u" target="a"><mxGeometry relative="1" as="geometry"/></mxCell>
<mxCell id="e2" style="dashed=1;curved=1;startArrow=classic;endArrow=classic;" edge="1" parent="1" source="a" target="d"><mxGeometry relative="1" as="geometry"/></mxCell>
<mxCell id="l2" value="SQL" style="edgeLabel;" vertex="1" connectable="0" parent="e2"><mxGeometry x="-0.1" relative="1" as="geometry"/></mxCell>
<mxCell id="e3" edge="1" parent="1" source="a"><mxGeometry relative="1" as="geometry"/></mxCell>
</root></mxGraphModel>`;
const FILE = `<mxfile><diagram id="p1" name="Shop">${MODEL}</diagram></mxfile>`;

describe('draw.io import (fromDrawio)', () => {
  it('boxes, zones, lines with labels, dash and ends; the result lays out', async () => {
    const r = await fromDrawio(FILE, 'shop');
    assert.match(r.dg, /^fig shop "Shop"/);
    assert.match(r.dg, /node user "User" "browser" col=c1 icon=person/);
    assert.match(r.dg, /node api "API" col=c2 icon=server/);
    assert.match(r.dg, /node orders-db "Orders DB" col=c3 icon=storage/);
    assert.match(r.dg, /zone back-end "Back end" : api orders-db/);
    assert.match(r.dg, /user -> api "HTTPS"/);
    assert.match(r.dg, /api -> orders-db "SQL" k=ctrl line=curve end=both/);
    assert.doesNotMatch(r.dg, /note/);
    assert.ok(r.lost.some((l) => l.includes('free text')));
    assert.ok(r.lost.some((l) => l.includes('without a box at both ends')));
    assert.equal(layout(parse(r.dg)).figure.nodes.length, 3);
  });
  it('reads a compressed page and a bare mxGraphModel the same way', async () => {
    const packed = encodeURIComponent(MODEL);
    const b64 = deflateRawSync(Buffer.from(packed)).toString('base64');
    const a = await fromDrawio(`<mxfile><diagram name="Shop">${b64}</diagram></mxfile>`, 'shop');
    const b = await fromDrawio(FILE, 'shop');
    assert.equal(a.dg, b.dg);
    assert.match((await fromDrawio(MODEL, 'm')).dg, /node api/);
  });
  it('our own draw.io export comes back with the same boxes and lines', async () => {
    const S = parse('fig w "Web"\ncols a b c\nnode web "Web" col=a icon=screen\nnode api "API" col=b icon=server\nnode db "DB" col=c icon=storage\nweb -> api "HTTPS"\napi -> db\n');
    const r = await fromDrawio(convert(S, 'drawio', layout(S).figure).text, 'w');
    const back = parse(r.dg);
    assert.deepEqual([...back.nodes.keys()].sort(), ['api', 'db', 'web']);
    assert.deepEqual(back.edges.map((e: { f: string; t: string }) => `${e.f}>${e.t}`).sort(), ['api>db', 'web>api']);
  });
  it('a file that is not draw.io stops with a message', async () => {
    await assert.rejects(fromDrawio('<svg/>'), /not a draw.io file/);
  });
});
