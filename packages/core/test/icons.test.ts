import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildDeck, deckPage, checkPack, figureSVG, iconPacks, layout, parse, registerIconPack, resolvePackIcon, type IconPack } from '../dist/index.js';

const pack = (o: Partial<IconPack> = {}): IconPack => ({
  id: 'demo', name: 'Demo', license: 'MIT', copyright: 'Copyright (c) Demo authors', source: 'https://example.invalid/demo', version: '1.0.0',
  viewBox: '0 0 24 24', kind: 'stroke', icons: { cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>' }, ...o,
});

describe('icon packs', () => {
  it('ships with no packs yet: icon=pack:name warns and falls back', () => {
    assert.equal(iconPacks().length, 0);
    const r = layout(parse('fig f "F"\ncols a\nnode a "A" icon=nope:cube'));
    assert.match(r.warnings.join('\n'), /unknown icon pack nope/);
    assert.equal(r.figure.icons, undefined);
  });
  it('warns about an unknown built-in icon name', () => {
    assert.match(layout(parse('fig f "F"\ncols a\nnode a "A" icon=databse')).warnings.join('\n'), /unknown icon databse/);
    assert.deepEqual(layout(parse('fig f "F"\ncols a\nnode a "A" icon=storage')).warnings, []);
  });
  it('checkPack refuses licenses outside the list, logos-by-image and scripts', () => {
    assert.deepEqual(checkPack(pack()), []);
    assert.match(checkPack(pack({ license: 'CC-BY-NC-4.0' })).join(), /not allowed/);
    assert.match(checkPack(pack({ license: 'GPL-3.0' })).join(), /not allowed/);
    assert.match(checkPack(pack({ icons: { x: '<image href="https://x/y.png"/>' } })).join(), /more than drawing/);
    assert.match(checkPack(pack({ icons: { x: '<path d="M0 0" onclick="alert(1)"/>' } })).join(), /more than drawing/);
    assert.match(checkPack(pack({ icons: { x: '<script>1</script>' } })).join(), /more than drawing/);
    assert.throws(() => registerIconPack(pack({ license: 'SSPL-1.0' })), /not allowed/);
  });
  it('a registered pack draws in decks and standalone SVG; only used icons travel with the figure', () => {
    registerIconPack(pack({ icons: { cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>', ring: '<circle cx="12" cy="12" r="8"/>' } }));
    assert.deepEqual(resolvePackIcon('demo:cube'), { v: '0 0 24 24', k: 'stroke', b: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>' });
    assert.match(String(resolvePackIcon('demo:none')), /has no icon none/);
    const r = layout(parse('fig f "F"\ncols a b\nnode a "A" icon=demo:cube\nnode b "B" icon=server\na -> b'));
    assert.deepEqual(r.warnings, []);
    assert.deepEqual(Object.keys(r.figure.icons ?? {}), ['demo:cube']);
    assert.match(figureSVG(r.figure, { lang: 'en' }), /M12 3l8 4\.5v9L12 21l-8-4\.5v-9z/);
    const built = buildDeck({ 'deck.json': '{"title":"T"}', 'diagrams/f.dg': 'fig f "F"\ncols a\nnode a "A" icon=demo:cube' }), deck = deckPage(built);
    assert.deepEqual(built.diagnostics.filter((d) => d.severity !== 'info'), []);
    assert.match(deck, /M12 3l8 4\.5v9L12 21l-8-4\.5v-9z/);
    assert.doesNotMatch(deck, /r=\\?"8\\?"/, 'unused pack icons stay out');
  });
});
