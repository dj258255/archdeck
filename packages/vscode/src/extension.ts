// Archdeck in VS Code: a .dg file opens with its picture beside it, and ```dg blocks are pictures in the Markdown preview.
// Everything runs here, in the editor; nothing is sent anywhere.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { aroundFile, buildDeck, decodeText, deckText, embedFont, figureFiles, fontFaceCSS, koMessage, piecesFor, placeOf, previewPage, reachable, type BuildResult, type DeckFiles } from 'archdeck-core';
import '../../cli/src/packs.js';
import { deckPDF } from 'archdeck/pdf';
import { fenced } from './markdown.js';

const ko = vscode.env.language.startsWith('ko');
const T = ko
  ? { title: '그림', noFigure: '표시할 그림 없음', pdfFail: 'PDF를 만들지 못함', making: 'PDF 만드는 중', save: 'PDF로 저장' }
  : { title: 'Diagram', noFigure: 'No diagram to show', pdfFail: 'Could not make the PDF', making: 'Making the PDF', save: 'Save as PDF' };
const say = (m: string) => (ko ? koMessage(m) : m);
const WAIT = 150;
const isDg = (d?: vscode.TextDocument) => d?.languageId === 'archdeck';

interface Shown { uri: vscode.Uri; root: string; built: BuildResult; /** figure id -> file */ from: Map<string, vscode.Uri> }

export function activate(ctx: vscode.ExtensionContext) {
  const problems = vscode.languages.createDiagnosticCollection('archdeck');
  const fontDir = join(ctx.extensionPath, 'dist', 'fonts');
  const pieces = new Map<string, Uint8Array>();
  const font = (text: string): string => {
    const loaded: Record<string, Uint8Array> = {};
    for (const f of piecesFor(text)) {
      let b = pieces.get(f);
      if (!b) { b = new Uint8Array(readFileSync(join(fontDir, f))); pieces.set(f, b); }
      loaded[f] = b;
    }
    return fontFaceCSS(loaded);
  };

  /** The deck around a file, with what is typed but not saved yet. */
  const load = async (uri: vscode.Uri): Promise<Omit<Shown, 'uri'> & { files: DeckFiles }> => {
    const dir = uri.path.slice(0, uri.path.lastIndexOf('/')), deep = dir.lastIndexOf('/diagrams');
    const inDeck = deep >= 0 && /^\/diagrams(\/|$)/.test(dir.slice(deep));
    const base = uri.with({ path: (inDeck ? dir.slice(0, deep) : dir) || '/' });
    const found = await vscode.workspace.findFiles(new vscode.RelativePattern(base, inDeck ? '{deck.json,theme.css,diagrams/**/*.dg,logos/*,fonts/*.woff2}' : '*.dg'), null, 1000);
    const around = aroundFile(uri.path, found.map((u) => u.path));
    const open = new Map(vscode.workspace.textDocuments.map((d) => [d.uri.toString(), d]));
    let files: DeckFiles = {};
    await Promise.all([...around.files].map(async ([path, key]) => {
      const u = uri.with({ path }), doc = open.get(u.toString());
      if (doc) { files[key] = doc.getText(); return; }
      try { const b = await vscode.workspace.fs.readFile(u); files[key] = /\.(png|woff2)$/.test(key) ? b : decodeText(b); } catch { /* removed in the meantime */ }
    }));
    if (around.alone) files = reachable(files, around.files.get(uri.path)!);
    files['deck.json'] ??= JSON.stringify({ title: '', lang: Object.values(files).some((v) => typeof v === 'string' && /[가-힣]/.test(v)) ? 'ko' : 'en' });
    const built = buildDeck(files), back = new Map([...around.files].map(([p, k]) => [k, uri.with({ path: p })]));
    const from = new Map<string, vscode.Uri>();
    for (const f of figureFiles(files)) for (const id of [f.id, ...f.views.map((v) => v.id)]) if (!from.has(id)) from.set(id, back.get(f.path)!);
    // problems go to the files of this deck; those fixed since are cleared
    for (const [key, u] of back) {
      if (!key.endsWith('.dg')) continue;
      problems.set(u, built.diagnostics.filter((d) => d.file === key).map((d) => {
        const line = Math.max(0, (d.line ?? 1) - 1), x = new vscode.Diagnostic(new vscode.Range(line, 0, line, 999), say(d.message), d.severity === 'error' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
        x.source = 'archdeck';
        return x;
      }));
    }
    return { root: around.root, built, from, files };
  };

  // ---- the picture ----
  let panel: vscode.WebviewPanel | undefined, shown: Shown | undefined, at = '', path: string[] = [], turn = 0, drawn = false; // at: the place in the page (figures gone into, boxes open), path: its figures
  const nonce = randomBytes(16).toString('hex');
  const dark = () => [vscode.ColorThemeKind.Dark, vscode.ColorThemeKind.HighContrast].includes(vscode.window.activeColorTheme.kind);

  const draw = async (uri: vscode.Uri) => {
    const n = ++turn, d = await load(uri);
    if (n !== turn || !panel) return;
    // while a line is half typed its figure does not parse: the last picture stays
    if (shown?.root === d.root) for (const [id, f] of Object.entries(shown.built.figures)) if (!d.built.figures[id] && d.built.diagnostics.some((x) => x.severity === 'error')) { d.built.figures[id] = f; if (!d.from.has(id)) d.from.set(id, shown.from.get(id)!); }
    const same = shown?.uri.toString() === uri.toString(), own = [...d.from].find(([, u]) => u.path === uri.path)?.[0];
    const kept = same && at ? placeOf(at, d.built.figures) : null;
    path = kept ?? (own && own in d.built.figures ? [own] : Object.keys(d.built.figures).slice(0, 1));
    if (!kept) at = path.map(encodeURIComponent).join('/');
    shown = { uri, ...d };
    const title = d.built.figures[path[path.length - 1]]?.title;
    panel.title = title || T.title;
    const html = path.length ? embedFont(previewPage(d.built, { at, dark: dark(), nonce }), font(deckText(d.files, d.built.config.lang))) : '';
    const bad = d.built.diagnostics.filter((x) => x.severity === 'error').map((x) => `${x.file.replace(/^diagrams\//, '')}${x.line ? ':' + x.line : ''}: ${say(x.message)}`);
    void panel.webview.postMessage({ html, note: bad.length ? bad.slice(0, 3).join('\n') : html ? '' : T.noFigure });
  };

  const open = (uri: vscode.Uri, focus = false) => {
    if (!panel) {
      const p = panel = vscode.window.createWebviewPanel('archdeck.preview', T.title, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: !focus }, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
      let ready!: () => void;
      const wait = new Promise<void>((r) => { ready = r; });
      p.webview.onDidReceiveMessage((m: { ready?: boolean; drawn?: boolean; archdeck?: string }) => {
        if (m.ready) ready();
        if (m.drawn) drawn = true;
        const to = typeof m.archdeck === 'string' && shown ? placeOf(m.archdeck, shown.built.figures) : null;
        if (to && shown) { at = m.archdeck!; path = to; p.title = shown.built.figures[path[path.length - 1]]?.title || T.title; }
      });
      p.onDidDispose(() => { panel = undefined; shown = undefined; path = []; at = ''; drawn = false; });
      p.webview.html = frame(nonce);
      void wait.then(() => draw(uri));
    } else void draw(uri);
  };

  let timer: NodeJS.Timeout | undefined;
  const later = (uri: vscode.Uri) => {
    clearTimeout(timer);
    timer = setTimeout(() => { void (panel && shown ? draw(shown.uri) : load(uri)); }, WAIT);
  };

  // ---- when a .dg file comes to the front ----
  const seen = new Set<string>();
  const front = (e?: vscode.TextEditor) => {
    if (!e || !isDg(e.document) || !(vscode.window.tabGroups.activeTabGroup.activeTab?.input instanceof vscode.TabInputText)) return; // not in a diff
    const uri = e.document.uri, key = uri.toString();
    if (panel) { seen.add(key); if (shown?.uri.toString() !== key) void draw(uri); return; }
    // once per opened file: a picture that was closed stays closed
    if (!seen.has(key) && vscode.workspace.getConfiguration('archdeck').get('openPreview')) open(uri);
    else void load(uri);
    seen.add(key);
  };

  ctx.subscriptions.push(problems,
    vscode.window.onDidChangeActiveTextEditor(front),
    vscode.workspace.onDidChangeTextDocument((e) => { if (isDg(e.document) && e.contentChanges.length) later(e.document.uri); }),
    vscode.workspace.onDidCloseTextDocument((d) => { if (isDg(d)) seen.delete(d.uri.toString()); }),
    vscode.window.onDidChangeActiveColorTheme(() => { if (shown) void draw(shown.uri); }),
    vscode.commands.registerCommand('archdeck.preview', (u?: vscode.Uri) => { const uri = u ?? vscode.window.activeTextEditor?.document.uri; if (uri) open(uri); }),
    vscode.commands.registerCommand('archdeck.source', async () => {
      const u = shown?.from.get(path[path.length - 1]);
      if (u) await vscode.window.showTextDocument(u, { viewColumn: vscode.ViewColumn.One });
    }),
    vscode.commands.registerCommand('archdeck.pdf', async (u?: vscode.Uri, to?: vscode.Uri) => {
      const uri = u instanceof vscode.Uri && u.path.endsWith('.dg') ? u : shown?.from.get(path[0]) ?? vscode.window.activeTextEditor?.document.uri;
      if (!uri) return;
      const out = to ?? await vscode.window.showSaveDialog({ title: T.save, defaultUri: uri.with({ path: uri.path.replace(/\.dg$/, '.pdf') }), filters: { PDF: ['pdf'] } });
      if (!out) return;
      try {
        await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: T.making }, async () => {
          const d = await load(uri), first = [...d.from].find(([, x]) => x.path === uri.path)?.[0];
          const bytes = await deckPDF(d.built, { first, font: (h) => embedFont(h, font(deckText(d.files, d.built.config.lang))), browserPath: vscode.workspace.getConfiguration('archdeck').get<string>('browserPath') || undefined });
          await vscode.workspace.fs.writeFile(out, bytes);
        });
        if (!to) await vscode.env.openExternal(out);
      } catch (e) { void vscode.window.showErrorMessage(`${T.pdfFail}: ${e instanceof Error ? e.message : e}`); }
    }));
  const w = vscode.workspace.createFileSystemWatcher('**/*.dg');
  ctx.subscriptions.push(w, w.onDidCreate(later), w.onDidDelete((u) => { problems.delete(u); later(u); }), w.onDidChange(later));
  front(vscode.window.activeTextEditor);
  if (!existsSync(fontDir)) console.warn('archdeck: fonts missing, system fonts are used');

  return { extendMarkdownIt: (md: Parameters<typeof fenced>[0]) => fenced(md, font, say), /** for tests */ state: () => ({ open: !!panel, drawn, path, at, title: panel?.title, figures: Object.keys(shown?.built.figures ?? {}) }) };
}

/** The panel page: one frame per picture. A new picture loads behind the old one and takes its place when it is ready, so typing does not flicker. */
function frame(nonce: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src 'self' data: blob:; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
<style>html,body{margin:0;padding:0;height:100%;overflow:hidden}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
#note{position:absolute;z-index:2;left:12px;right:12px;bottom:12px;margin:0;padding:8px 12px;border:1px solid var(--vscode-inputValidation-errorBorder);border-radius:4px;background:var(--vscode-inputValidation-errorBackground);color:var(--vscode-foreground);font:12px/1.5 var(--vscode-editor-font-family);white-space:pre-wrap}#note[hidden]{display:none}</style></head>
<body><pre id="note" role="status" hidden></pre><script nonce="${nonce}">
const vs=acquireVsCodeApi(),note=document.getElementById('note');let cur=null,next=null;
addEventListener('message',e=>{const m=e.data;
  if(cur&&e.source===cur.contentWindow){if(m&&m.archdeck!==undefined)vs.postMessage({archdeck:m.archdeck});return}
  if(!m||m.html===undefined)return;
  note.textContent=m.note;note.hidden=!m.note;
  if(next)next.remove();next=null;
  if(!m.html){if(cur)cur.remove();cur=null;return}
  const f=next=document.createElement('iframe');f.style.visibility='hidden';f.sandbox='allow-scripts';
  f.onload=()=>{if(f!==next)return;f.style.visibility='';if(cur)cur.remove();cur=f;next=null;vs.postMessage({drawn:true})};
  f.srcdoc=m.html;document.body.append(f);
});
vs.postMessage({ready:true});
</script></body></html>`;
}
