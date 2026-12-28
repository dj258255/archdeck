// A .dg can come from anyone (a README, a shared link): no value of it may become markup of the page.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildDeck, figureSVG } from '../dist/index.js';
import { renderFigure } from '../dist/element.js';

const BAD = ['x"><img/src=x/onerror=PWN()>', '"><img/src=x/onerror=PWN()>', "'><img/src=x/onerror=PWN()>", '"onload="PWN()'];
const RAW = /<img\/src|" ?onload="PWN/;
const two = 'node a "A"\nnode b "B"\n';
const node = ['icon', 'logo', 'st', 'tag', 'own', 'view', 'no', 'alt', 'ex', 'ev', 'col', 'row'], edge = ['k', 'g', 'gt', 'anc', 'via', 'from', 'to', 'd', 'no', 'in', 'out', 'step', 'ev'];
const cases: [string, (p: string) => string][] = [
  ...node.map((k): [string, (p: string) => string] => [`node ${k}`, (p) => `fig a "A"\nnode a "A" ${k}=${p}\nnode b "B"\na -> b "x"\n`]),
  ...edge.map((k): [string, (p: string) => string] => [`edge ${k}`, (p) => `fig a "A"\n${two}a -> b "x" lx=10 ly=10 ${k}=${p}\n`]),
  ...['lx', 'ly', 'gx', 'gy', 'rot'].map((k): [string, (p: string) => string] => [`edge ${k}`, (p) => `fig a "A"\n${two}a -> b "x" g=al lx=1 ly=1 gx=1 gy=1 ${k}=${p}\n`]),
  ['line end', (p) => `fig a "A"\n${two}a -> b "x" end=both k=${p}\n`],
  ['row box', (p) => `fig a "A" box=row flow\nnode a "A" st=${p}\nnode b "B"\na -> b "x" no=1 k=${p}\n`],
  ['table', (p) => `fig a "A"\ntable a "A" st=${p}\n  id int pk\ntable b "B"\n  a_id ${p} fk=a.id "${p.replaceAll('"', "'")}"\na -> b "x" k=${p}\n`],
  ['zone kind', (p) => `fig a "A"\n${two}zone z "Z" kind=${p} : a b\n`],
  ['sketch', (p) => `fig a "A" style=sketch\n${two}zone z "Z" kind=${p} : a b\na -> b "x" k=${p}\n`],
  ['ids', (p) => `fig a "A"\ncols ${p}\nnode ${p} "A" col=${p}\nzone ${p} "Z" : ${p}\n`],
  ['figure id', (p) => `fig ${p} "A"\n${two}`],
  ['legend', (p) => `fig a "A"\nnode a "A" st=${p}\nnode b "B"\nlegend line ${p} "x"\nlegend st ${p} "y"\na -> b "x" k=${p}\n`],
  ['texts', () => `fig a "<img/src=x>"\nnode a "<img/src=x>" "<img/src=x>"\nnode b "B"\nzone z "<img/src=x>" : a\na -> b "<img/src=x>" "<img/src=x>"\n`],
];

describe('values of a .dg never become markup', () => {
  for (const [name, dg] of cases) it(name, () => {
    for (const p of BAD) {
      assert.doesNotMatch(renderFigure(dg(p)).svg, RAW, p);
    }
  });
  it('a file name that stands in for the id', () => {
    for (const p of BAD) for (const look of ['', ' style=blueprint']) {
      const r = buildDeck({ 'deck.json': '{"title":"T"}', [`diagrams/${p.replaceAll('/', ' ')}.dg`]: `${look && `fig a "A"${look}\n`}${two}a -> b "x" end=both\n` });
      for (const f of Object.values(r.figures)) assert.doesNotMatch(figureSVG(f), /<img src|" ?onload="PWN/, p);
    }
  });
});
