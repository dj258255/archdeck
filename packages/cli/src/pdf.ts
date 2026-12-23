// One PDF of a deck (the overview, then every detail below it) without the rest of the command line, for editor extensions.
import { outline, type BuildResult } from 'archdeck-core';
import { Browser, BrowserError, findBrowser, pagePDF } from './chrome.js';
import { documentHTML } from './document.js';

export { BrowserError };

/** first: that figure and what it opens; without it the whole deck. font: puts the letters into the page. */
export async function deckPDF(r: BuildResult, o: { first?: string; font?: (html: string) => string; browserPath?: string } = {}): Promise<Uint8Array> {
  const keep = new Set(outline(r.figures, o.first).map((x) => x.id));
  const part = { ...r, figures: Object.fromEntries(Object.entries(r.figures).filter(([id]) => keep.has(id))) };
  const b = await Browser.launch(findBrowser(o.browserPath));
  try { return await pagePDF(b, (o.font ?? ((h) => h))(documentHTML(part))); } finally { await b.close(); }
}
