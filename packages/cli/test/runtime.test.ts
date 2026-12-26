// Pages in a real browser (skipped without Chrome, Edge or Chromium): the figure page, the web component, the script tag.
import { createServer, type Server } from 'node:http';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildDeck, deckPage } from 'archdeck-core';
import { Browser, findBrowser } from '../dist/chrome.js';
import { readDeck } from '../dist/files.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const path = (() => { try { return findBrowser(); } catch { return null; } })();

describe('figure page (build, serve, export html)', { skip: path ? false : 'no Chrome, Edge or Chromium on this machine' }, () => {
  let b: Browser;
  const mouse = (type: string, x: number, y: number, extra: Record<string, unknown> = {}) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
  const press = async (x: number, y: number) => { await mouse('mousePressed', x, y, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', x, y, { clickCount: 1 }); };
  /** The middle of an element, once it is there and has stopped moving: a slow machine opens a box later. */
  const at = async (sel: string) => (await b.eval(`(async()=>{let was='',same=0;const end=performance.now()+5000;for(;;){const e=document.querySelector(${JSON.stringify(sel)}),r=e&&e.getBoundingClientRect(),p=r?[r.left+r.width/2,r.top+r.height/2]:null;same=p&&String(p)===was?same+1:0;was=String(p);if(same>=3)return p;if(performance.now()>end)throw new Error('not there or still moving: '+${JSON.stringify(sel)});await new Promise(q=>setTimeout(q,16))}})()`)) as [number, number];
  const shown = () => b.eval(`[...document.querySelectorAll('.fig')].filter(f=>f.offsetParent).map(f=>f.dataset.fig).join()`);
  const width = async () => Number(await b.eval(`document.querySelector('.fig:not([hidden]) svg.ifig').getBoundingClientRect().width`));
  const key = async (k: string) => { await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, ...(k === 'Enter' ? { text: '\r' } : {}) }); await b.eval('new Promise(r=>setTimeout(r,30))'); };

  before(async () => {
    b = await Browser.launch(path!);
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await b.open(deckPage(buildDeck(readDeck(resolve(root, 'examples', 'event-pipeline')))));
  });
  after(async () => { await b?.close(); });

  it('shows one figure; the names on top list figures no box opens', async () => {
    assert.equal(await shown(), 'pipe');
    assert.deepEqual(await b.eval(`[...document.querySelectorAll('#figs button')].map(x=>x.textContent)`), ['이벤트 파이프라인 일반형', '스트림 구간만']);
  });
  const wait = (ms: number) => b.eval(`new Promise(r=>setTimeout(r,${ms}))`);
  const BOX = '.fig:not([hidden]) [data-view]';
  const boxes = () => b.eval(`document.querySelectorAll('.fig:not([hidden]) .inode').length`);
  it('a click opens a view= box in place, a click on its mark folds it; both work from the keys', async () => {
    const n = Number(await boxes());
    await press(...await at(BOX));
    await wait(800);
    assert.equal(await shown(), 'pipe', 'still the same figure');
    assert.ok(Number(await boxes()) > n, 'the inside shows among the others');
    assert.match(String(await b.eval('location.hash')), /^#pipe\+\w+$/);
    assert.equal(await b.eval(`document.querySelectorAll('svg.ifig title').length`), 0, 'tooltips are the page\'s own');
    await press(...await at('.fig:not([hidden]) .fold'));
    await wait(500);
    assert.equal(Number(await boxes()), n);
    await b.eval(`document.querySelector(${JSON.stringify(BOX)}).focus()`);
    await key('Enter'); await wait(100);
    assert.ok(Number(await boxes()) > n);
    assert.ok(await b.eval(`!!document.activeElement.closest('svg.ifig')`), 'the focus stays in the picture');
    await key('Escape'); await wait(500);
    assert.equal(Number(await boxes()), n);
    assert.equal(await b.eval(`document.querySelector('#all').textContent`), '모두 펼치기');
    await b.eval(`document.querySelector('#all').click()`); await wait(100);
    assert.equal(await b.eval(`document.querySelector('#all').textContent`), '모두 접기');
    await b.eval(`document.querySelector('#all').click()`); await wait(500);
    assert.equal(Number(await boxes()), n);
  });
  it('in a narrow window an opened picture stays readable, around the opened box; fit shows all of it', async () => {
    await b.send('Emulation.setDeviceMetricsOverride', { width: 560, height: 800, deviceScaleFactor: 1, mobile: false });
    await wait(50);
    const scale = async () => Number(await b.eval(`(()=>{const s=document.querySelector('.fig:not([hidden]) svg.ifig');return s.getBoundingClientRect().width/s.viewBox.baseVal.width})()`));
    await press(...await at(BOX));
    await wait(800);
    assert.ok(await scale() > 0.41, String(await scale()));
    const [x] = await at('.fig:not([hidden]) .fexp');
    assert.ok(x > 0 && x < 560, `the opened box is in view: ${x}`);
    const [l, r] = (await b.eval(`(()=>{const q=document.querySelector('.fig:not([hidden]) p.flg').getBoundingClientRect();return [q.left,q.right]})()`)) as [number, number];
    assert.ok(l >= 0 && r <= 560, `the legend stays: ${l}..${r}`);
    await b.eval(`document.querySelector('#zoom [data-z=fit]').click()`);
    assert.ok(await scale() < 0.4, String(await scale()));
    await key('Escape');
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await wait(500);
  });
  it('a double click goes in, the path bar and Escape lead back', async () => {
    const p = await at(BOX);
    await press(...p);
    await mouse('mousePressed', ...p, { clickCount: 2, buttons: 1 }); await mouse('mouseReleased', ...p, { clickCount: 2 });
    await wait(400);
    assert.equal(await shown(), 'lake');
    assert.equal(await b.eval('location.hash'), '#pipe/lake');
    await press(...await at('.fig:not([hidden]) .path button'));
    await wait(50);
    assert.equal(await shown(), 'pipe');
    await b.eval(`document.querySelector(${JSON.stringify(BOX)}).dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true}))`);
    await wait(50);
    assert.equal(await shown(), 'lake');
    await key('Escape'); await wait(50);
    assert.equal(await shown(), 'pipe');
  });
  it('Ctrl + wheel zooms; a drag then pans and does not open the box; fit restores', async () => {
    const full = await width();
    const [x, y] = await at('.fig:not([hidden]) [data-view]');
    await mouse('mouseWheel', x, y, { deltaX: 0, deltaY: -60, modifiers: 2 });
    await b.eval('new Promise(r=>setTimeout(r,50))');
    assert.ok(await width() > full * 1.5, `${full} -> ${await width()}`);
    const [nx, ny] = await at('.fig:not([hidden]) [data-view]');
    assert.ok(Math.abs(nx - x) < 25 && Math.abs(ny - y) < 25, `the box under the pointer stays: ${x},${y} -> ${nx},${ny}`);
    const left = () => b.eval(`document.querySelector('.fig:not([hidden]) .pic').scrollLeft`);
    const before = Number(await left());
    await mouse('mousePressed', nx, ny, { clickCount: 1, buttons: 1 });
    await mouse('mouseMoved', nx + 60, ny, { buttons: 1 });
    await mouse('mouseReleased', nx + 60, ny, { clickCount: 1 });
    assert.equal(Number(await left()), before - 60);
    assert.equal(await shown(), 'pipe');
    await b.eval(`document.querySelector('#zoom [data-z=fit]').click()`);
    assert.equal(await width(), full);
  });
  it('a legend on the right (legend=right) stays in view too when a narrow window opens a box', async () => {
    await b.send('Emulation.setDeviceMetricsOverride', { width: 420, height: 800, deviceScaleFactor: 1, mobile: false });
    await b.open(deckPage(buildDeck(readDeck(resolve(root, 'examples', 'online-shop')))));
    await press(...await at(BOX));
    await wait(800);
    const [l, r, moved] = (await b.eval(`(()=>{const f=document.querySelector('.fig:not([hidden])'),q=f.querySelector('p.flg').getBoundingClientRect();return [q.left,q.right,f.querySelector('.pic').scrollLeft]})()`)) as number[];
    assert.ok(moved > 50, `the picture moved: ${moved}`);
    assert.ok(l >= 0 && r <= 420, `the legend stays: ${l}..${r}`);
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await b.open(deckPage(buildDeck(readDeck(resolve(root, 'examples', 'event-pipeline')))));
  });
  it('a broken address shows the first figure', async () => {
    await b.eval(`location.hash='%E0%A4%A'`);
    await b.eval('new Promise(r=>setTimeout(r,50))');
    assert.equal(await shown(), 'pipe');
  });
});

describe('<archdeck-figure> web component', { skip: path ? false : 'no Chrome, Edge or Chromium on this machine' }, () => {
  let b: Browser;
  let srv: Server;
  const dist = resolve(root, 'packages', 'core', 'dist');
  const dg = 'fig f "F"\ncols a b\nnode x "X" col=a\nnode y "Y" col=b\nx -> y k=data\nview only "Only X" : x';
  const page = `<!doctype html><html lang="en"><body>
<archdeck-figure id="inline"><script type="text/plain">${dg}</script></archdeck-figure>
<archdeck-figure id="file" src="/f.dg" fig="only"></archdeck-figure>
<archdeck-figure id="bad"><script type="text/plain">fig f "F"\ncols a\nnode x "X" col=zz</script></archdeck-figure>
<script type="module">import '/dist/element.js';</script></body></html>`;
  before(async () => {
    srv = createServer((req, res) => {
      const u = req.url ?? '/';
      const type = { '.js': 'text/javascript', '.html': 'text/html', '.dg': 'text/plain' }[extname(u)] ?? 'text/html';
      try {
        const body = u === '/' ? page : u === '/f.dg' ? dg : u.startsWith('/dist/') ? readFileSync(join(dist, u.slice(6))) : null;
        if (body === null) throw new Error('not found');
        res.writeHead(200, { 'content-type': type }).end(body);
      } catch { res.writeHead(404).end(); }
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    b = await Browser.launch(path!);
    const port = (srv.address() as { port: number }).port;
    await b.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    for (let k = 0; k < 100 && (await b.eval(`document.querySelectorAll('archdeck-figure').length === 3 && [...document.querySelectorAll('archdeck-figure')].every(e => e.shadowRoot && e.shadowRoot.querySelector('svg, .err'))`)) !== true; k++) await new Promise((r) => setTimeout(r, 50));
  });
  after(async () => { await b?.close(); srv?.close(); });

  const inShadow = (id: string, q: string) => b.eval(`document.getElementById('${id}').shadowRoot.querySelectorAll('${q}').length`);
  it('draws inline grammar, and a fetched .dg file with fig= picking a view', async () => {
    assert.equal(await inShadow('inline', 'svg.ifig .inode'), 2);
    assert.equal(await inShadow('file', 'svg.ifig .inode'), 1);
  });
  it('shows grammar errors in place', async () => {
    assert.match(String(await b.eval(`document.getElementById('bad').shadowRoot.querySelector('.err').textContent`)), /unknown column zz/);
  });
  it('a click on a box fires archdeck-node with its id; changing fig= redraws', async () => {
    const id = await b.eval(`new Promise(r => { const el = document.getElementById('inline'); el.addEventListener('archdeck-node', e => r(e.detail.id), { once: true }); el.shadowRoot.querySelector('.inode[data-id="y"] .fhit, .inode[data-id="y"]').dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); })`);
    assert.equal(id, 'y');
    await b.eval(`new Promise(r => { const el = document.getElementById('inline'); el.addEventListener('archdeck-render', r, { once: true }); el.setAttribute('fig', 'only'); })`);
    assert.equal(await inShadow('inline', 'svg.ifig .inode'), 1);
  });
});

describe('archdeck.min.js in a plain <script> tag (mermaid-style API), from file://', { skip: path ? false : 'no Chrome, Edge or Chromium on this machine' }, () => {
  let b: Browser;
  before(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ad-script-'));
    copyFileSync(resolve(root, 'packages', 'core', 'dist', 'archdeck.min.js'), join(dir, 'archdeck.min.js'));
    writeFileSync(join(dir, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><body>
<pre class="dg" id="a">fig a "A"\ncols x y\nnode p "P" col=x\nnode q "Q" col=y\np -> q</pre>
<pre><code class="language-dg" data-fig="only">fig b "B"\ncols x y\nnode p "P" col=x\nnode q "Q" col=y\nview only "Only P" : p</code></pre>
<pre class="dg" id="bad">fig c "C"\ncols x\nnode p "P" col=zz</pre>
<div class="later">fig d "D"\ncols x\nnode p "P" col=x</div>
<pre class="dg" id="bp" data-style="blueprint">fig g "G"\ncols x\nnode p "P" col=x</pre>
<script src="archdeck.min.js"></script></body></html>`);
    b = await Browser.launch(path!);
    await b.send('Page.navigate', { url: pathToFileURL(join(dir, 'index.html')).href });
    for (let k = 0; k < 100 && (await b.eval(`document.querySelectorAll('[data-processed]').length`)) !== 4; k++) await new Promise((r) => setTimeout(r, 50));
  });
  after(async () => { await b?.close(); });
  it('renders .dg and Markdown code blocks on load, data-fig picks a view, errors show in place', async () => {
    assert.equal(await b.eval(`document.querySelectorAll('#a svg .inode').length`), 2);
    assert.equal(await b.eval(`document.querySelectorAll('pre:not(.dg) svg .inode').length`), 1);
    assert.match(String(await b.eval(`document.querySelector('#bad [role=alert]').textContent`)), /unknown column zz/);
    assert.equal(await b.eval(`document.querySelector('.later svg')`), null);
    assert.equal(await b.eval(`document.querySelector('#bp > svg').classList.contains('s-blueprint')`), true);
  });
  it('run() with a selector renders more and skips what is done; render() and parse() match mermaid', async () => {
    await b.eval(`archDeck.run({ querySelector: '.later, .dg', suppressErrors: true })`);
    assert.equal(await b.eval(`document.querySelectorAll('.later svg .inode').length`), 1);
    assert.equal(await b.eval(`document.querySelectorAll('#a > svg').length`), 1);
    assert.match(String(await b.eval(`archDeck.render('x1', 'fig e "E"\\ncols x\\nnode p "P" col=x').then(r => r.svg.slice(0, 60))`)), /^<svg id="x1"/);
    assert.match(String(await b.eval(`archDeck.render('x2', 'fig e "E"\\ncols x\\nnode p "P" col=zz').catch(e => e.message)`)), /unknown column zz/);
    assert.deepEqual(await b.eval(`archDeck.parse('fig e "E"\\ncols x\\nnode p "P" col=x\\nview v "V" : p')`), { diagramType: 'archdeck', figures: ['e', 'v'] });
    assert.equal(await b.eval(`archDeck.parse('nonsense here', { suppressErrors: true })`), false);
  });
});

