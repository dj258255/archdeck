// archdeck tree and rename: the figures of a folder as they open each other, and a new id for one of them.
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { figureTree, renameFigure, type DeckFiles, type TreeNode } from 'archdeck-core';

/** Columns a text takes in a terminal: Hangul, kana and CJK are two wide. */
const wide = (s: string) => [...s].reduce((n, c) => n + (/[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹯＀-｠￠-￦]/.test(c) ? 2 : 1), 0);

const NOTE: Record<string, string> = { repeat: '(shown above)', missing: 'no such figure', error: 'has errors, see check' };

/** One line per figure: title, id, file. Figures that nothing opens and that open nothing come last, under their own heading. */
export function treeText(tops: TreeNode[]): string {
  const alone = tops.length > 1 ? tops.filter((t) => !t.children.length) : [];
  const rows: { left: string; id: string; right: string }[] = [];
  const row = (n: TreeNode, lead: string) => rows.push({
    left: lead + (n.title || (n.state === 'missing' ? `[${n.box}]` : n.id)), id: n.id,
    right: [n.path, n.state ? NOTE[n.state] : ''].filter(Boolean).join('  '),
  });
  const walk = (n: TreeNode, pad: string) => n.children.forEach((c, k) => {
    const last = k === n.children.length - 1;
    row(c, `${pad}${last ? '└─ ' : '├─ '}`);
    walk(c, `${pad}${last ? '   ' : '│  '}`);
  });
  for (const t of tops) if (!alone.includes(t)) { row(t, ''); walk(t, ''); }
  const at = rows.length;
  for (const t of alone) row(t, '');
  const w1 = Math.max(0, ...rows.map((r) => wide(r.left))), w2 = Math.max(0, ...rows.map((r) => wide(r.id)));
  const lines = rows.map((r) => `${r.left}${' '.repeat(w1 - wide(r.left) + 2)}${r.id}${' '.repeat(w2 - wide(r.id) + 2)}${r.right}`.trimEnd());
  if (alone.length) lines.splice(at, 0, ...(at ? [''] : []), 'not opened from any box:');
  return lines.join('\n');
}

export function tree(files: DeckFiles, json: boolean): number {
  const t = figureTree(files);
  if (json) console.log(JSON.stringify(t, null, 1));
  else if (t.length) console.log(treeText(t));
  else { console.error('no figures: put .dg files under diagrams/'); return 1; }
  return 0;
}

/** Writes the renamed figure back; dry only says what would change. */
export function rename(dir: string, files: DeckFiles, from: string, to: string, dry: boolean): number {
  let r;
  try { r = renameFigure(files, from, to); } catch (e) { console.error((e as Error).message); return 1; }
  if (r.moved && existsSync(join(dir, r.moved[1])) && r.moved[0].toLowerCase() !== r.moved[1].toLowerCase()) { console.error(`${r.moved[1]} is already there`); return 1; }
  if (!dry) {
    if (r.moved) { mkdirSync(dirname(join(dir, r.moved[1])), { recursive: true }); renameSync(join(dir, r.moved[0]), join(dir, r.moved[1])); }
    for (const p of r.changed) writeFileSync(join(dir, p), r.files[p]);
  }
  if (r.moved) console.log(`${r.moved[0]} -> ${r.moved[1]}`);
  for (const p of r.changed) if (p !== r.moved?.[1]) console.log(`${p}: ${from} -> ${to}`);
  if (dry) console.log('nothing written (--dry-run)');
  return 0;
}
