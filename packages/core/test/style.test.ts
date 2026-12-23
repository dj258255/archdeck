import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { boxLinks, buildDeck, convert, deckPage, figureSVG, layout, parse, svgSize } from '../dist/index.js';
import { renderFigure } from '../dist/element.js';

const dg = (style = '') => `fig f "F"${style ? ' style=' + style : ''}\ncols a b\nzone z "Z" : x\nnode x "X" col=a\nnode y "Y" col=b\nx -> y k=data\n`;
const deck = (json: object, src: string) => buildDeck({ 'deck.json': JSON.stringify({ title: 'T', ...json }), 'diagrams/f.dg': src });

describe('figure looks (style=)', () => {
  it('fig … style= is checked and kept on the figure; no style leaves the figure as before', () => {
    assert.equal(layout(parse(dg('sketch'), 'f.dg')).figure.style, 'sketch');
    assert.equal('style' in layout(parse(dg(), 'f.dg')).figure, false);
    assert.throws(() => parse(dg('neon'), 'f.dg'), /style must be clean, sketch, mono, blueprint \(got neon\)/);
  });
  it('deck.json style is the default; a fig line names its own; a bad value warns', () => {
    assert.equal(deck({ style: 'mono' }, dg()).figures.f.style, 'mono');
    assert.equal(deck({ style: 'mono' }, dg('clean')).figures.f.style, 'clean');
    const r = deck({ style: 'neon' }, dg());
    assert.equal(r.figures.f.style, undefined);
    assert.ok(r.diagnostics.some((d) => d.file === 'deck.json' && /style must be/.test(d.message)));
  });
  it('the layout does not change with the look', () => {
    const a = layout(parse(dg(), 'f.dg')).figure, b = layout(parse(dg('blueprint'), 'f.dg')).figure;
    assert.deepEqual({ ...b, style: undefined }, { ...a, style: undefined });
  });
  it('sketch: lines and zone borders become curves, the same each time; clean stays straight', () => {
    const F = deck({}, dg('sketch')).figures.f;
    const s = figureSVG(F);
    assert.match(s, /<svg [^>]*class="ifig s-sketch"/);
    const fe = s.match(/<path class="fe data" d="([^"]+)"/)![1];
    assert.match(fe, /^M[\d.]+ [\d.]+Q/);
    assert.match(s, /class="fz1"/);
    assert.equal(figureSVG(F), s);
    assert.match(figureSVG(deck({}, dg()).figures.f), /<path class="fe data" d="M[\d.]+ [\d.]+H/);
  });
  it('blueprint paints its own paper; standalone colours sit on the figure so nested icon <svg>s keep the look', () => {
    const s = figureSVG(deck({}, dg('blueprint')).figures.f);
    assert.match(s, /<rect class="fbg"/);
    assert.match(s, /fill="url\(#fgrid-f\)"/);
    assert.match(s, /svg\.ifig\.s-blueprint\{--bg:#0f2d52/);
    assert.ok(!/(^|[}\s])svg\{--fg/.test(s), 'theme variables are not set on every <svg>');
  });
  it('renderFigure takes a default look; a bad one is an error', () => {
    assert.match(renderFigure(dg(), { style: 'mono' }).svg, /class="ifig s-mono"/);
    assert.match(renderFigure(dg(), { style: 'neon' }).errors.join(), /style must be/);
  });
});

describe('legend placement and legends in standalone pictures', () => {
  const src = (w = '') => `fig f "F"${w}\ncols a b\nnode x "X" col=a\nnode y "Y" col=b st=plan\nx -> y k=data\nlegend line data "데이터"\nlegend st plan "계획"\n`;
  it('fig … legend= is checked and kept on the figure; bottom is the default', () => {
    assert.equal(layout(parse(src(' legend=right'), 'f.dg')).figure.lgAt, 'right');
    assert.equal('lgAt' in layout(parse(src(' legend=bottom'), 'f.dg')).figure, false);
    assert.throws(() => parse(src(' legend=middle'), 'f.dg'), /legend must be bottom, right, left, top, none/);
  });
  it('a standalone SVG draws the legend in and grows to hold it: below by default, right with legend=right', () => {
    const F = deck({}, src()).figures.f;
    const below = figureSVG(F), size = svgSize(below);
    assert.equal(size.w, F.w);
    assert.ok(size.h > F.h);
    assert.match(below, new RegExp(`viewBox="0 0 ${size.w} ${size.h}"`));
    assert.match(below, /<g class="flgs">.*<path class="fe data" d="M0 0H26"\/><text[^>]*>데이터<\/text>.*class="lst plan".*계획/);
    const R = deck({}, src(' legend=right')).figures.f, right = svgSize(figureSVG(R));
    assert.ok(right.w > R.w);
    assert.equal(right.h, Math.max(R.h, 24 + 2 * 28));
    assert.deepEqual(svgSize(figureSVG(F, { legend: false })), { w: F.w, h: F.h });
  });
  it('left and top grow the frame to the other side; the figure keeps its coordinates and links stay on their boxes', () => {
    const links = (w: string) => {
      const r = buildDeck({ 'deck.json': '{}', 'diagrams/f.dg': src(w).replace('"X" col=a', '"X" col=a view=g'), 'diagrams/g.dg': 'fig g "G"\nnode z "Z"\n' });
      const s = figureSVG(r.figures.f, { background: '#ffffff' });
      return { s, at: boxLinks(s)[0] };
    };
    const below = links(''), left = links(' legend=left'), top = links(' legend=top'), none = links(' legend=none');
    const F = deck({}, src()).figures.f, box = (s: string) => /viewBox="(\S+) (\S+) (\S+) (\S+)"/.exec(s)!.slice(1).map(Number);
    const [lx, ly, lw] = box(left.s), [tx, ty, , th] = box(top.s);
    assert.ok(lx < 0 && ly === 0 && lw === F.w - lx, String(box(left.s)));
    assert.ok(tx === 0 && ty < 0 && th === F.h - ty, String(box(top.s)));
    assert.equal(left.at.x, below.at.x - lx);
    assert.equal(top.at.y, below.at.y - ty);
    assert.match(left.s, new RegExp(`<rect x="${lx}" y="0" width="${lw}"`), 'the background covers the legend too');
    assert.deepEqual(box(none.s), [0, 0, F.w, F.h]);
    assert.doesNotMatch(none.s, /flgs">/);
  });
  it('deck.json legend places every legend a fig line does not; opened figures keep it', () => {
    assert.equal(deck({ legend: 'left' }, src()).figures.f.lgAt, 'left');
    assert.equal(deck({ legend: 'left' }, src(' legend=top')).figures.f.lgAt, 'top');
    assert.equal(deck({ legend: 'left' }, src(' legend=bottom')).figures.f.lgAt, undefined);
    assert.match(deck({ legend: 'up' }, src()).diagnostics[0].message, /legend must be bottom/);
  });
  it('on a page the legend stands where it was put', () => {
    for (const [w, re] of [[' legend=right', /<div class="fwrap lr"><svg/], [' legend=left', /<div class="fwrap lr"><p class="flg">/], [' legend=top', /<p class="flg top">.*?<\/p><svg/], ['', /<\/svg><p class="flg">/]] as const) assert.match(deckPage(deck({}, src(w))), re);
    assert.doesNotMatch(deckPage(deck({}, src(' legend=none'))), /<p class="flg/);
  });
  it('Excalidraw puts the legend on the same side', () => {
    const word = (w: string) => { const s = parse(src(w), 'f.dg'); const els = JSON.parse(convert(s, 'excalidraw', layout(s).figure).text).elements as { type: string; text?: string; x: number; y: number }[]; return els.find((e) => e.text === '계획'); };
    assert.ok(word(' legend=left')!.x < 0 && word(' legend=top')!.y < 0 && word(' legend=right')!.x > word('')!.x && word('')!.y > word(' legend=right')!.y);
    assert.equal(word(' legend=none'), undefined);
  });
  it('Excalidraw keeps the look and the legend', () => {
    const S = parse(src(' style=blueprint'), 'f.dg');
    const j = JSON.parse(convert(S, 'excalidraw', layout(S).figure).text);
    assert.equal(j.appState.viewBackgroundColor, '#0f2d52');
    assert.ok(j.elements.some((e: { type: string; text?: string }) => e.type === 'text' && e.text === '계획'));
    assert.ok(j.elements.some((e: { type: string }) => e.type === 'line'));
    const sk = parse(src(' style=sketch'), 'f.dg');
    assert.equal(JSON.parse(convert(sk, 'excalidraw', layout(sk).figure).text).elements[0].roughness, 2);
  });
});

describe('zones are outlines', () => {
  const zones = (dgText: string) => [...figureSVG(layout(parse(dgText, 'f.dg')).figure).matchAll(/<g class="fz [^"]*"><path d="([^"]+)"/g)].map((m) => m[1]);
  it('two zones side by side keep a gap between their borders; the layout itself does not move', () => {
    const t = 'fig f "F" box=row\ncols a b\nzone p "P" : x\nzone q "Q" : y\nnode x "X" col=a\nnode y "Y" col=b\nx -> y\n';
    const F = layout(parse(t, 'f.dg')).figure;
    const right = Number(F.zones[0].d.match(/H([\d.]+)/)![1]), left = Number(F.zones[1].d.match(/^M([\d.]+)/)![1]);
    const [p, q] = zones(t);
    const gap = Number(q.match(/^M([\d.]+)/)![1]) - Number(p.match(/H([\d.]+)/)![1]);
    if (left - right < 5) assert.ok(gap >= 5, `gap ${gap}`); else assert.equal(gap, left - right);
  });
  it('no fill by default; the label glow takes the paper colour', () => {
    const s = figureSVG(layout(parse('fig f "F"\nzone p "P" : x\nnode x "X"\nnode y "Y"\nx -> y "go"\n', 'f.dg')).figure, { background: '#ffffff' });
    assert.match(s, /--zone:transparent/);
    assert.match(s, /svg\.ifig\{--halo:#ffffff\}/);
  });
});
