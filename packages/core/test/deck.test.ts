import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { buildDeck, deckPage, deckText, decodeDeck, embedFont, encodeDeck, exportDeck, figureSVG, fontFaceCSS, piecesFor, PRETENDARD, starterDeck } from '../dist/index.js';
import { readDeck, root } from './helpers.ts';

describe('starter deck', () => {
  it('builds without diagnostics', () => {
    const r = buildDeck(starterDeck('Hello', 'en'));
    assert.deepEqual(r.diagnostics, []);
    const html = deckPage(r);
    assert.ok(html.includes('<title>Hello</title>'));
    assert.match(html, /<section class="fig" data-fig="overview" data-title="Example overview">/);
    assert.match(html, /data-view="api"/);
    assert.doesNotMatch(html, /<!--(STYLES|FIGURES|SCRIPT)-->|\{\{/);
  });
  it('Korean UI strings', () => {
    const html = deckPage(buildDeck(starterDeck('안녕', 'ko')));
    assert.ok(html.includes('lang="ko"'));
    assert.ok(html.includes('aria-label="그림 목록"'));
  });
});

for (const name of ['web-service', 'event-pipeline']) {
  describe(`example ${name}`, () => {
    const files = readDeck(join(root, 'examples', name));
    const r = buildDeck(files);
    it('has no diagnostics', () => assert.deepEqual(r.diagnostics, []));
    it('lays out figures with no crossings and no edges through boxes', () => {
      for (const m of Object.values(r.metrics)) assert.deepEqual(m, { crossings: 0, edge_through_node: 0, zone_label_on_line: 0 });
    });
    it('exports a share file with no ban hits and no comments', () => {
      const s = exportDeck(files);
      assert.deepEqual(s.banHits, []);
      assert.ok(!s.html.includes('<!--'));
    });
    it('standalone SVG per figure', () => {
      for (const f of Object.values(r.figures)) {
        const svg = figureSVG(f, { lang: r.config.lang });
        assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
        assert.ok(svg.includes('<style>'));
        assert.ok(svg.endsWith('</svg>'));
        assert.equal((svg.match(/<text class="fn"/g) ?? []).length, f.nodes.length, 'every box keeps its name');
      }
    });
  });
}

describe('diagnostics', () => {
  it('grammar errors carry file and line', () => {
    const r = buildDeck({ ...starterDeck(), 'diagrams/bad.dg': 'fig bad\nnode a "A"\na -> nope' });
    assert.ok(r.diagnostics.some((d) => d.file === 'diagrams/bad.dg' && d.line === 3 && d.severity === 'error'));
  });
  it('missing logo', () => {
    const msgs = buildDeck({ 'diagrams/a.dg': 'fig a "A"\nnode x "X" logo=acme' }).diagnostics.map((d) => d.message).join('\n');
    assert.ok(msgs.includes('missing logo acme'), msgs);
  });
  it('files of old slide decks are named in one warning and stay out of the page', () => {
    const r = buildDeck({ ...starterDeck(), 'slides/00_x.html': 'OLDSLIDE', 'panels/p.json': '{', 'terms.json': '{}', 'plugins/a.js': 'OLDPLUGIN' });
    assert.deepEqual(r.diagnostics.map((d) => [d.severity, d.message.split(' (')[0]]), [['warning', 'not used any more: panels/, plugins/, slides/, terms.json']]);
    assert.doesNotMatch(deckPage(r), /OLDSLIDE|OLDPLUGIN/);
  });
});

describe('share', () => {
  it('ban patterns stop secrets and local paths', () => {
    const f = starterDeck();
    f['diagrams/x.dg'] = 'fig x "X"\nnode a "/Users/someone/notes" "SECRET-42"';
    f['deck.json'] = JSON.stringify({ title: 't', share: { ban: ['SECRET-\\d+'] } });
    const hits = exportDeck(f).banHits.map((h) => h.match);
    assert.ok(hits.includes('/Users/someone'));
    assert.ok(hits.includes('SECRET-42'));
  });
  it('figure texts cannot add markup or fill placeholders', () => {
    const html = deckPage(buildDeck({ 'deck.json': '{"title":"<b>T</b>"}', 'diagrams/a.dg': 'fig a "</script><script>alert(1)</script>"\nnode x "<!--SCRIPT-->{{TITLE}}"' }));
    assert.equal(html.match(/<script>/g)!.length, 1);
    assert.ok(!html.includes('<b>T</b>'));
    assert.ok(html.includes('&lt;!--SCRIPT--&gt;{{TITLE}}'));
  });
  it('theme.css notes stay out of the page; icon pack notices stay in', () => {
    const r = buildDeck({ ...starterDeck(), 'theme.css': '/* work note */:root{--acc:#111}' });
    r.figures.overview.credits = ['Pack X, ISC'];
    const html = deckPage(r);
    assert.ok(!html.includes('work note') && html.includes('--acc:#111'));
    assert.ok(html.includes('Pack X, ISC'));
  });
  it('logos are inlined as data URIs with their ratio', () => {
    const f = starterDeck();
    f['diagrams/l.dg'] = 'fig l "L"\nnode x "X" logo=acme';
    f['logos/acme.svg'] = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50"></svg>';
    const r = buildDeck(f);
    assert.equal(r.logos.ratios.acme, 4);
    assert.ok(deckPage(r).includes('data:image/svg+xml;base64,'));
  });
  it('encode / decode round trip', async () => {
    const f = { ...starterDeck(), 'logos/x.png': new Uint8Array([137, 80, 78, 71, 1, 2, 3]) };
    const s = await encodeDeck(f);
    assert.match(s, /^[A-Za-z0-9_-]+$/);
    const back = await decodeDeck(s);
    assert.equal(back['deck.json'], f['deck.json']);
    assert.deepEqual(Array.from(back['logos/x.png'] as Uint8Array), [137, 80, 78, 71, 1, 2, 3]);
  });
});

describe('default font (Pretendard pieces)', () => {
  it('has the 92 pieces of the dynamic subset', () => {
    assert.equal(PRETENDARD.pieces.length, 92);
  });
  it('picks only pieces holding the text characters', () => {
    assert.deepEqual(piecesFor(''), []);
    const ko = piecesFor('가');
    assert.equal(ko.length, 1);
    assert.ok(piecesFor('가나다라마바사 수집 API').length >= ko.length);
    assert.deepEqual(piecesFor('\u{1F600}'), []); // not in Pretendard
  });
  it('deckText covers the deck files and the interface strings', () => {
    const t = deckText(starterDeck('안녕', 'ko'), 'ko');
    assert.ok(t.includes('안녕'));
    assert.ok(t.includes('그림 목록'));
    assert.ok(t.includes('~'));
  });
  it('embeds faces into the first <style>', () => {
    const css = fontFaceCSS({ [PRETENDARD.pieces[3].file]: new Uint8Array([1, 2, 3]) });
    assert.match(css, /^\/\* Pretendard 1\.3\.9, Copyright .*Open Font License/);
    assert.match(css, /\n@font-face\{font-family:"Pretendard";font-weight:45 920;.*data:font\/woff2;base64,AQID.*unicode-range:U\+/);
    assert.equal(fontFaceCSS({}), '');
    const page = deckPage(buildDeck(starterDeck('x', 'en')));
    const html = embedFont(page, css);
    assert.ok(html.indexOf('@font-face{font-family:"Pretendard"') < html.indexOf('--fg:'));
    assert.equal(embedFont(page, ''), page);
  });
});
