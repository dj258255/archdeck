// The figure page for a frame inside an editor (VS Code, Obsidian): opens at a figure, follows the editor's colours, runs
// only its own script and tells the frame around it where the reader went ({ archdeck: at }, the page's own address).
import type { BuildResult } from './build.js';
import { deckPage } from './export.js';

export interface PreviewOptions {
  /** Where to start: figure ids from the top down, then the boxes open there: `shop/order+cart`. */
  at?: string;
  dark?: boolean;
  /** Any random word: scripts without it do not run. */
  nonce: string;
}

export function previewPage(r: BuildResult, o: PreviewOptions): string {
  const csp = `default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'nonce-${o.nonce}'`;
  const tell = ";addEventListener('hashchange',()=>parent.postMessage({archdeck:location.hash.slice(1)},'*'));";
  const html = deckPage(r.mode ? r : { ...r, mode: o.dark ? 'dark' : 'light' }, tell);
  const at = html.lastIndexOf('<script>');
  return html.slice(0, at).replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">`)
    + `<script nonce="${o.nonce}">location.hash=${JSON.stringify(o.at ?? '').replace(/</g, '\\u003c')};` + html.slice(at + '<script>'.length);
}

/** The figure ids of a place in the page, or null when one of them is not (or no longer) in `figures`. */
export function placeOf(at: string, figures: Record<string, unknown>): string[] | null {
  try {
    const ids = at.split('+')[0].split('/').map(decodeURIComponent);
    return ids.every((id) => Object.hasOwn(figures, id)) ? ids : null;
  } catch { return null; }
}
