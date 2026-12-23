import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildDeck, deckPage, figureSVG, themeOf, type DeckFiles } from '../dist/index.js';

const deck = (config: unknown, extra: DeckFiles = {}): DeckFiles => ({
  'deck.json': JSON.stringify({ title: 'T', ...(config as object) }),
  'diagrams/f.dg': 'fig f "F"\nnode a "A"\nnode b "B"\na -> b',
  ...extra,
});

describe('theme', () => {
  it('a mode sets data-theme on <html>; auto leaves it to the system', () => {
    assert.match(deckPage(buildDeck(deck({ theme: 'dark' }))), /<html lang="en" data-theme="dark">/);
    assert.match(deckPage(buildDeck(deck({ theme: { mode: 'light' } }))), /<html lang="en" data-theme="light">/);
    assert.match(deckPage(buildDeck(deck({ theme: 'auto' }))), /<html lang="en">/);
  });
  it('colors become tokens for both modes, dark overrides them in dark mode', () => {
    const [, css] = themeOf({ colors: { acc: '#c2410c', 'e-data': 'rgb(1, 2, 3)' }, dark: { acc: '#fb923c' } }, (m) => assert.match(m, /contrast/));
    assert.match(css, /^:root\{--acc:#c2410c;--e-data:rgb\(1, 2, 3\)\}/);
    assert.match(css, /:root\[data-theme="dark"\]\{--acc:#fb923c;--e-data:rgb\(1, 2, 3\)\}/);
    assert.match(css, /@media \(prefers-color-scheme:dark\)\{:root:not\(\[data-theme="light"\]\)\{--acc:#fb923c;--e-data:rgb\(1, 2, 3\)\}\}/);
  });
  it('unknown tokens, non-colors and bad modes are warnings and are left out', () => {
    const r = buildDeck(deck({ theme: { mode: 'sepia', colors: { acc: 'red;}body{x:1', glow: '#fff', bg: '#ffffff' } } }));
    const m = r.diagnostics.filter((d) => d.file === 'deck.json' && !d.message.includes('contrast')).map((d) => d.message);
    assert.equal(m.length, 3, m.join('\n'));
    assert.ok(m.some((x) => x.startsWith('theme mode must be')));
    assert.ok(m.some((x) => x.startsWith('theme colors: unknown token glow')));
    assert.ok(m.some((x) => x.startsWith('theme colors: acc is not a color')));
    assert.equal(r.themeCSS, ':root{--bg:#ffffff}\n');
  });
  it('order: deck.json colors, then the shared theme file, then the deck theme.css', () => {
    const r = buildDeck(deck({ theme: { colors: { acc: '#111111' } } }, { 'theme.css': ':root{--acc:#333333}' }), { themeCSS: ':root{--acc:#222222}' });
    const html = deckPage(r);
    const i = (s: string) => html.indexOf(s);
    assert.ok(i('--acc:#111111') > 0 && i('--acc:#111111') < i('--acc:#222222') && i('--acc:#222222') < i('--acc:#333333'));
  });
  it('standalone SVG carries the theme colors', () => {
    const r = buildDeck(deck({ theme: { colors: { 'e-data': '#123456' } } }));
    const svg = figureSVG(r.figures.f, { themeCSS: r.themeCSS });
    assert.match(svg, /svg\.ifig\{--e-data:#123456\}/);
    assert.doesNotMatch(figureSVG(r.figures.f), /#123456/);
  });
});

describe('contrast', () => {
  it('WCAG ratio: black on white is 21, #777 on white just under 4.5', async () => {
    const { contrast } = await import('../dist/index.js');
    assert.equal(Math.round(contrast('#000', '#ffffff')! * 100) / 100, 21);
    assert.ok(contrast('#777777', '#fff')! < 4.5 && contrast('#767676', '#fff')! >= 4.5);
    assert.equal(contrast('red', '#fff'), null);
  });
  it('built-in colours pass in both modes', async () => {
    const { lowContrast, THEME_DEFAULTS } = await import('../dist/index.js');
    for (const m of ['light', 'dark'] as const) assert.deepEqual(lowContrast(m, { bg: THEME_DEFAULTS[m].bg }), []);
  });
  it('a background goes everywhere; a dark one brings light text, transparent leaves no background', async () => {
    const { BACKGROUNDS, contrast } = await import('../dist/index.js');
    for (const bg of BACKGROUNDS) {
      const r = buildDeck(deck({ theme: { colors: { bg } } }));
      assert.deepEqual(r.diagnostics.filter((d) => d.file === 'deck.json'), [], bg); // contrast is enough
      assert.equal(r.background, bg);
      const svg = figureSVG(r.figures.f, { themeCSS: r.themeCSS, background: r.background });
      assert.ok(svg.includes(`fill="${bg}"/>`));
      const fg = [...svg.matchAll(/--fg:(#[0-9a-f]+)/g)].filter((m) => m[1] !== '#f1f6ff').at(-1)![1]; // not the blueprint's
      assert.ok(contrast(fg, bg)! > 10, `${bg} ${fg}`);
    }
    const clear = buildDeck(deck({ theme: { colors: { bg: 'transparent' } } }));
    const svg = figureSVG(clear.figures.f, { themeCSS: clear.themeCSS, background: clear.background });
    assert.ok(!svg.includes('<rect x="0" y="0"')); assert.match(svg, /--halo:transparent/); assert.ok(!svg.includes('--bg:transparent'));
    const plain = buildDeck(deck({}));
    assert.equal(plain.background, undefined);
    assert.equal(buildDeck(deck({ theme: 'dark' })).background, '#16171a');
    // a light background is not taken into the dark mode; other colours are
    const [, css] = themeOf({ colors: { bg: '#faf5ea', acc: '#5599dd' } }, () => {});
    assert.match(css, /data-theme="dark"\]\{--acc:#5599dd\}/);
  });
  it('low-contrast theme colours are warnings for the mode they are seen in', () => {
    const r = buildDeck(deck({ theme: { colors: { 'e-data': '#bbbbbb' }, dark: { fg: '#333333' } } }));
    const m = r.diagnostics.filter((d) => d.file === 'deck.json').map((d) => d.message);
    assert.ok(m.some((x) => x.startsWith('theme light: e-data on bg has contrast')), m.join('\n'));
    assert.ok(m.some((x) => x.startsWith('theme dark: fg on bg has contrast')), m.join('\n'));
    assert.ok(!buildDeck(deck({ theme: { mode: 'dark', colors: { 'e-data': '#bbbbbb' } } })).diagnostics.some((d) => d.message.startsWith('theme light')));
  });
});

describe('accessibility', () => {
  it('figures carry a description of boxes and lines; alt= is part of it', () => {
    const r = buildDeck(deck({}, { 'diagrams/f.dg': 'fig f "F"\nnode a "A" "first" alt="takes orders"\nnode b "B"\na -> b "calls" k=sync' }));
    assert.equal(r.figures.f.desc, '2 boxes: A (first): takes orders; B. 1 line: A → B (calls), request, response.');
  });
});
