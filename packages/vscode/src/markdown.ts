// ```dg blocks in the Markdown preview. The picture goes in as an image, so nothing of a document becomes part of the page.
import { b64, buildDeck, embedFont, figureSVG, svgSize, themeOf } from 'archdeck-core';

export interface Token { info: string; content: string }
export type Rule = (tokens: Token[], i: number, ...rest: unknown[]) => string;
export interface MarkdownIt { renderer: { rules: Record<string, Rule | undefined> } }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// the editor colour of VS Code's own dark theme; it only shows behind the words on lines
const DARK_CSS = themeOf({ colors: { bg: '#1f1f1f' } }, () => {})[1];

export function blockHTML(text: string, info: string, font: (t: string) => string, say: (m: string) => string): string {
  const r = buildDeck({ 'deck.json': JSON.stringify({ title: '', lang: /[가-힣]/.test(text) ? 'ko' : 'en' }), 'diagrams/block.dg': text });
  const errors = r.diagnostics.filter((d) => d.severity === 'error' && !d.link);
  const want = info.match(/(?:^|\s)fig=(\S+)/)?.[1], f = r.figures[want ?? Object.keys(r.figures)[0] ?? ''];
  if (errors.length || !f) {
    const why = errors.length ? errors.map((d) => `${d.line ? `${d.line}: ` : ''}${say(d.message)}`).join('\n') : want ? `no figure or view ${want}` : 'no figure: start with fig id "Title"';
    return `<pre role="alert"><code>${esc(why)}\n\n${esc(text)}</code></pre>`;
  }
  const face = font(text + (f.desc ?? ''));
  const img = (cls: string, display: string, themeCSS: string) => {
    const svg = embedFont(figureSVG(f, { lang: r.config.lang, background: r.background, themeCSS }), face);
    return `<img class="${cls}" alt="${esc(f.desc || f.title || f.id)}" style="display:${display};width:${Math.round(svgSize(svg).w)}px;max-width:100%;height:auto" src="data:image/svg+xml;base64,${b64(new TextEncoder().encode(svg))}">`;
  };
  // no paper behind the pictures; preview.css swaps them in a dark theme (blueprint paints its own paper)
  return f.style === 'blueprint' ? `<p>${img('archdeck', 'block', r.themeCSS)}</p>\n` : `<p>${img('archdeck-light', 'block', r.themeCSS)}${img('archdeck-dark', 'none', DARK_CSS)}</p>\n`;
}

/** Remembers the last pictures: the preview draws every block again on each key. */
export function fenced<M extends MarkdownIt>(md: M, font: (t: string) => string, say: (m: string) => string): M {
  const old = md.renderer.rules.fence, done = new Map<string, string>();
  md.renderer.rules.fence = (tokens, i, ...rest) => {
    const t = tokens[i];
    if (!/^dg(\s|$)/.test(t.info.trim())) return old ? old(tokens, i, ...rest) : `<pre><code>${esc(t.content)}</code></pre>`;
    const key = `${t.info}\n${t.content}`;
    let html = done.get(key);
    if (html === undefined) {
      html = blockHTML(t.content, t.info, font, say);
      if (done.size > 60) done.clear();
      done.set(key, html);
    }
    return html;
  };
  return md;
}
