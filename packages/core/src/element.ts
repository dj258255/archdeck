// <archdeck-figure>: one diagram from grammar text, on any web page. Importing this module defines the element.
//   <archdeck-figure src="pipeline.dg"></archdeck-figure>          the .dg file, fetched from the page's address
//   <archdeck-figure fig="core"><script type="text/plain">…</script></archdeck-figure>   grammar inline; fig= picks a figure or view
// Events (bubble out of the shadow root): archdeck-render, archdeck-error {errors}, archdeck-node {id} when a box is clicked.
import { buildDeck } from './deck/build.js';
import { decodeText } from './deck/bytes.js';
import { figureSVG } from './deck/export.js';
import { nodesOf } from './dom.js';

export interface RenderedFigure { svg: string; errors: string[] }

/** Grammar text to one standalone SVG (the first figure, or the figure or view named fig). */
export function renderFigure(text: string, o: { fig?: string; lang?: string; style?: string } = {}): RenderedFigure {
  const r = buildDeck({ 'deck.json': JSON.stringify({ title: '', lang: o.lang ?? 'en', ...(o.style ? { style: o.style } : {}) }), 'diagrams/figure.dg': text });
  const errors = r.diagnostics.filter((d) => (d.severity === 'error' && !d.link) || (d.file === 'deck.json' && d.message.startsWith('style'))).map((d) => (d.line ? `line ${d.line}: ${d.message}` : d.message));
  if (errors.length) return { svg: '', errors };
  const ids = Object.keys(r.figures);
  const f = r.figures[o.fig ?? ids[0] ?? ''];
  if (!f) return { svg: '', errors: [o.fig ? `no figure or view "${o.fig}" (have: ${ids.join(', ') || 'none'})` : 'no figure: start with fig id "Title"'] };
  return { svg: figureSVG(f, { logos: r.logos.ratios, logoUris: r.logos.uris, lang: r.config.lang, themeCSS: r.themeCSS, background: r.background }), errors: [] };
}

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
const STYLE = '<style>:host{display:block}svg{display:block;width:100%;height:auto}.err{margin:0;padding:8px 12px;border:1px solid #e03131;border-radius:8px;color:#c92a2a;font:13px/1.5 ui-monospace,monospace;white-space:pre-wrap}</style>';

// Node (no DOM): the class still loads so the module can be imported for renderFigure
const Base = (typeof HTMLElement === 'undefined' ? class {} : HTMLElement) as typeof HTMLElement;

export class ArchDeckFigure extends Base {
  static observedAttributes = ['src', 'fig', 'lang', 'figure-style'];
  #seq = 0;
  #watch?: MutationObserver;

  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' }).addEventListener('click', (e) => {
        const g = (e.target as Element).closest?.('.inode[data-id]');
        if (g) this.dispatchEvent(new CustomEvent('archdeck-node', { detail: { id: g.getAttribute('data-id') }, bubbles: true, composed: true }));
      });
    }
    // inline grammar may arrive after the element (parser still running) or change later
    this.#watch = new MutationObserver(() => { if (!this.hasAttribute('src')) void this.#render(); });
    this.#watch.observe(this, { childList: true, characterData: true, subtree: true });
    void this.#render();
  }
  disconnectedCallback() { this.#watch?.disconnect(); }
  attributeChangedCallback() { if (this.isConnected) void this.#render(); }

  async #render() {
    const seq = ++this.#seq;
    const src = this.getAttribute('src');
    let text = this.textContent ?? '';
    if (src) {
      try {
        const res = await fetch(new URL(src, document.baseURI));
        if (!res.ok) throw new Error(`${src}: HTTP ${res.status}`);
        text = decodeText(new Uint8Array(await res.arrayBuffer()));
      } catch (e) {
        if (seq === this.#seq) this.#show({ svg: '', errors: [e instanceof Error ? e.message : String(e)] });
        return;
      }
    } else if (!text.trim()) return; // nothing yet: the observer renders when the text arrives
    if (seq !== this.#seq) return; // a newer render started while fetching
    this.#show(renderFigure(text, { fig: this.getAttribute('fig') ?? undefined, style: this.getAttribute('figure-style') ?? undefined, lang: this.getAttribute('lang') || document.documentElement.lang || undefined }));
  }

  #show(r: RenderedFigure) {
    const root = this.shadowRoot!;
    if (r.errors.length) {
      root.replaceChildren(...nodesOf(`${STYLE}<pre class="err" role="alert">${esc(r.errors.join('\n'))}</pre>`));
      this.dispatchEvent(new CustomEvent('archdeck-error', { detail: { errors: r.errors }, bubbles: true, composed: true }));
      return;
    }
    root.replaceChildren(...nodesOf(STYLE + r.svg));
    this.dispatchEvent(new CustomEvent('archdeck-render', { bubbles: true, composed: true }));
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('archdeck-figure')) customElements.define('archdeck-figure', ArchDeckFigure);
