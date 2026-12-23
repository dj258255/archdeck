// Figures with their boxes already open, for pictures that cannot be clicked (SVG, PNG): export --open.
import { everyBox, expandAll } from '../dg/expand.js';
import { layout } from '../dg/layout.js';
import type { BuildResult } from './build.js';
import { describe } from './build.js';
import { strings } from './l10n.js';

/** `r` with the named boxes open in every figure that has them ("all": every box with a detail, also inside details). */
export function openBoxes(r: BuildResult, open: 'all' | string[]): BuildResult {
  const find = (id: string) => r.specs[id], figures = { ...r.figures };
  for (const [id, spec] of Object.entries(r.specs)) {
    const c = expandAll(spec, open === 'all' ? everyBox(spec, find) : open, find);
    if (!c.opened.length) continue;
    const f = layout(c.spec, r.logos.ratios).figure;
    f.style = r.figures[id].style;
    f.desc = describe(c.spec, strings(r.config.lang));
    figures[id] = f;
  }
  return { ...r, figures };
}
