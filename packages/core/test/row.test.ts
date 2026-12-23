import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { figureSVG, layout, parse } from '../dist/index.js';

const src = (box: string) => `fig f "F"${box}\ncols a b\nnode x "Name" "description" col=a icon=server tag=team\nnode y "Other" col=b icon=storage view=g\nx -> y "go"\n`;

describe('row boxes (fig … box=row)', () => {
  it('lay out wider and lower than icon boxes, lines meet the row ends', () => {
    const row = layout(parse(src(' box=row'))).figure, col = layout(parse(src(''))).figure;
    assert.equal(row.box, 'row');
    const n = row.nodes.find((x: { id: string }) => x.id === 'x') as { x: number; y: number; bw: number; bh: number; iw: number };
    assert.ok(n.bw > n.bh * 2 && n.iw === 32);
    assert.ok(row.h < col.h, 'a row picture is lower');
    // the line leaves at the right end of the row (icon + text), not at the icon
    const d = String(row.edges[0].d), x0 = Number(d.match(/^M([\d.]+)/)![1]);
    assert.ok(x0 >= n.x + n.bw / 2, `${x0} >= ${n.x + n.bw / 2}`);
  });
  it('the row is as wide as its text in Pretendard, narrow letters included', () => {
    const f = layout(parse('fig f "F" box=row\nnode x "웹 · 앱" "Next.js · iOS · Android" icon=server\n')).figure;
    const n = f.nodes[0] as { bw: number; iw: number };
    const room = n.bw - n.iw - 10;
    // the description is 131 px wide in Chrome (13.5 px, weight 450): it fits, with at most 10 px to spare
    assert.ok(room >= 131 && room <= 141, `text room ${room}`);
  });
  it('draws icon on the left and left-aligned text, chips and the detail mark', () => {
    const svg = figureSVG(layout(parse(src(' box=row'))).figure);
    assert.match(svg, /class="inode row /);
    assert.match(svg, /class="fn" style="text-anchor:start/);
    assert.match(svg, /class="fsk"/);
    assert.match(svg, /class="fdr"/);
  });
  it('box=icon is the default and other values stop', () => {
    assert.equal(layout(parse(src(' box=icon'))).figure.box, undefined);
    assert.throws(() => parse(src(' box=tile')), /box must be icon, card, row/);
  });
});

describe('step numbers on lines (edge no=)', () => {
  it('carry the number, draw a badge before the label and leave room for it', () => {
    const src = (no: string) => `fig f "F"\nnode a "A"\nnode b "B"\na -> b "order" k=sync${no}\n`;
    const f = layout(parse(src(' no=1'))).figure;
    assert.equal(f.edges[0].no, '1');
    const svg = figureSVG(f);
    assert.match(svg, /<g class="fno flno sync"><circle[^>]*\/><text[^>]*>1<\/text><\/g><text class="flb sync"[^>]*text-anchor="start"/);
    assert.doesNotMatch(figureSVG(layout(parse(src(''))).figure), /<g class="fno flno/);
  });
});

describe('card boxes (fig … box=card) and deck.json box', () => {
  const src = (box: string) => `fig f "F"${box}\ncols a b\nnode x "Name" "description" col=a icon=server\nnode y "Plan" col=b icon=storage st=plan\nx -> y\n`;
  it('draw the icon in a framed tile (dashed while planned) and give it room', () => {
    const f = layout(parse(src(' box=card'))).figure;
    assert.equal(f.box, 'card');
    const svg = figureSVG(f);
    assert.equal((svg.match(/<rect class="ftile"/g) ?? []).length, 1);
    assert.equal((svg.match(/<rect class="ftile dash"/g) ?? []).length, 1);
    assert.doesNotMatch(svg, /class="fring"/);
    assert.ok(f.w >= layout(parse(src(''))).figure.w);
  });
  it('deck.json box is the default; a fig line box= wins; a bad value warns', async () => {
    const { buildDeck } = await import('../dist/index.js');
    const files = (deck: object, line = '') => ({ 'deck.json': JSON.stringify({ title: 'T', ...deck }), 'diagrams/f.dg': src(line) });
    assert.equal(buildDeck(files({ box: 'row' })).figures.f.box, 'row');
    assert.equal(buildDeck(files({ box: 'row' }, ' box=icon')).figures.f.box, undefined);
    assert.ok(buildDeck(files({ box: 'tile' })).diagnostics.some((d: { message: string }) => /box must be/.test(d.message)));
  });
});
