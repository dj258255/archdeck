import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AI_GUIDE, assignCells, BOX_STYLES, buildDeck, FIG_STYLES, ICON_NAMES, LINE_ENDS, LINE_KINDS, LINE_SHAPES, parse, RELATIONS } from '../dist/index.js';

describe('the guide for AI assistants follows the grammar', () => {
  it('its example builds with no problems', () => {
    const blocks = [...AI_GUIDE.matchAll(/```dg\n([\s\S]*?)```/g)].map((m) => m[1]);
    assert.ok(blocks.length >= 1);
    for (const b of blocks) {
      const r = buildDeck({ 'diagrams/x.dg': b });
      assert.deepEqual(r.diagnostics, []);
      for (const m of Object.values(r.metrics)) assert.equal(m.edge_through_node + m.crossings, 0);
    }
  });
  it('names every line kind, look, box, line shape, line end and built-in icon', () => {
    for (const w of [...LINE_KINDS, ...FIG_STYLES, ...BOX_STYLES, ...LINE_SHAPES, ...LINE_ENDS, ...ICON_NAMES, ...Object.keys(RELATIONS)]) assert.match(AI_GUIDE, new RegExp(`\\b${w}\\b`), w);
  });
  it('an unknown line kind is a warning with its line', () => {
    const r = buildDeck({ 'diagrams/x.dg': 'fig x "X"\nnode a "A"\nnode b "B"\na -> b k=call\n' });
    assert.deepEqual(r.diagnostics.map((d) => [d.severity, d.line, d.message]), [['warning', 4, `unknown line kind call (${LINE_KINDS.join(', ')})`]]);
  });
});

describe('figures without col= (first sketches, AI answers)', () => {
  const cells = (t: string) => { const S = parse(t); const { C, R } = assignCells(S); return [...S.nodes.keys()].map((k) => `${k}${C.get(k)}${R.get(k)}`).join(' '); };
  const N = (ids: string) => ids.split('').map((k) => `node ${k} "${k}"\n`).join('');
  it('a line that goes back does not collapse the columns', () => {
    assert.equal(cells('fig f\n' + N('abc') + 'a -> b\nb -> c\nc -> a\n'), 'a00 b10 c20');
    assert.equal(cells('fig f\n' + N('zabc') + 'z -> a\na -> b\nb -> c\nc -> a\nb -> a\n'), 'z00 a10 b20 c30');
    assert.equal(cells('fig f\n' + N('abcd') + 'a -> b\na -> c\nb -> d\nc -> d\na -> d\n'), 'a00 b10 c10 d20');
  });
  it('zones whose columns hold other boxes get their own row and draw without a warning', () => {
    const t = 'fig f\nzone p "P" : a b c\nzone q "Q" : x y\n' + N('abcxym') + 'a -> b\nb -> c\na -> x\nb -> y\na -> m\n';
    assert.equal(cells(t), 'a00 b10 c20 x11 y21 m12');
    const r = buildDeck({ 'diagrams/f.dg': t });
    assert.deepEqual(r.diagnostics, []);
  });
  it('one row stays one row when nothing collides, and named rows are left alone', () => {
    assert.equal(cells('fig f\nzone p "P" : b\n' + N('abc') + 'a -> b\nb -> c\n'), 'a00 b10 c20');
    assert.equal(cells('fig f\nrows r s\nzone p "P" : a\nnode a "a" row=s\nnode b "b" row=r\n'), 'a01 b00');
  });
});
