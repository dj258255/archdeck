import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { aroundFile, buildDeck, decodeText, figureTree, previewPage, reachable, renameFigure, type DeckFiles } from '../dist/index.js';
import { renderFigure } from '../dist/element.js';

const DECK: DeckFiles = {
  'deck.json': '{"title":"T"}',
  'diagrams/shop.dg': 'fig shop "Shop"\n# view=order opens the inside\nnode a "Order view=order" "about view=order" view=order   # view=order\nnode b "Data" view="data"\nnode c "Orders" view=orders\na -> b "view=order"\nview buy "Buying" : a b\n',
  'diagrams/order/order.dg': 'fig order "Inside order"\r\nnode s "Stock" view=stock\r\n',
  'diagrams/order/deep/stock.dg': 'fig stock "Stock"\nnode x "X" view=data\n',
  'diagrams/orders.dg': 'fig orders "Order list"\nnode x "X"\n',
  'diagrams/data/tables.dg': 'fig data "Data"\nnode x "X"\n',
  'diagrams/lone.dg': 'fig lone "Alone"\nnode x "X"\n',
};
const errors = (f: DeckFiles) => buildDeck(f).diagnostics.map((d) => `${d.severity} ${d.file}:${d.line ?? ''} ${d.message}`);

describe('diagram files in folders', () => {
  it('reads every folder under diagrams/ and links by id', () => {
    const r = buildDeck(DECK);
    assert.deepEqual(r.diagnostics, []);
    assert.deepEqual(Object.keys(r.figures).sort(), ['buy', 'data', 'lone', 'order', 'orders', 'shop', 'stock']);
  });
  it('a file moved to another folder keeps its links', () => {
    const { 'diagrams/order/deep/stock.dg': stock, ...rest } = DECK;
    assert.deepEqual(errors({ ...rest, 'diagrams/stock.dg': stock }), []);
  });
  it('a link to nothing is an error on its line, once, views or not', () => {
    const { 'diagrams/order/order.dg': _, ...rest } = DECK;
    assert.deepEqual(errors(rest), ['error diagrams/shop.dg:3 box a: unknown view order']);
  });
  it('does not blame the link when the file it opens has the error', () => {
    assert.deepEqual(errors({ ...DECK, 'diagrams/order/order.dg': 'fig order "O"\nnode s "S" bad=1\n' }).filter((x) => /unknown view/.test(x)), []);
  });
  it('one id in two files is an error naming both, the first stays', () => {
    const r = buildDeck({ ...DECK, 'diagrams/z.dg': 'fig order "Other"\nnode q "Q"\n' });
    assert.match(r.diagnostics[0].message, /duplicate figure id order \(also in diagrams\/order\/order\.dg\)/);
    assert.equal(r.figures.order.title, 'Inside order');
  });
  it('a second fig line is an error, not a lost figure', () => {
    assert.match(errors({ 'diagrams/a.dg': 'fig a "A"\nnode x "X"\nfig b "B"\nnode y "Y"\n' })[0], /error diagrams\/a\.dg:3 a second figure b in one file/);
  });
  it('says so when a .dg file lies outside diagrams/', () => {
    assert.match(errors({ ...DECK, 'order/x.dg': 'fig x "X"\nnode a "A"\n' })[0], /warning order\/x\.dg: not read/);
  });
});

describe('figureTree', () => {
  it('nests by view=, marks what is shown twice, missing or broken', () => {
    const line = (n: ReturnType<typeof figureTree>[number], d = 0): string[] => [`${'>'.repeat(d)}${n.id}${n.state ? ':' + n.state : ''}`, ...n.children.flatMap((c) => line(c, d + 1))];
    assert.deepEqual(figureTree(DECK).flatMap((n) => line(n)), ['lone', 'shop', '>order', '>>stock', '>>>data', '>data:repeat', '>orders']);
    const { 'diagrams/data/tables.dg': _, ...rest } = DECK;
    assert.deepEqual(figureTree({ ...rest, 'diagrams/orders.dg': 'fig orders "O"\nnope\n' }).flatMap((n) => line(n)), ['lone', 'shop', '>order', '>>stock', '>>>data:missing', '>data:missing', '>orders:error']);
  });
  it('a circle is listed once and ends', () => {
    const t = figureTree({ 'diagrams/a.dg': 'fig a "A"\nnode x "X" view=b\n', 'diagrams/b.dg': 'fig b "B"\nnode x "X" view=a\n' });
    assert.equal(t.length, 1);
    assert.equal(t[0].children[0].children[0].state, 'repeat');
  });
});

describe('renameFigure', () => {
  it('changes the fig line, the links and the file name, nothing else', () => {
    const r = renameFigure(DECK, 'order', 'purchase');
    assert.deepEqual(r.moved, ['diagrams/order/order.dg', 'diagrams/order/purchase.dg']);
    assert.deepEqual(r.changed.sort(), ['diagrams/order/purchase.dg', 'diagrams/shop.dg']);
    assert.equal(r.files['diagrams/order/purchase.dg'], 'fig purchase "Inside order"\r\nnode s "Stock" view=stock\r\n');
    assert.equal(r.files['diagrams/shop.dg'], (DECK['diagrams/shop.dg'] as string).replace('about view=order" view=order ', 'about view=order" view=purchase '));
    assert.deepEqual(errors(r.files), []);
  });
  it('keeps a file name that was not the id; renames a view', () => {
    assert.equal(renameFigure(DECK, 'data', 'db').moved, undefined);
    assert.deepEqual(errors(renameFigure(DECK, 'data', 'db').files), []);
    assert.match(String(renameFigure(DECK, 'buy', 'purchase').files['diagrams/shop.dg']), /^view purchase "Buying"/m);
  });
  it('refuses a taken, unknown or impossible id', () => {
    assert.throws(() => renameFigure(DECK, 'order', 'orders'), /orders is taken \(diagrams\/orders\.dg\)/);
    assert.throws(() => renameFigure(DECK, 'order', 'buy'), /buy is taken/);
    assert.throws(() => renameFigure(DECK, 'nope', 'x'), /no figure nope/);
    assert.throws(() => renameFigure(DECK, 'order', '../x'), /not an id/);
  });
});

describe('files as people save them', () => {
  const TEXT = 'fig 주문 "주문 서비스"\nnode a "결제"\n';
  const utf16 = (be: boolean) => Uint8Array.from([be ? 0xfe : 0xff, be ? 0xff : 0xfe, ...[...TEXT].flatMap((c) => { const n = c.charCodeAt(0), b = [n & 255, n >> 8]; return be ? b.reverse() : b; })]);
  it('UTF-8 with a mark, UTF-16 and CP949 read as the same text', () => {
    const u8 = new TextEncoder().encode(TEXT);
    for (const b of [u8, Uint8Array.from([0xef, 0xbb, 0xbf, ...u8]), utf16(false), utf16(true)]) assert.equal(decodeText(b), TEXT);
    assert.equal(decodeText(Uint8Array.from([0xc1, 0xd6, 0xb9, 0xae])), '주문');
    assert.deepEqual(buildDeck({ 'deck.json': '\uFEFF{"title":"T"}', 'diagrams/a.dg': TEXT }).diagnostics, []);
  });
  it('a file name in decomposed Hangul is still its id', () => {
    assert.deepEqual(errors({ 'diagrams/top.dg': 'fig top\nnode a "A" view=주문\n', [`diagrams/${'주문'.normalize('NFD')}.dg`]: 'node x "X"\n' }), []);
  });
});

describe('one file in an editor', () => {
  it('finds the deck above it, at any depth', () => {
    const a = aroundFile('/w/docs/diagrams/order/a.dg', ['/w/docs/deck.json', '/w/docs/diagrams/top.dg', '/w/docs/diagrams/order/a.dg', '/w/docs/logos/x.svg', '/w/docs/dist/index.html', '/w/other/diagrams/z.dg', '/w/docs/readme.md']);
    assert.equal(a.root, '/w/docs/'); assert.equal(a.alone, false);
    assert.deepEqual([...a.files.values()].sort(), ['deck.json', 'diagrams/order/a.dg', 'diagrams/top.dg', 'logos/x.svg']);
    assert.equal(aroundFile('diagrams/a.dg', []).root, '');
  });
  it('without a deck: the file and what it opens beside it, nothing else', () => {
    const a = aroundFile('n/a.dg', ['n/a.dg', 'n/b.dg', 'n/c.dg', 'n/deep/d.dg']);
    assert.deepEqual([...a.files.values()], ['diagrams/a.dg', 'diagrams/b.dg', 'diagrams/c.dg']);
    const f = reachable({ 'diagrams/a.dg': 'fig x "A"\nnode n "N" view=b\n', 'diagrams/b.dg': 'fig b "B"\nnode n "N"\n', 'diagrams/c.dg': 'fig x "Other"\nnode n "N"\n' }, 'diagrams/a.dg');
    assert.deepEqual(Object.keys(f).sort(), ['diagrams/a.dg', 'diagrams/b.dg']);
  });
  it('the preview page runs only its own script and starts at the given figure', () => {
    const html = previewPage(buildDeck({ ...DECK, 'diagrams/lone.dg': 'fig lone "</script><script>x()</script>"\nnode x "<script>y()</script>"\n' }), { at: 'shop/order+s', nonce: 'abc', dark: true });
    assert.match(html, /script-src 'nonce-abc'/); assert.match(html, /data-theme="dark"/);
    assert.deepEqual(html.match(/<script[^>]*>/g), ['<script nonce="abc">']);
    assert.match(html, /<script nonce="abc">location\.hash="shop\/order\+s";/);
  });
  it('one figure on its own is drawn although its detail is elsewhere', () => {
    const r = renderFigure('fig a "A"\nnode x "X" view=elsewhere\n');
    assert.deepEqual(r.errors, []); assert.match(r.svg, /^<svg/);
  });
});
