// What layout() adds on top of the reference: in every example, closed or opened box by box, labels stand clear of zone
// borders and lines, and no line runs along a border.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { everyBox, expandAll, layout, parse, type DgSpec, type Figure } from '../dist/index.js';
import { pathPts } from '../dist/dg/layout.js';
import { txw } from '../dist/dg/num.js';
import { root } from './helpers.ts';

type P = [number, number];
const sides = (v: P[], closed: boolean): [P, P][] => (closed ? v : v.slice(0, -1)).map((a, i) => [a, v[(i + 1) % v.length]]);

function faults(f: Figure): string[] {
  const out: string[] = [], edges = f.edges as unknown as { d: string; k: string; lb?: string; lx?: number; ly: number; anc?: string; no?: number | string }[];
  const borders = f.zones.flatMap((z) => sides(pathPts(z.d.replace(/Z.*/, '')) as P[], true)), lines = edges.map((e) => sides(pathPts(e.d) as P[], false));
  edges.forEach((e, i) => {
    for (const [a, b] of lines[i]) for (const [p, q] of borders) {
      const d = a[1] === b[1] ? 0 : 1;
      if ((p[1] === q[1] ? 0 : 1) !== d || Math.abs(a[1 - d] - p[1 - d]) > 5) continue;
      if (Math.min(Math.max(a[d], b[d]), Math.max(p[d], q[d])) - Math.max(Math.min(a[d], b[d]), Math.min(p[d], q[d])) > 40) out.push(`${e.lb ?? e.k}: along a border`);
    }
    if (!e.lb || e.lx === undefined) return;
    const w = txw(e.lb, 15) + (e.no ? 20 : 0), x = e.anc === 'start' ? e.lx : e.anc === 'end' ? e.lx - w : e.lx - w / 2, r = [x, e.ly - 12, x + w, e.ly + 3];
    const cut = ([a, b]: [P, P]) => Math.min(a[0], b[0]) < r[2] && Math.max(a[0], b[0]) > r[0] && Math.min(a[1], b[1]) < r[3] && Math.max(a[1], b[1]) > r[1];
    if (borders.some(cut)) out.push(`${e.lb}: on a border`);
    if (lines.some((l) => l.some(cut))) out.push(`${e.lb}: on a line`);
  });
  return out;
}

describe('labels and borders stay clear', () => {
  const at = join(root, 'examples');
  for (const name of readdirSync(at).filter((n) => !n.startsWith('.'))) {
    it(name, () => {
      const dir = join(at, name, 'diagrams'), specs = new Map<string, DgSpec>();
      for (const f of readdirSync(dir)) { const s = parse(readFileSync(join(dir, f), 'utf8'), f); specs.set(s.id as string, s); }
      const find = (v: string) => specs.get(v);
      for (const [id, s] of specs) {
        const boxes = everyBox(s, find);
        for (let n = 0; n <= boxes.length; n++) assert.deepEqual(faults(layout(expandAll(s, boxes.slice(0, n), find).spec).figure), [], `${id} with ${boxes.slice(0, n).join(' ') || 'nothing'} open`);
      }
    });
  }
  it('a zone inside another keeps its border apart, and reference: true leaves the figure as the reference draws it', () => {
    const s = parse('fig a "A"\ncols x y\nzone in "Inner" : p\nzone out "Outer" : p q\nnode p "P" col=x\nnode q "Q" col=y\np -> q\n');
    const left = (r: { figure: Figure }) => r.figure.zones.map((z) => Math.min(...(pathPts(z.d.replace(/Z.*/, '')) as P[]).map((p) => p[0]))).sort((a, b) => a - b);
    const [o, i] = left(layout(s)), [ro, ri] = left(layout(s, {}, { reference: true }));
    assert.ok(i - o >= 10 && ri - ro < 10);
  });
  it('a row read from right to left has straight lines; a line that closes a loop still goes around', () => {
    const head = 'fig a "A"\ncols x y\nnode p "P" col=x\nnode q "Q" col=y\n';
    const pts = (r: { figure: Figure }) => (r.figure.edges as unknown as { d: string }[]).map((e) => pathPts(e.d).length);
    assert.deepEqual(pts(layout(parse(`${head}q -> p\n`))), [2]);
    assert.ok(pts(layout(parse(`${head}q -> p\n`), {}, { reference: true }))[0] > 2);
    const [on, back] = pts(layout(parse(`${head}p -> q\nq -> p\n`)));
    assert.equal(on, 2);
    assert.ok(back > 2);
  });
});
