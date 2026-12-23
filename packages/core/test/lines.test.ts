import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { convert, figureSVG, layout, parse } from '../dist/index.js';

const src = (attrs: string) => `fig f "F"\ncols a b c\nnode x "X" col=a\nnode y "Y" col=c row=r2\nrows r1 r2\nx -> y "go" ${attrs}\n`;
const fig = (attrs: string) => layout(parse(src(attrs))).figure;
const pathOf = (attrs: string) => figureSVG(fig(attrs)).match(/<path class="fe [^"]*" d="([^"]+)"([^>]*)\/>/)!;

describe('line shapes and ends (line= end=)', () => {
  it('default stays right angles with an arrow, and the figure data has no new keys', () => {
    const e = fig('').edges[0] as Record<string, unknown>;
    assert.equal(e.line, undefined);
    assert.equal(e.end, undefined);
    const [, d, rest] = pathOf('');
    assert.match(d, /^M[\d.]+ [\d.]+(H|V)/);
    assert.match(rest, /marker-end="url\(#fa-f-data\)"/);
  });
  it('round and curve bend with Q, straight is one segment with its label in the middle', () => {
    assert.match(pathOf('line=round')[1], /Q/);
    assert.match(pathOf('line=curve')[1], /Q/);
    const d = pathOf('line=straight')[1];
    assert.match(d, /^M[\d.]+ [\d.]+L[\d.]+ [\d.]+$/);
    const e = fig('line=straight').edges[0] as { d: string; lx: number; ly: number };
    const [a, b] = [d.match(/^M([\d.]+) ([\d.]+)/)!.slice(1).map(Number), d.match(/L([\d.]+) ([\d.]+)$/)!.slice(1).map(Number)];
    assert.ok(Math.hypot(e.lx - (a[0] + b[0]) / 2, e.ly - (a[1] + b[1]) / 2) < 20, 'label near the middle');
    assert.ok(e.ly < (a[1] + b[1]) / 2 + 4, 'label on the upper side');
  });
  it('ends: none has no marker, both has a start marker, dot uses a dot marker', () => {
    assert.doesNotMatch(pathOf('end=none')[2], /marker/);
    assert.match(pathOf('end=both')[2], /marker-start="url\(#fa-f-data\)" marker-end/);
    const svg = figureSVG(fig('end=dot'));
    assert.match(svg, /marker-end="url\(#fo-f-data\)"/);
    assert.match(svg, /<marker id="fo-f-data"[^>]*><circle/);
  });
  it('bad values stop with the line number', () => {
    assert.throws(() => parse(src('line=wavy')), /:6: line must be ortho, round, curve, straight/);
    assert.throws(() => parse(src('end=star')), /:6: end must be arrow, none, both, dot/);
  });
  it('other formats keep the ends; the drawing tools keep the shape', () => {
    const S = parse(src('end=both line=curve'));
    assert.match(convert(S, 'mermaid').text, /x <-->\|"go"\| y/);
    assert.ok(convert(S, 'mermaid').lost.some((l) => l.includes('line=')));
    assert.match(convert(S, 'd2').text, /x <-> y/);
    assert.match(convert(S, 'plantuml').text, /x <-\[[^\]]+\]-> y/);
    assert.match(convert(parse(src('end=dot')), 'plantuml').text, /-o y/);
    const F = layout(S).figure;
    assert.match(convert(S, 'drawio', F).text, /curved=1;[^"]*startArrow=open;endArrow=open;/);
    const ex = JSON.parse(convert(S, 'excalidraw', F).text).elements.find((e: { type: string }) => e.type === 'arrow');
    assert.deepEqual([ex.startArrowhead, ex.endArrowhead, ex.roundness], ['arrow', 'arrow', { type: 2 }]);
    const st = parse(src('line=straight end=none'));
    const ex2 = JSON.parse(convert(st, 'excalidraw', layout(st).figure).text).elements.find((e: { type: string }) => e.type === 'arrow');
    assert.equal(ex2.endArrowhead, null);
  });
});

describe('flow on dashed lines', () => {
  it('a dashed kind marches its own dashes instead of dots, a solid line keeps the dots', () => {
    const f = layout(parse('fig f "F" flow\ncols a b\nnode x "X" col=a\nnode y "Y" col=b\nnode z "Z" col=b\nx -> y k=evt\nx -> z\n')).figure;
    const svg = figureSVG(f);
    assert.match(svg, /class="fe evt fmarch"/);
    assert.doesNotMatch(svg, /class="fflow evt"/);
    assert.match(svg, /class="fflow data"/);
    const still = figureSVG(f, { still: true });
    assert.doesNotMatch(still, /fmarch"|class="fflow/);
  });
});
