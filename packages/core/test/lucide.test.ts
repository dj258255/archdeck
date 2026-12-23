import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildDeck, deckPage, checkPack, figureSVG, layout, parse, registerIconPack, svgSize } from '../dist/index.js';
import { lucide, lucideWords } from '../dist/packs/lucide.generated.js';

describe('Lucide icon pack', () => {
  it('passes the pack checks, has no brand marks and has search words', () => {
    assert.deepEqual(checkPack(lucide), []);
    assert.equal(lucide.license, 'ISC');
    assert.ok(Object.keys(lucide.icons).length > 2000);
    assert.equal(lucide.icons.bitcoin, undefined);
    assert.ok(lucide.icons.database && lucide.icons.server && lucide.icons.cloud);
    assert.ok(lucideWords.database.includes('sql'));
  });
  it('decks and SVG files that use it keep the notice; others do not', () => {
    registerIconPack(lucide);
    const r = layout(parse('fig f "F"\ncols a b\nnode a "A" icon=lucide:database\nnode b "B" icon=server\na -> b'));
    assert.deepEqual(r.warnings, []);
    assert.equal(r.figure.credits?.length, 1);
    assert.match(r.figure.credits![0], /^Lucide 1\.\d+\.\d+ icons, ISC, Copyright \(c\) Lucide/);
    const svg = figureSVG(r.figure);
    assert.match(svg, /^<!-- Lucide .*-->\n<svg /s);
    assert.match(svg, /<ellipse cx="12" cy="5" rx="9" ry="3"\/>/);
    assert.deepEqual(svgSize(svg), { w: r.figure.w, h: r.figure.h }, 'size still reads past the notice');
    const built = buildDeck({ 'deck.json': '{"title":"T"}', 'diagrams/f.dg': 'fig f "F"\ncols a\nnode a "A" icon=lucide:cloud' }), deck = deckPage(built);
    assert.match(deck, /<!-- Lucide .* -->\n<style>/);
    const plain = deckPage(buildDeck({ 'deck.json': '{"title":"T"}', 'diagrams/f.dg': 'fig f "F"\ncols a\nnode a "A" icon=server' }));
    assert.doesNotMatch(plain, /Lucide/);
    assert.ok(deck.length - plain.length < 4000, 'only the used icon travels');
  });
});
