// archDeck in a plain <script> tag, shaped like mermaid's browser API so it is used the same way:
//   <script src="archdeck.min.js"></script>               (classic script: works from file:// too)
//   <pre class="dg">fig a "A" …</pre>                     rendered on page load
//   archDeck.initialize({ startOnLoad: false }); await archDeck.run({ querySelector: '.dg' });
//   const { svg } = await archDeck.render('id', text);
// Markdown renderers write ```dg blocks as <pre><code class="language-dg">: those are found too.
import { nodesOf } from './dom.js';
import { renderFigure } from './element.js';
import { DgError, parse as parseDg } from './dg/parse.js';

export { ArchDeckFigure, renderFigure } from './element.js';

export interface ArchDeckConfig {
  /** Render matching elements when the page has loaded. Default true. */
  startOnLoad?: boolean;
  /** Language of figure texts the renderer adds (en or ko). Default: the page's <html lang>. */
  lang?: string;
  /** Look of figures that do not name one: clean, sketch, mono or blueprint. data-style on an element wins. */
  style?: string;
}
export interface RunOptions {
  /** Default ".dg, pre > code.language-dg, pre > code.lang-dg". */
  querySelector?: string;
  /** Render these elements instead of querying. */
  nodes?: ArrayLike<HTMLElement>;
  /** Called after each figure with the id of the element that holds it. */
  postRenderCallback?: (id: string) => unknown;
  /** Log errors to the console instead of throwing. Errors are always shown in place of the figure. */
  suppressErrors?: boolean;
}

const DEFAULT_SELECTOR = '.dg, pre > code.language-dg, pre > code.lang-dg';
const config: Required<ArchDeckConfig> = { startOnLoad: true, lang: '', style: '' };
let seq = 0;

export function initialize(c: ArchDeckConfig = {}) {
  Object.assign(config, c);
}

const langOf = (el?: Element) => config.lang || el?.closest('[lang]')?.getAttribute('lang') || (typeof document !== 'undefined' ? document.documentElement.lang : '') || 'en';

/** Grammar text to one SVG string. fig picks a figure or view; errors reject with every message. */
export async function render(id: string, text: string, o: { fig?: string; style?: string } = {}): Promise<{ svg: string; diagramType: 'archdeck' }> {
  const r = renderFigure(text, { fig: o.fig, style: o.style || config.style || undefined, lang: langOf() });
  if (r.errors.length) throw new Error(r.errors.join('\n'));
  // the id goes on the root <svg>, as mermaid does, so a page can style or find it
  return { svg: r.svg.replace(/^<svg\b/, `<svg id="${id.replace(/[^\w-]/g, '')}"`), diagramType: 'archdeck' };
}

/** Checks the grammar only (no layout). Returns the figure ids, or false with suppressErrors. */
export async function parse(text: string, o: { suppressErrors?: boolean } = {}): Promise<{ diagramType: 'archdeck'; figures: string[] } | false> {
  try {
    const S = parseDg(text, 'figure.dg');
    return { diagramType: 'archdeck', figures: [S.id || 'figure', ...S.views.map((v) => v.id)] };
  } catch (e) {
    if (o.suppressErrors) return false;
    throw e instanceof DgError ? new Error(`line ${e.line}: ${e.message}`) : e;
  }
}

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/** Finds grammar blocks and replaces their text with figures. Elements already done carry data-processed and are skipped. */
export async function run(o: RunOptions = {}): Promise<void> {
  const found = o.nodes ? Array.from(o.nodes) : Array.from(document.querySelectorAll<HTMLElement>(o.querySelector ?? DEFAULT_SELECTOR));
  const errors: string[] = [];
  for (const el0 of found) {
    // a Markdown code block: draw in its <pre>, so the figure is not inside a monospace box
    const el = el0.tagName === 'CODE' && el0.parentElement?.tagName === 'PRE' ? el0.parentElement : el0;
    if (el.getAttribute('data-processed')) continue;
    el.setAttribute('data-processed', 'true');
    const text = el0.textContent ?? '';
    if (!el.id) el.id = `archdeck-${++seq}`;
    const r = renderFigure(text, { fig: el.getAttribute('data-fig') ?? el0.getAttribute('data-fig') ?? undefined, style: el.getAttribute('data-style') ?? el0.getAttribute('data-style') ?? (config.style || undefined), lang: langOf(el) });
    // keep the source on the element (a later run or an editor can read it back), like mermaid's data-processed blocks
    el.setAttribute('data-dg', text);
    if (r.errors.length) {
      errors.push(`${el.id}: ${r.errors.join('; ')}`);
      el.replaceChildren(...nodesOf(`<span role="alert" style="display:block;padding:8px 12px;border:1px solid #e03131;border-radius:8px;color:#c92a2a;font:13px/1.5 ui-monospace,monospace;white-space:pre-wrap">${esc(r.errors.join('\n'))}</span>`));
      continue;
    }
    el.replaceChildren(...nodesOf(r.svg));
    const svg = el.querySelector('svg');
    if (svg) Object.assign(svg.style, { maxWidth: '100%', height: 'auto', display: 'block' });
    if (el.tagName === 'PRE') Object.assign(el.style, { background: 'none', padding: '0', border: '0', whiteSpace: 'normal' });
    o.postRenderCallback?.(el.id);
  }
  if (errors.length) {
    if (o.suppressErrors) for (const m of errors) console.error(`archdeck: ${m}`);
    else throw new Error(errors.join('\n'));
  }
}

/** Runs on page load unless initialize({ startOnLoad: false }) came first (called in the same tick as the script). */
export function contentLoaded() {
  if (config.startOnLoad) void run({ suppressErrors: true });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', contentLoaded, { once: true });
  else setTimeout(contentLoaded, 0);
}
