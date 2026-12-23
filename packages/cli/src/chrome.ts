// PDF and PNG through an installed Chrome, Edge or Chromium, driven over the DevTools protocol with Node's
// built-in WebSocket (Node 22+). No npm dependency: the browser is found on disk, never downloaded.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, win32 } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Where Chrome, Chromium and Edge usually live on this platform, in the order tried, then the names looked up on PATH. */
export function browserPlaces(platform: string = process.platform, env: Record<string, string | undefined> = process.env): { known: string[]; onPath: string[] } {
  const win = (base: string | undefined, fallback: string, rest: string) => win32.join(base ?? fallback, rest);
  const known: Record<string, string[]> = {
    darwin: [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ],
    win32: [
      win(env['PROGRAMFILES'], 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
      win(env['PROGRAMFILES(X86)'], 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
      ...(env['LOCALAPPDATA'] ? [win32.join(env['LOCALAPPDATA'], 'Google\\Chrome\\Application\\chrome.exe')] : []),
      win(env['PROGRAMFILES(X86)'], 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
      win(env['PROGRAMFILES'], 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe'),
    ],
  };
  const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable'];
  return { known: known[platform] ?? [], onPath: platform === 'win32' ? ['chrome.exe', 'msedge.exe'] : names };
}

export class BrowserError extends Error {}

/** What to do when the browser stops at once: on some Linux systems and in containers it cannot build its sandbox. */
export function startError(code: number | null, err: string): string {
  const hint = /no usable sandbox|without --no-sandbox/i.test(err)
    ? 'The browser cannot create its sandbox here (Ubuntu 23.10+ with a downloaded Chromium, or root in a container). '
      + 'Use Chrome from its .deb package, or set ARCHDECK_NO_SANDBOX=1 when every diagram comes from people you trust.\n'
    : '';
  return `browser exited (${code}): ${hint}${err.slice(-400)}`;
}

/** --browser-path, then CHROME_PATH, then the usual install places and PATH. A path given explicitly must exist. */
export function findBrowser(explicit?: string): string {
  const given = explicit ?? process.env.CHROME_PATH;
  if (given) {
    if (!existsSync(given)) throw new BrowserError(`browser not found at ${given}`);
    return given;
  }
  const { known, onPath } = browserPlaces();
  for (const p of known) if (existsSync(p)) return p;
  for (const dir of (process.env.PATH ?? '').split(delimiter)) for (const n of onPath) if (dir && existsSync(join(dir, n))) return join(dir, n);
  throw new BrowserError('no Chrome, Edge or Chromium found. Install one, or pass --browser-path <file> (or set CHROME_PATH)');
}

type Pending = { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void };

export class Browser {
  private ws!: WebSocket;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private session = '';
  private constructor(private proc: ChildProcess, private dir: string) {}

  static async launch(path: string, timeoutMs = 20000): Promise<Browser> {
    if (typeof WebSocket === 'undefined') throw new BrowserError(`PDF and PNG export need Node 22 or newer (this is ${process.version})`);
    const dir = mkdtempSync(join(tmpdir(), 'archdeck-chrome-'));
    const proc = spawn(path, ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars',
      ...(process.env.ARCHDECK_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
      '--remote-debugging-port=0', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    const b = new Browser(proc, dir);
    const url = await new Promise<string>((ok, fail) => {
      let err = '';
      const t = setTimeout(() => fail(new BrowserError(`browser did not start in ${timeoutMs} ms: ${err.slice(-400)}`)), timeoutMs);
      proc.on('error', (e) => { clearTimeout(t); fail(new BrowserError(`cannot start ${path}: ${e.message}`)); });
      proc.on('exit', (c) => { clearTimeout(t); fail(new BrowserError(startError(c, err))); });
      proc.stderr!.on('data', (d: Buffer) => {
        err += d.toString();
        const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
        if (m) { clearTimeout(t); ok(m[1]); }
      });
    }).catch((e) => { b.cleanup(); throw e; });
    b.ws = new WebSocket(url);
    await new Promise<void>((ok, fail) => { b.ws.onopen = () => ok(); b.ws.onerror = () => fail(new BrowserError('cannot connect to the browser')); });
    b.ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data)) as { id?: number; result?: Record<string, unknown>; error?: { message: string } };
      const p = msg.id === undefined ? undefined : b.pending.get(msg.id);
      if (!p) return;
      b.pending.delete(msg.id!);
      if (msg.error) p.reject(new BrowserError(msg.error.message)); else p.resolve(msg.result ?? {});
    };
    const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' }, false);
    b.session = String((await b.send('Target.attachToTarget', { targetId, flatten: true }, false)).sessionId);
    return b;
  }

  /** inPage: true = the page opened by launch, a string = another page's session (from attach), false = the browser. */
  send(method: string, params: Record<string, unknown> = {}, inPage: boolean | string = true): Promise<Record<string, unknown>> {
    const id = ++this.seq;
    const sessionId = typeof inPage === 'string' ? inPage : inPage ? this.session : '';
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  /** Evaluate an expression in the page, awaiting a promise; throws on a page exception. */
  async eval(expression: string, session: string = this.session): Promise<unknown> {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, session);
    if (r.exceptionDetails) throw new BrowserError(`page error: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`);
    return (r.result as { value?: unknown }).value;
  }

  /** Open a page from a string (written to a temporary file, so file size is not limited by a URL) and wait for load and fonts. */
  async open(html: string, name = 'page.html') {
    const file = join(this.dir, name);
    writeFileSync(file, html);
    await this.send('Page.navigate', { url: pathToFileURL(file).href });
    for (let k = 0; k < 300; k++) {
      if ((await this.eval('document.readyState')) === 'complete') break;
      await new Promise((r) => setTimeout(r, 50));
    }
    await this.eval('document.fonts.ready.then(() => true)');
  }

  async close() {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    // the browser writes to its profile until it has exited; removing the folder before that leaves half of it behind
    const gone = this.proc.exitCode !== null ? Promise.resolve() : new Promise((r) => this.proc.once('exit', r));
    try { await Promise.race([this.send('Browser.close', {}, false), wait(2000)]); } catch { /* already gone */ }
    await Promise.race([gone, wait(3000)]);
    this.cleanup();
  }

  private cleanup() {
    try { this.ws?.close(); } catch { /* not open */ }
    if (this.proc.exitCode === null) this.proc.kill();
    try { rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* the OS may hold files briefly; it is a temp dir */ }
  }
}

const bin = (r: Record<string, unknown>) => Buffer.from(String(r.data), 'base64');

/** One standalone SVG as a one-page vector PDF of its own size (text stays text, fonts embedded by Chrome). */
export async function svgPDF(b: Browser, svg: string, w: number, h: number): Promise<Buffer> {
  await b.open(`<!doctype html><meta charset="utf-8"><style>@page{size:${Math.ceil(w)}px ${Math.ceil(h)}px;margin:0}html,body{margin:0;background:#fff}svg{display:block}</style>${svg}`, 'figure.html');
  return bin(await b.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true }));
}

/** A page that sets its own page sizes (@page) as PDF; links inside the page stay links. */
export async function pagePDF(b: Browser, html: string): Promise<Buffer> {
  await b.open(html, 'document.html');
  return bin(await b.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, generateDocumentOutline: true, generateTaggedPDF: true }));
}

/** One standalone SVG as PNG at `scale` × its own size. */
export async function svgPNG(b: Browser, svg: string, w: number, h: number, scale: number, transparent = false): Promise<Buffer> {
  await b.send('Emulation.setDeviceMetricsOverride', { width: Math.ceil(w), height: Math.ceil(h), deviceScaleFactor: scale, mobile: false });
  if (transparent) await b.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await b.open(`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:${transparent ? 'transparent' : '#fff'}}svg{display:block}</style>${svg}`, 'figure.html');
  return bin(await b.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: h, scale: 1 } }));
}
