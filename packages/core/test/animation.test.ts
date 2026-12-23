import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildDeck, DgError, figureSVG, layout, parse } from '../dist/index.js';

const src = (fig: string, extra = '') => `${fig}
cols a b c
node x "X" col=a
node y "Y" col=b
node z "Z" col=c
x -> y "send" k=data
y -> z k=sync${extra}`;

const one = (s: string) => layout(parse(s, 's.dg')).figure;

describe('animation in the grammar', () => {
  it('words of the old slide decks (build, step=, ev=) still read, draw nothing and give one warning', () => {
    const old = src('fig f "F" build', ' step=9').replace('col=a', 'col=a ev=p');
    assert.equal(figureSVG(one(old)), figureSVG(one(src('fig f "F"'))));
    const d = buildDeck({ 'diagrams/s.dg': old }).diagnostics;
    assert.deepEqual(d.map((x) => [x.severity, x.message.split(' (')[0]]), [['warning', 'not used any more: build, ev=, step=']]);
  });
  it('fig … flow puts flowing dots on every line; anim=none leaves one out, anim=flow adds one alone', () => {
    assert.equal((figureSVG(one(src('fig f "F" flow'))).match(/class="fflow/g) ?? []).length, 2);
    assert.equal((figureSVG(one(src('fig f "F" flow', ' anim=none'))).match(/class="fflow/g) ?? []).length, 1);
    assert.equal((figureSVG(one(src('fig f "F"', ' anim=flow'))).match(/class="fflow sync"/g) ?? []).length, 1);
  });
  it('bad values say where', () => {
    assert.throws(() => parse(src('fig f "F" spin'), 's.dg'), (e: DgError) => /s\.dg:1: unknown word spin/.test(e.message));
    assert.throws(() => parse(src('fig f "F"', ' anim=spin'), 's.dg'), (e: DgError) => /anim must be flow or none/.test(e.message));
  });
});

describe('flowing dots in exports', () => {
  const F = layout(parse(src('fig f "F" flow'), 's.dg')).figure;
  it('a standalone SVG keeps them moving; still pictures (PNG, PDF) leave them out', () => {
    assert.match(figureSVG(F), /@keyframes fflow/);
    assert.match(figureSVG(F), /class="fflow data"/);
    assert.doesNotMatch(figureSVG(F, { still: true }), /class="fflow/);
  });
});
