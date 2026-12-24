// What an AI assistant needs from the command line: the grammar (guide), a check it can parse, icon search,
// the same as an MCP server over stdio (newline-delimited JSON-RPC, no dependency), and a hook that checks after an edit.
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { AI_GUIDE, type BuildResult, buildDeck, type DeckFiles, type Diagnostic, FIG_STYLES, ICON_NAMES } from 'archdeck-core';
import { logoWords } from 'archdeck-core/packs/logo';
import { lucideWords } from 'archdeck-core/packs/lucide';
import { tablerWords } from 'archdeck-core/packs/tabler';
import { readDeck, readText, withPretendard } from './files.js';
import { checkMarkdown, dgBlocks, findBlock, isMarkdown, writeInPlace } from './markdown.js';
import { run as renderRun } from './render.js';
import './packs.js';

export interface CheckResult {
  ok: boolean;
  diagnostics: Diagnostic[];
  figures: Record<string, { crossings: number; edgesThroughBoxes: number; labelsOnLines: number }>;
}

export function checkResult(r: Pick<BuildResult, 'diagnostics' | 'metrics'>): CheckResult {
  return {
    ok: r.diagnostics.length === 0,
    diagnostics: r.diagnostics,
    figures: Object.fromEntries(Object.entries(r.metrics).map(([id, m]) => [id, { crossings: m.crossings, edgesThroughBoxes: m.edge_through_node, labelsOnLines: m.zone_label_on_line }])),
  };
}

/** One .dg text on its own. Links to other files (view=, logos/) cannot be judged here, so they are not reported. */
export function checkText(text: string, name = 'diagram.dg'): BuildResult {
  const file = 'diagrams/checked.dg'; // any input name works, also stdin or a .txt
  const r = buildDeck({ [file]: text } as DeckFiles);
  const diagnostics = r.diagnostics.filter((d) => d.file === file && !d.link).map((d) => ({ ...d, file: name }));
  if (!diagnostics.length && !Object.keys(r.figures).length) diagnostics.push({ severity: 'error', file: name, message: 'no figure: start with fig id "Title"' });
  return { ...r, diagnostics };
}

/** The deck folder a .dg file belongs to: the parent of the nearest diagrams/ above it. */
function deckOf(file: string): string | undefined {
  for (let d = dirname(file); d !== dirname(d); d = dirname(d)) if (basename(d) === 'diagrams') return dirname(d);
  return undefined;
}

/** A folder, one .dg file, or the ```dg blocks of a Markdown file. A file inside a deck is judged with its neighbours (links, ids used twice): all of its own
 *  problems, and the errors of the other files. */
export function checkPath(path: string): Pick<BuildResult, 'diagnostics' | 'metrics'> {
  const at = resolve(path);
  if (!existsSync(at)) throw new Error(`no such file or folder: ${at}`);
  if (statSync(at).isDirectory()) return buildDeck(readDeck(at));
  if (isMarkdown(at)) return checkMarkdown(readText(at), basename(at));
  const deck = deckOf(at);
  if (!deck) return checkText(readText(at), basename(at));
  const own = relative(deck, at).split('\\').join('/').normalize('NFC');
  const r = buildDeck(readDeck(deck));
  return { ...r, diagnostics: r.diagnostics.filter((d) => d.severity === 'error' || d.file.normalize('NFC') === own) };
}

/** archdeck hook: Claude Code runs it after Edit and Write with the call as JSON on stdin. Exit code 2 hands stderr to the
 *  assistant, so it fixes the lines right away; no problems and other files stay silent. */
export function hook(input: string): number {
  let file: unknown;
  try { file = JSON.parse(input).tool_input?.file_path; } catch { console.error('archdeck hook reads the JSON of a PostToolUse hook on stdin'); return 1; }
  if (typeof file !== 'string' || !(/\.dg$/i.test(file) || isMarkdown(file)) || !existsSync(file)) return 0;
  const { diagnostics: ds } = checkPath(file);
  if (!ds.length) return 0;
  const more = ds.length - 20;
  console.error([`archdeck: problems after the edit of ${file}`, ...ds.slice(0, 20).map((d) => `${d.severity} ${d.file}${d.line ? `:${d.line}` : ''}: ${d.message}`), ...(more > 0 ? [`and ${more} more`] : [])].join('\n'));
  return 2;
}

/** Icon refs whose name or search words hold the word: built-in first, then names that start with it. */
export function findIcons(word: string, limit = 40): string[] {
  const q = word.trim().toLowerCase();
  if (!q) return [...ICON_NAMES];
  const packs: [string, Record<string, string[]>][] = [['tabler', tablerWords], ['lucide', lucideWords], ['logo', logoWords]];
  const rank = (name: string, words: string[]) => (name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : words.some((w) => w.toLowerCase().includes(q)) ? 3 : 9);
  return [
    ...ICON_NAMES.map((n) => [rank(n, []), n] as const),
    ...packs.flatMap(([p, W]) => Object.entries(W).map(([n, w]) => [rank(n, w), `${p}:${n}`] as const)),
  ].filter(([r]) => r < 9).sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, n]) => n);
}

// ---- MCP ----
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const str = (description: string, more: object = {}) => ({ type: 'string', description, ...more });
const TOOLS = [
  { name: 'guide', description: 'The archdeck diagram grammar on one page. Read it before writing a diagram.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'check', description: 'Checks a diagram and returns {ok, diagnostics with line numbers, figures with line crossings}. Give path for files on disk, source for text. Fix and repeat until diagnostics is empty.', inputSchema: { type: 'object', properties: { path: str('A .dg file, a folder with diagrams/, or a .md file with ```dg blocks'), source: str('The .dg text') } }, annotations: { readOnlyHint: true } },
  { name: 'render', description: 'Draws a diagram. Without output it returns a PNG image to look at (needs Chrome, Edge or Chromium). With output it writes that file.', inputSchema: { type: 'object', properties: { path: str('A .dg file, or a .md file with ```dg blocks'), source: str('The .dg text'), output: str('File to write: .svg .png .pdf .drawio .excalidraw .mmd .d2 .puml. An existing file is replaced'), fig: str('Figure or view id, default the first'), style: str('Look when the figure names none', { enum: [...FIG_STYLES] }) } }, annotations: { readOnlyHint: false } },
  { name: 'markdown', description: 'Updates the pictures of a Markdown file (a README, docs): draws every ```dg block to an SVG file and puts the image above the block, in the same file. The block stays, folded. Call it after editing a ```dg block; only what differs is written. Returns the files written.', inputSchema: { type: 'object', properties: { path: str('A .md file') }, required: ['path'] }, annotations: { readOnlyHint: false, idempotentHint: true } },
  { name: 'icons', description: 'Finds icon names for icon=. An empty word lists the built-in ones.', inputSchema: { type: 'object', properties: { word: str('English word, for example database') }, required: ['word'] }, annotations: { readOnlyHint: true } },
];
type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };
interface ToolResult { content: Content[]; isError?: boolean }
const text = (t: string, isError = false): ToolResult => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError } : {}) });

async function call(name: string, a: Record<string, unknown>): Promise<ToolResult | null> {
  if (name === 'guide') return text(AI_GUIDE);
  if (name === 'icons') { const l = findIcons(String(a.word ?? '')); return text(l.length ? l.join('\n') : 'no icon found; try another word or a built-in icon'); }
  if (name !== 'check' && name !== 'render' && name !== 'markdown') return null;
  const path = typeof a.path === 'string' && a.path ? a.path : undefined;
  if (name === 'markdown') {
    if (path === undefined || !isMarkdown(path) || !existsSync(path)) return text(`path must be an existing .md file: ${path}`, true);
    const notes: string[] = [], r = writeInPlace(resolve(path), { font: withPretendard, log: (m) => { notes.push(m); } });
    if (!r.blocks) return text(`no \`\`\`dg blocks in ${path}`, true);
    return text([...notes, ...(r.ok ? (r.changed.length ? r.changed : ['nothing to change']) : [])].join('\n'), !r.ok);
  }
  if (path === undefined && typeof a.source !== 'string') return text('give path (a .dg file) or source (the .dg text)', true);
  if (name === 'check') return text(JSON.stringify(checkResult(path === undefined ? checkText(a.source as string) : checkPath(path)), null, 1));
  if (path !== undefined && (!(/\.dg$/i.test(path) || isMarkdown(path)) || !existsSync(path))) return text(`path must be an existing .dg or .md file: ${path}`, true);
  let from = path ?? '-', src = path === undefined ? (a.source as string) : undefined;
  if (path !== undefined && isMarkdown(path)) {
    const md = readText(path), bad = checkMarkdown(md, basename(path)).diagnostics.filter((d) => d.severity === 'error');
    if (bad.length) return text(bad.map((d) => `error ${d.file}:${d.line}: ${d.message}`).join('\n'), true);
    const b = findBlock(md, typeof a.fig === 'string' ? a.fig : undefined);
    if (!b) return text(dgBlocks(md).length ? `no figure or view ${a.fig} in ${path}` : `no \`\`\`dg blocks in ${path}`, true);
    from = '-'; src = b.text; a = { ...a, fig: b.fig };
  }
  const log: string[] = [];
  const o = { fig: typeof a.fig === 'string' ? a.fig : undefined, style: typeof a.style === 'string' ? a.style : undefined, log: (m: string) => { log.push(m); } };
  if (typeof a.output === 'string' && a.output) {
    if (!/\.(svg|png|pdf|drawio|excalidraw|mmd|d2|puml)$/i.test(a.output)) return text('output must end in .svg .png .pdf .drawio .excalidraw .mmd .d2 or .puml', true);
    const code = await renderRun(from, resolve(a.output), o, src);
    return text(log.join('\n'), code !== 0);
  }
  const dir = mkdtempSync(join(tmpdir(), 'archdeck-'));
  try {
    const png = join(dir, 'figure.png');
    const code = await renderRun(from, png, o, src);
    const notes = log.filter((l) => l !== png).join('\n');
    if (code) return text(notes, true);
    return { content: [{ type: 'image', data: readFileSync(png).toString('base64'), mimeType: 'image/png' }, ...(notes ? [{ type: 'text' as const, text: notes }] : [])] };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

interface Rpc { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }

/** Answers one JSON-RPC message; null for notifications. */
export async function answer(m: Rpc, version: string): Promise<object | null> {
  const ok = (result: object) => ({ jsonrpc: '2.0', id: m.id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: m.id ?? null, error: { code, message } });
  if (typeof m !== 'object' || m === null || typeof m.method !== 'string') return fail(-32600, 'invalid request');
  if (m.id === undefined) return null;
  const p = m.params ?? {};
  if (m.method === 'initialize') {
    return ok({
      protocolVersion: VERSIONS.includes(String(p.protocolVersion)) ? p.protocolVersion : VERSIONS[0],
      capabilities: { tools: {} }, serverInfo: { name: 'archdeck', version },
      instructions: 'Architecture diagrams as text. Call guide once, edit the .dg file or the ```dg block of a .md file, call check with its path until diagnostics is empty, then render to look at it. After a ```dg block changed, call markdown to update its picture in the .md file.',
    });
  }
  if (m.method === 'ping') return ok({});
  if (m.method === 'tools/list') return ok({ tools: TOOLS });
  if (m.method === 'tools/call') {
    try {
      const r = await call(String(p.name), (p.arguments ?? {}) as Record<string, unknown>);
      return r ? ok(r) : fail(-32602, `unknown tool ${p.name}`);
    } catch (e) { return ok(text(e instanceof Error ? e.message : String(e), true)); }
  }
  return fail(-32601, `method not found: ${m.method}`);
}

/** Serves until stdin closes. Only protocol messages go to stdout. */
export async function mcp(version: string): Promise<number> {
  const send = (o: object) => process.stdout.write(JSON.stringify(o) + '\n');
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    let m: Rpc;
    try { m = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); continue; }
    const r = await answer(m, version);
    if (r) send(r);
  }
  return 0;
}
