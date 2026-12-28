// The extension in a real VS Code, with a profile of its own that is removed afterwards (a window opens for a few seconds):
//   node test/app.mjs      SHOTS=<folder> also saves screenshots, CLICK=x,y clicks there in the picture first, DARK=1 the dark theme, NOTE=<file.md> another note
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), ext = join(here, '..');
const app = [process.env.VSCODE, '/Applications/Visual Studio Code.app/Contents/MacOS/Code', '/usr/share/code/code', `${process.env.LOCALAPPDATA}\\Programs\\Microsoft VS Code\\Code.exe`].find((p) => p && existsSync(p));
if (!app) { console.error('VS Code not found: set VSCODE to its program file'); process.exit(2); }
const dir = mkdtempSync(join(tmpdir(), 'adv-')), deck = join(dir, 'deck'), shots = process.env.SHOTS, port = 21970;
cpSync(join(ext, '../../examples/online-shop'), deck, { recursive: true, filter: (f) => !/\/dist$/.test(f) });
mkdirSync(join(deck, 'diagrams/order'));
for (const f of ['order', 'stock']) renameSync(join(deck, `diagrams/${f}.dg`), join(deck, `diagrams/order/${f}.dg`));
writeFileSync(join(deck, 'note.md'), process.env.NOTE ? readFileSync(process.env.NOTE) : `# 주문 처리\n\n아래는 노트 안에 쓴 그림.\n\n\`\`\`dg\n${readFileSync(join(deck, 'diagrams/order/stock.dg'), 'utf8')}\`\`\`\n`);
mkdirSync(join(dir, 'user/User'), { recursive: true });
writeFileSync(join(dir, 'user/User/settings.json'), JSON.stringify({ 'workbench.startupEditor': 'none', 'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'extensions.autoUpdate': false, 'security.workspace.trust.enabled': false, 'workbench.colorTheme': process.env.DARK ? 'Default Dark Modern' : 'Default Light Modern', 'window.autoDetectColorScheme': false, 'chat.disableAIFeatures': true }));
const env = { ...process.env, SHOTS: shots ?? '' };
delete env.ELECTRON_RUN_AS_NODE;
const p = spawn(app, [deck, `--user-data-dir=${join(dir, 'user')}`, `--extensions-dir=${join(dir, 'ext')}`, `--extensionDevelopmentPath=${ext}`, `--extensionTestsPath=${join(here, 'host.cjs')}`, '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', ...(shots ? [`--remote-debugging-port=${port}`] : [])], { env, stdio: 'ignore' });
const code = new Promise((r) => { p.on('exit', r); });
const shoot = async () => {
  const want = join(shots, 'want');
  if (!existsSync(want)) return;
  const name = readFileSync(want, 'utf8'), t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  const got = new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data)); });
  if (name === 'click') {
    const [x, y] = process.env.CLICK.split(',').map(Number);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) ws.send(JSON.stringify({ id: 2, method: 'Input.dispatchMouseEvent', params: { type, x, y, button: 'left', clickCount: 1 } }));
    await new Promise((r) => { setTimeout(r, 300); });
    ws.close();
    unlinkSync(want);
    return;
  }
  ws.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } }));
  writeFileSync(join(shots, `vscode-${name}.png`), Buffer.from((await got).result.data, 'base64'));
  ws.close();
  unlinkSync(want);
};
let busy = false;
const tick = shots && setInterval(async () => { if (busy) return; busy = true; try { await shoot(); } catch { /* next time */ } busy = false; }, 200);
const stop = setTimeout(() => p.kill(), 180000);
const c = await code;
clearTimeout(stop); clearInterval(tick);
const out = join(deck, 'result.txt');
console.log(existsSync(out) ? readFileSync(out, 'utf8').trim() : 'no result');
rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
process.exitCode = c === 0 ? 0 : 1;
