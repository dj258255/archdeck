// The plugin in a real Obsidian, with a vault and a profile of its own that are removed afterwards (a window opens for a few seconds):
//   node test/app.mjs      SHOTS=<folder> also saves screenshots, CLICK=x,y clicks there in the picture first, DARK=1 the dark theme, NOTE=<file.md> another note
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), port = 21971, shots = process.env.SHOTS;
const exe = [process.env.OBSIDIAN, '/Applications/Obsidian.app/Contents/MacOS/Obsidian', '/usr/bin/obsidian', `${process.env.LOCALAPPDATA}\\Programs\\Obsidian\\Obsidian.exe`].find((p) => p && existsSync(p));
if (!exe) { console.error('Obsidian not found: set OBSIDIAN to its program file'); process.exit(2); }
const dir = mkdtempSync(join(tmpdir(), 'ado-')), vault = join(dir, 'vault'), at = (...p) => join(vault, ...p);
cpSync(join(root, '../../examples/online-shop'), at('구성도'), { recursive: true, filter: (f) => !/\/dist$/.test(f) });
mkdirSync(at('구성도/diagrams/주문'));
for (const f of ['order', 'stock']) renameSync(at(`구성도/diagrams/${f}.dg`), at(`구성도/diagrams/주문/${f}.dg`));
writeFileSync(at('노트.md'), process.env.NOTE ? readFileSync(process.env.NOTE) : `# 주문 처리\n\n노트 안에 쓴 그림.\n\n\`\`\`dg\n${readFileSync(at('구성도/diagrams/주문/stock.dg'), 'utf8')}\`\`\`\n\n\`\`\`dg\nfig a "A"\nnope\n\`\`\`\n`);
cpSync(join(root, 'dist'), at('.obsidian/plugins/archdeck'), { recursive: true });
writeFileSync(at('.obsidian/community-plugins.json'), '["archdeck"]');
if (process.env.DARK) writeFileSync(at('.obsidian/appearance.json'), '{"theme":"obsidian"}');
mkdirSync(join(dir, 'user'));
writeFileSync(join(dir, 'user/obsidian.json'), JSON.stringify({ vaults: { abcdef0123456789: { path: vault, ts: 1, open: true } }, updateDisabled: true }));
// a window behind others must keep drawing
const p = spawn(exe, [`--user-data-dir=${join(dir, 'user')}`, `--remote-debugging-port=${port}`, '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
let ws, seq = 0;
const calls = new Map();
const send = (method, params = {}) => new Promise((ok, no) => { const id = ++seq; calls.set(id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (code) => { const r = await send('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const until = async (what, code) => { for (const t = Date.now(); Date.now() - t < 30000;) { const v = await ev(code).catch(() => false); if (v) return v; await wait(125); } throw new Error(`waited for: ${what} (window ${await ev('return document.visibilityState').catch(() => 'gone')})`); };
const shot = async (name) => { if (shots) writeFileSync(join(shots, `obsidian-${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
const VIEW = `const v=app.workspace.getLeavesOfType('archdeck')[0]?.view;`;
const stop = setTimeout(() => p.kill(), 150000);
try {
  let page;
  for (let k = 0; k < 80 && !page; k++) { await wait(250); page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page' && x.url.startsWith('app://obsidian.md/index')), () => undefined); }
  assert.ok(page, 'the vault window');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data), c = calls.get(d.id); if (!c) return; calls.delete(d.id); if (d.error) c[1](new Error(d.error.message)); else c[0](d.result); };
  await until('the app', `return !!window.app?.workspace?.layoutReady`);
  await ev(`await app.plugins.setEnable(true);if(!app.plugins.plugins.archdeck)await app.plugins.enablePluginAndSave('archdeck');document.querySelectorAll('.modal-container').forEach(x=>x.remove())`);
  await until('the plugin', `return !!app.plugins.plugins.archdeck`);
  await ev(`await app.workspace.getLeaf().openFile(app.vault.getAbstractFileByPath('구성도/diagrams/shop.dg'))`);
  await until('the picture', `${VIEW}return !!v?.cur&&!v.next&&v.at==='shop'&&'stock' in v.built.figures`);
  console.log('ok a .dg file opens as its picture, folders read');
  await wait(900); await shot('open');
  if (process.env.CLICK) {
    const [x, y] = process.env.CLICK.split(',').map(Number);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    await until('a box open in place', `${VIEW}return v.at==='shop+order'`);
    console.log('ok a click opens the box in place');
    await wait(400); await shot('inside');
  }
  await ev(`${VIEW}v.area.hidden=false;v.area.value=v.area.value.replace('"로그"','"로그 모음"');v.area.dispatchEvent(new Event('input'))`);
  await until('saved', `return (await app.vault.adapter.read('구성도/diagrams/shop.dg')).includes('"로그 모음"')`);
  console.log('ok typing in the code is drawn and saved');
  await wait(600); await shot('code');
  await ev(`await app.workspace.getLeaf().openFile(app.vault.getAbstractFileByPath('노트.md'),{state:{mode:'preview'}})`);
  await until('a picture in the note', `const i=document.querySelector('.archdeck-img');return i&&i.complete&&i.naturalWidth>100`);
  const seen = `[...document.querySelectorAll('.archdeck-img')].filter(x=>x.offsetParent).map(x=>/archdeck-(light|dark)/.exec(x.className)[1]).join()`;
  for (const theme of process.env.DARK ? ['light', 'dark'] : ['dark', 'light']) {
    await ev(`document.body.classList.toggle('theme-dark',${theme === 'dark'});document.body.classList.toggle('theme-light',${theme !== 'dark'})`);
    assert.equal(await ev(`return ${seen}`), theme, `the ${theme} picture alone`);
  }
  if (!process.env.NOTE) await until('the error of the other block', `return [...document.querySelectorAll('.archdeck-in-note')].filter(x=>x.offsetParent).length===1`);
  console.log('ok a dg block in a note, and its error');
  await wait(500); await shot('note');
  await ev(`await app.commands.executeCommandById('archdeck:new')`);
  await until('a new file', `${VIEW}return v?.file?.extension==='dg'&&!!v.at`);
  console.log('ok new diagram command');
} catch (e) { console.error(`NO ${e.stack}`); if (ws) await shot('failed').catch(() => {}); process.exitCode = 1; } finally {
  clearTimeout(stop);
  const gone = new Promise((r) => { p.on('exit', r); });
  p.kill();
  await gone;
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
