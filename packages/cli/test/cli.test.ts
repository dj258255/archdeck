import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { browserPlaces, findBrowser, startError } from '../dist/chrome.js';

const here = dirname(fileURLToPath(import.meta.url));
const cli = resolve(here, '../dist/cli.js');
const root = resolve(here, '../../..');
const run = (...a: string[]) => spawnSync(process.execPath, [cli, ...a], { encoding: 'utf8' });
const browser = (() => { try { return findBrowser(); } catch { return null; } })();
const noBrowser = browser ? false : 'no Chrome, Edge or Chromium on this machine';

describe('archdeck CLI', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'archdeck-'));
  it('new + build', () => {
    assert.equal(run('new', join(tmp, 'd'), '--title', 'T', '--lang', 'ko').status, 0);
    assert.equal(existsSync(join(tmp, 'd', 'diagrams', 'overview.dg')), true);
    const b = run('build', join(tmp, 'd'), '--strict');
    assert.equal(b.status, 0);
    assert.ok(readFileSync(join(tmp, 'd', 'dist', 'index.html'), 'utf8').includes('<title>T</title>'));
  });
  it('new refuses a non-empty folder', () => {
    assert.equal(run('new', join(tmp, 'd')).status, 1);
  });
  it('builds the example with --strict', () => {
    const b = run('build', join(root, 'examples', 'web-service'), '--out', join(tmp, 'site'), '--strict');
    assert.ok(b.stderr.includes('0 errors, 0 warnings'), b.stderr);
    assert.equal(b.status, 0);
  });
  it('tree, rename and check on files in folders', () => {
    const d = join(tmp, 'nest'), put = (p: string, t: string) => { mkdirSync(dirname(join(d, p)), { recursive: true }); writeFileSync(join(d, p), t); };
    put('deck.json', '{"title":"T"}');
    put('diagrams/shop.dg', 'fig shop "쇼핑몰"\nnode a "주문" view=order\nnode b "DB" view=data\n');
    put('diagrams/order/order.dg', 'fig order "주문 안"\nnode x "X"\n');
    put('diagrams/data/tables.dg', 'fig data "Tables"\nnode x "X"\n');
    put('diagrams/batch.dg', 'fig batch "Batch"\nnode x "X"\n');
    const t = run('tree', d).stdout;
    assert.equal(t, [
      '쇼핑몰      shop   diagrams/shop.dg', '├─ 주문 안  order  diagrams/order/order.dg', '└─ Tables   data   diagrams/data/tables.dg',
      '', 'not opened from any box:', 'Batch       batch  diagrams/batch.dg', ''].join('\n'));
    assert.equal(JSON.parse(run('tree', d, '--json').stdout)[1].children[0].path, 'diagrams/order/order.dg');
    assert.equal(run('rename', 'order', 'orders', d, '--dry-run').status, 0);
    assert.equal(run('tree', d).stdout, t, 'a dry run writes nothing');
    const r = run('rename', 'order', 'orders', d);
    assert.equal(r.stdout, 'diagrams/order/order.dg -> diagrams/order/orders.dg\ndiagrams/shop.dg: order -> orders\n');
    assert.deepEqual(readdirSync(join(d, 'diagrams', 'order')), ['orders.dg']);
    assert.equal(run('check', d, '--strict').status, 0);
    assert.equal(run('rename', 'orders', 'data', d).status, 1);
    // without a folder: the one here, else docs/architecture
    assert.match(spawnSync(process.execPath, [cli, 'check'], { encoding: 'utf8', cwd: d }).stderr, /0 errors, 0 warnings/);
    assert.equal(spawnSync(process.execPath, [cli, 'tree'], { encoding: 'utf8', cwd: tmp }).status, 2);
    // a link to nothing fails the folder, not the file looked at alone
    put('diagrams/shop.dg', 'fig shop "S"\nnode a "A" view=nope\n');
    const c = run('check', d);
    assert.equal(c.status, 1);
    assert.match(c.stderr, /error diagrams\/shop\.dg:2: box a: unknown view nope/);
    assert.equal(run('check', join(d, 'diagrams', 'shop.dg'), '--strict').status, 0);
    assert.equal(run('render', '-i', join(d, 'diagrams', 'shop.dg'), '-o', join(tmp, 'shop.svg'), '--no-font').status, 0);
  });
  it('exports svg files', () => {
    assert.equal(run('export', join(root, 'examples', 'web-service'), '--format', 'svg', '--out', join(tmp, 'svg')).status, 0);
    assert.deepEqual(readdirSync(join(tmp, 'svg')).sort(), ['req.svg', 'web.svg']);
  });
  it('export html embeds Pretendard pieces unless --no-font', () => {
    const ex = join(root, 'examples', 'event-pipeline');
    assert.equal(run('export', ex, '--out', join(tmp, 'f.html')).status, 0);
    assert.equal(run('export', ex, '--no-font', '--out', join(tmp, 'nf.html')).status, 0);
    const f = readFileSync(join(tmp, 'f.html'), 'utf8');
    const nf = readFileSync(join(tmp, 'nf.html'), 'utf8');
    assert.match(f, /@font-face\{font-family:"Pretendard";font-weight:45 920;[^}]*data:font\/woff2;base64,/);
    assert.doesNotMatch(nf, /@font-face\{font-family:"Pretendard"/);
    assert.ok(f.length > nf.length);
  });
  it('export html stops on a ban hit', () => {
    writeFileSync(join(tmp, 'd', 'diagrams', 'x.dg'), 'fig x "X"\nnode a "/Users/someone/x"');
    const r = run('export', join(tmp, 'd'), '--out', join(tmp, 'share.html'));
    assert.equal(r.status, 1);
    assert.equal(existsSync(join(tmp, 'share.html')), false);
  });
  it('export png: one image per figure at --scale', { skip: noBrowser }, () => {
    const r = run('export', join(root, 'examples', 'web-service'), '--format', 'png', '--scale', '1', '--out', join(tmp, 'png'));
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(readdirSync(join(tmp, 'png')).sort(), ['req.png', 'web.png']);
    const png = readFileSync(join(tmp, 'png', 'web.png'));
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    const svg = readFileSync(join(tmp, 'svg', 'web.svg'), 'utf8');
    assert.equal(png.readUInt32BE(16), Number(svg.match(/<svg[^>]* width="(\d+)"/)![1]));
  });
  it('export pdf fails clearly when the browser path is wrong', () => {
    const r = run('export', join(root, 'examples', 'web-service'), '--format', 'pdf', '--browser-path', join(tmp, 'no-such-chrome'), '--out', join(tmp, 'x.pdf'));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /browser not found at/);
    assert.equal(existsSync(join(tmp, 'x.pdf')), false);
  });
  it('export --format mermaid|drawio writes one file per figure and view, with notes for what is lost', () => {
    const ex = join(root, 'examples', 'event-pipeline');
    const m = run('export', ex, '--format', 'mermaid', '--out', join(tmp, 'mmd'));
    assert.equal(m.status, 0, m.stderr);
    assert.deepEqual(readdirSync(join(tmp, 'mmd')).sort(), ['lake.mmd', 'pipe-core.mmd', 'pipe.mmd']);
    assert.match(readFileSync(join(tmp, 'mmd', 'pipe.mmd'), 'utf8'), /flowchart LR/);
    assert.match(m.stderr, /note: icons and logos are not kept/);
    assert.equal(run('export', ex, '--format', 'drawio', '--out', join(tmp, 'dio')).status, 0);
    assert.match(readFileSync(join(tmp, 'dio', 'pipe.drawio'), 'utf8'), /^<mxfile host="archdeck">/);
  });
  it('--theme adds a shared theme file to build and svg', () => {
    writeFileSync(join(tmp, 't.css'), ':root{--e-data:#123456}');
    const ex = join(root, 'examples', 'web-service');
    assert.equal(run('build', ex, '--theme', join(tmp, 't.css'), '--out', join(tmp, 'th')).status, 0);
    assert.match(readFileSync(join(tmp, 'th', 'index.html'), 'utf8'), /--e-data:#123456/);
    assert.equal(run('export', ex, '--format', 'svg', '--theme', join(tmp, 't.css'), '--out', join(tmp, 'thsvg')).status, 0);
    assert.match(readFileSync(join(tmp, 'thsvg', 'web.svg'), 'utf8'), /svg\.ifig\{--e-data:#123456\}/);
    assert.equal(run('build', ex, '--theme', join(tmp, 'none.css')).status, 2);
  });
  it('check exits 1 on grammar errors', () => {
    writeFileSync(join(tmp, 'd', 'diagrams', 'bad.dg'), 'fig bad\nnode a "A"\na -> b');
    const r = run('check', join(tmp, 'd'));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /error diagrams\/bad\.dg:3/);
  });
});

describe('import', () => {
  it('turns a Mermaid flowchart into grammar, notes what it drops, and the result checks clean', () => {
    const d = mkdtempSync(join(tmpdir(), 'ad-import-'));
    writeFileSync(join(d, 'flow.mmd'), 'graph TD\n  a[Shop] --> b[(Stock)]\n  style a fill:#f00\n');
    const r = run('import', join(d, 'flow.mmd'));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^fig flow "Imported diagram"$/m);
    assert.match(r.stdout, /^node b "Stock" col=c2 icon=storage$/m);
    assert.match(r.stderr, /note: line 3: style/);
    assert.match(r.stderr, /note: flowchart TD: drawn left to right/);
    const deck = join(d, 'deck');
    assert.equal(run('new', deck).status, 0);
    assert.equal(run('import', join(d, 'flow.mmd'), '--out', join(deck, 'diagrams', 'flow.dg')).status, 0);
    assert.equal(run('check', deck).status, 0);
    assert.equal(run('import', join(d, 'none.mmd')).status, 2);
  });
});

describe('local Markdown and moving decks between the web editor and folders', () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'ad-local-'));
  it('md: ```dg blocks become SVG files with fonts and image links; other blocks stay', () => {
    const d = tmp();
    writeFileSync(join(d, 'doc.md'), '# Doc\n\n```dg\nfig a "Alpha"\ncols x y\nnode p "P" col=x\nnode q "Q" col=y\np -> q\nview only "Only P" : p\n```\n\n```js\n1\n```\n\n~~~dg fig=only\nfig b "B"\ncols x\nnode p "P" col=x\nview only "Only P" : p\n~~~\n');
    const r = run('md', join(d, 'doc.md'));
    assert.equal(r.status, 0, r.stderr);
    const out = readFileSync(join(d, 'doc.out.md'), 'utf8');
    assert.equal(out, '# Doc\n\n![Alpha](doc-diagrams/a.svg)\n\n```js\n1\n```\n\n![Only P](doc-diagrams/only.svg)\n');
    const svg = readFileSync(join(d, 'doc-diagrams', 'a.svg'), 'utf8');
    assert.match(svg, /^<svg xmlns/);
    assert.match(svg, /@font-face/);
  });
  it('md: an error names the .md line and writes nothing', () => {
    const d = tmp();
    writeFileSync(join(d, 'bad.md'), 'text\n\n```dg\nfig a "A"\ncols x\nnode p "P" col=zz\n```\n');
    const r = run('md', join(d, 'bad.md'));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /bad\.md:6: .*unknown column zz/);
    assert.equal(existsSync(join(d, 'bad.out.md')), false);
    assert.equal(run('md', join(d, 'bad.md'), '--out', join(d, 'bad.md')).status, 2);
  });
  it('md --write: the picture goes above the block, which stays; a second run changes nothing', () => {
    const d = tmp(), f = join(d, 'README.md');
    const block = '```dg\nfig a "Alpha"\nnode p "P"\n```', shown = '````md\n```dg\nfig z "Only shown"\n```\n````';
    writeFileSync(f, `# Doc\r\n\r\n${block}\n\n${shown}\n\nend\n`.replace(/\r?\n/g, '\r\n'));
    assert.equal(run('md', f, '--check').status, 1);
    assert.equal(existsSync(join(d, 'README-diagrams')), false, '--check writes nothing');
    assert.equal(run('md', f, '--write').status, 0);
    const first = readFileSync(f, 'utf8');
    assert.equal(first.replace(/\r\n/g, '\n'), `# Doc\n\n<!-- archdeck:figure -->\n<a href="README-diagrams/a.svg#gh-light-mode-only"><img alt="Alpha" src="README-diagrams/a.svg"></a><a href="README-diagrams/a.dark.svg#gh-dark-mode-only" style="display:none"><img alt="Alpha" src="README-diagrams/a.dark.svg"></a>\n\n<details><summary>dg</summary>\n\n${block}\n\n</details>\n<!-- /archdeck:figure -->\n\n${shown}\n\nend\n`);
    assert.doesNotMatch(first, /[^\r]\n/, 'line ends are kept');
    assert.deepEqual([run('md', f, '--write').stdout, run('md', f, '--check').status, readFileSync(f, 'utf8')], ['', 0, first]);
    // an edited block: new picture and link; words written by hand around it stay
    writeFileSync(f, first.replace('fig a "Alpha"', 'fig b "Beta"').replace('<summary>dg<', '<summary>Source<').replace('a.svg">', 'a.svg" width="600">'));
    assert.equal(run('md', d, '--write').status, 0);
    const second = readFileSync(f, 'utf8');
    assert.match(second, /src="README-diagrams\/b\.svg" width="600"><\/a><a href="README-diagrams\/b\.dark\.svg#gh-dark-mode-only" style="display:none"><img alt="Beta" src="README-diagrams\/b\.dark\.svg" width="600"><\/a>/);
    assert.match(readFileSync(join(d, 'README-diagrams', 'b.svg'), 'utf8'), /fill="#ffffff"/);
    assert.match(readFileSync(join(d, 'README-diagrams', 'b.dark.svg'), 'utf8'), /fill="#0d1117"/);
    assert.match(second, /<summary>Source</);
    assert.equal(second.split('<!-- archdeck:figure -->').length, 2);
  });
  it('md --write: an image line of 0.1.1 gets the dark picture; blueprint has its own paper and needs none', () => {
    const d = tmp(), f = join(d, 'a.md');
    writeFileSync(f, '<!-- archdeck:figure -->\n![Old](a-diagrams/a.svg)\n\n```dg\nfig a "A & <B>"\nnode p "P"\n```\n<!-- /archdeck:figure -->\n\n```dg\nfig b "B" style=blueprint\nnode p "P"\n```\n\n```dg\nfig a.dark "C"\nnode p "P"\n```\n');
    assert.equal(run('md', f, '--write').status, 0);
    const t = readFileSync(f, 'utf8');
    assert.match(t, /<img alt="A &amp; &lt;B&gt;" src="a-diagrams\/a\.svg"><\/a>/);
    assert.doesNotMatch(t, /!\[Old\]/);
    assert.match(t, /!\[B\]\(a-diagrams\/b\.svg\)/);
    assert.deepEqual(readdirSync(join(d, 'a-diagrams')).sort(), ['a.dark-2.dark.svg', 'a.dark-2.svg', 'a.dark.svg', 'a.svg', 'b.svg']);
  });
  it('md --write: an error or an open block leaves the file alone', () => {
    const d = tmp();
    for (const [n, t] of [['err', '```dg\nfig a "A"\nx -> y\n```\n'], ['open', '```dg\nfig a "A"\nnode x "X"\n\ntext\n']]) {
      const f = join(d, `${n}.md`);
      writeFileSync(f, t);
      const r = run('md', f, '--write');
      assert.deepEqual([r.status, readFileSync(f, 'utf8'), existsSync(join(d, `${n}-diagrams`))], [1, t, false]);
      assert.match(r.stderr, new RegExp(`error .*${n}\\.md:`));
    }
  });
  it('an id cannot lead out of the output folder', () => {
    const d = tmp(), deck = join(d, 'in', 'deck');
    mkdirSync(join(deck, 'diagrams'), { recursive: true });
    for (const t of ['fig ../../evil "E"\nnode x "X"\n', 'fig a "A"\nnode x "X"\nview ..\\..\\evil "E" : x\n']) {
      writeFileSync(join(deck, 'r.md'), '```dg\n' + t + '```\n');
      writeFileSync(join(deck, 'diagrams', 'a.dg'), t);
      const md = run('md', join(deck, 'r.md'), '--write');
      assert.equal(md.status, 1);
      assert.match(md.stderr, /r\.md:\d+: id .*evil: use letters/);
      run('export', deck, '--format', 'svg');
      assert.deepEqual(readdirSync(d, { recursive: true }).map(String).filter((f) => f.includes('evil')), []);
    }
  });
  it('pack makes the web editor bundle; unpack restores it, and also reads a share link', async () => {
    const d = tmp();
    const deck = join(d, 'deck');
    assert.equal(run('new', deck, '--lang', 'ko').status, 0);
    mkdirSync(join(deck, 'logos'), { recursive: true });
    writeFileSync(join(deck, 'logos', 'x.png'), Buffer.from([137, 80, 78, 71, 1, 2, 3]));
    assert.equal(run('pack', deck, '--out', join(d, 'deck.archdeck.json')).status, 0);
    const j = JSON.parse(readFileSync(join(d, 'deck.archdeck.json'), 'utf8'));
    assert.equal(j.format, 'archdeck');
    assert.deepEqual(j.files['logos/x.png'], { b64: Buffer.from([137, 80, 78, 71, 1, 2, 3]).toString('base64') });
    assert.equal(run('unpack', join(d, 'deck.archdeck.json'), join(d, 'back')).status, 0);
    assert.deepEqual([...readFileSync(join(d, 'back', 'logos', 'x.png'))], [137, 80, 78, 71, 1, 2, 3]);
    assert.equal(readFileSync(join(d, 'back', 'deck.json'), 'utf8'), readFileSync(join(deck, 'deck.json'), 'utf8'));
    assert.equal(run('check', join(d, 'back')).status, 0);
    const { encodeDeck } = await import('archdeck-core');
    const code = await encodeDeck({ 'deck.json': '{"title":"S"}', 'diagrams/a.dg': 'fig a "A"\ncols x\nnode p "P" col=x\n' });
    assert.equal(run('unpack', `https://example.invalid/editor/#d=${code}`, join(d, 'link')).status, 0);
    assert.match(readFileSync(join(d, 'link', 'diagrams', 'a.dg'), 'utf8'), /^fig a/);
    writeFileSync(join(d, 'evil.archdeck.json'), JSON.stringify({ format: 'archdeck', version: 1, files: { '../escape.txt': 'x' } }));
    const evil = run('unpack', join(d, 'evil.archdeck.json'), join(d, 'evil'));
    assert.equal(evil.status, 1);
    assert.match(evil.stderr, /refused paths outside the folder/);
    assert.equal(existsSync(join(d, 'escape.txt')), false);
  });
  it('export pdf: one file, overview first, details below, boxes link to them', { skip: noBrowser }, () => {
    const out = join(tmp(), 'all.pdf');
    const r = run('export', join(root, 'examples', 'online-shop'), '--format', 'pdf', '--out', out);
    assert.equal(r.status, 0, r.stderr);
    const pdf = readFileSync(out).toString('latin1'), n = Number(/\((\d+) figures\)/.exec(r.stdout)![1]);
    assert.equal((pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length, n);
    assert.ok((pdf.match(/\/Subtype\s*\/Link/g) ?? []).length >= 2 * (n - 2), 'a link into and out of every detail');
    assert.ok(new Set(pdf.match(/\/MediaBox\s*\[[^\]]*\]/g)).size > 1, 'each page is as tall as its figure');
  });
  it('export pdf --each: one vector PDF per figure', { skip: noBrowser }, () => {
    const out = join(tmp(), 'figpdf');
    const r = run('export', join(root, 'examples', 'event-pipeline'), '--format', 'pdf', '--each', '--out', out);
    assert.equal(r.status, 0, r.stderr);
    const files = readdirSync(out).sort();
    assert.deepEqual(files, ['lake.pdf', 'pipe-core.pdf', 'pipe.pdf']);
    const pdf = readFileSync(join(out, 'pipe.pdf'));
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length, 1);
  });
});

describe('render: one figure without a deck folder (mermaid-cli style)', () => {
  const dg = 'fig a "Alpha"\ncols x y\nnode p "P" col=x\nnode q "Q" col=y\np -> q "w"\nview only "Only P" : p\n';
  const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'ad-render-')); writeFileSync(join(d, 'a.dg'), dg); return d; };
  it('-i a.dg writes a.svg next to it; -o picks the format from its extension', () => {
    const d = tmp();
    assert.equal(run('render', '-i', join(d, 'a.dg')).status, 0);
    assert.match(readFileSync(join(d, 'a.svg'), 'utf8'), /^<svg xmlns/);
    assert.equal(run('render', '-i', join(d, 'a.dg'), '-o', join(d, 'o', 'a.excalidraw')).status, 0);
    assert.equal(JSON.parse(readFileSync(join(d, 'o', 'a.excalidraw'), 'utf8')).type, 'excalidraw');
    assert.equal(run('render', '-i', join(d, 'a.dg'), '-o', join(d, 'a.mmd')).status, 0);
    assert.match(readFileSync(join(d, 'a.mmd'), 'utf8'), /flowchart/);
  });
  it('stdin to stdout, --fig picks a view, errors name the line', () => {
    const r = spawnSync(process.execPath, [cli, 'render', '-i', '-', '-o', '-', '--fig', 'only'], { input: dg, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal((r.stdout.match(/class="inode/g) ?? []).length, 1);
    const bad = spawnSync(process.execPath, [cli, 'render', '-i', '-', '-o', '-'], { input: 'fig a "A"\ncols x\nnode p "P" col=zz\n', encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /stdin:3: .*unknown column zz/);
    assert.equal(run('render', '-i', join(tmp(), 'a.dg'), '--fig', 'nope').status, 1);
    assert.equal(run('render', '-i', join(tmp(), 'a.dg'), '-e', 'gif').status, 2);
  });
  it('-o x.png -b transparent gives an RGBA PNG; -o x.pdf one page', { skip: noBrowser }, () => {
    const d = tmp();
    assert.equal(run('render', '-i', join(d, 'a.dg'), '-o', join(d, 'a.png'), '-b', 'transparent', '-s', '1').status, 0);
    const png = readFileSync(join(d, 'a.png'));
    assert.equal(png[25], 6);
    assert.equal(run('render', '-i', join(d, 'a.dg'), '-o', join(d, 'a.pdf')).status, 0);
    assert.equal(readFileSync(join(d, 'a.pdf')).subarray(0, 5).toString(), '%PDF-');
  });
  it('--style gives a look to a figure that names none; a bad look stops', () => {
    const d = tmp();
    assert.equal(run('render', '-i', join(d, 'a.dg'), '-o', join(d, 's.svg'), '--style', 'sketch').status, 0);
    assert.match(readFileSync(join(d, 's.svg'), 'utf8'), /class="ifig s-sketch"/);
    const bad = run('render', '-i', join(d, 'a.dg'), '--style', 'neon');
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /style must be/);
  });
  it('Node API: import { run } from the CLI package', async () => {
    const d = tmp();
    const { run: render } = await import('archdeck');
    const logs: string[] = [];
    assert.equal(await render(join(d, 'a.dg'), join(d, 'api.svg'), { log: (m) => logs.push(m) }), 0);
    assert.match(readFileSync(join(d, 'api.svg'), 'utf8'), /^<svg/);
  });
});

describe('browser places', () => {
  it('Windows: per-user and both Program Files folders for Chrome and Edge, .exe names on PATH', () => {
    const env = { PROGRAMFILES: 'C:\\Program Files', 'PROGRAMFILES(X86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' };
    const { known, onPath } = browserPlaces('win32', env);
    assert.deepEqual(known, [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Users\\u\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ]);
    assert.deepEqual(onPath, ['chrome.exe', 'msedge.exe']);
  });
  it('says what to do when the browser has no sandbox, and only then', () => {
    assert.match(startError(133, 'FATAL: zygote_host_impl_linux.cc No usable sandbox!'), /ARCHDECK_NO_SANDBOX=1/);
    assert.match(startError(1, 'Running as root without --no-sandbox is not supported.'), /ARCHDECK_NO_SANDBOX=1/);
    assert.doesNotMatch(startError(1, 'profile in use'), /SANDBOX/);
  });
  it('Linux: no fixed places, the usual names on PATH', () => {
    const { known, onPath } = browserPlaces('linux', {});
    assert.deepEqual(known, []);
    assert.ok(onPath.includes('chromium') && onPath.includes('google-chrome') && onPath.includes('microsoft-edge-stable'));
  });
});
