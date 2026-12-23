// Turn an upstream icon release into an archdeck icon pack.
//   node scripts/icon-pack.mjs lucide <path to an unpacked lucide-static package>
//   node scripts/icon-pack.mjs tabler <path to an unpacked @tabler/icons package>
//   node scripts/icon-pack.mjs logo <path to an unpacked simple-icons package>
// Writes icon-packs/<id>/{pack.json,LICENSE} (read by scripts/notices.mjs) and src/packs/<id>.generated.ts.
// Only drawing elements are copied. Lucide and Tabler drop brand marks (no trademarks in the built-in icons);
// the logo pack is the one place for technology logos: off until the user turns it on, with a trademark notice.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const [id, from] = process.argv.slice(2);
const json = (f) => JSON.parse(readFileSync(join(from, f), 'utf8'));

// Brand marks, logos and coin symbols: left out whatever the pack license says.
const COINS = /bitcoin|ethereum|dogecoin|litecoin|solana|monero|tether|xrp/;
const SOURCES = {
  lucide: () => {
    const pkg = json('package.json');
    if (pkg.name !== 'lucide-static' || pkg.license !== 'ISC') throw new Error(`expected lucide-static under ISC, got ${pkg.name} ${pkg.license}`);
    const tags = json('tags.json');
    return {
      pkg, nodes: json('icon-nodes.json'), words: (n) => (tags[n] ?? []).slice(0, 8), brand: (n) => n === 'bitcoin',
      meta: {
        name: 'Lucide', license: 'ISC', source: 'https://lucide.dev', homepage: 'https://lucide.dev', author: 'Lucide Icons and Contributors',
        copyright: 'Copyright (c) Lucide Icons and Contributors; Feather-derived icons Copyright (c) 2013-present Cole Bemis (MIT)',
      },
    };
  },
  tabler: () => {
    const pkg = json('package.json');
    if (pkg.name !== '@tabler/icons' || pkg.license !== 'MIT') throw new Error(`expected @tabler/icons under MIT, got ${pkg.name} ${pkg.license}`);
    const info = json('icons.json');
    const copyright = readFileSync(join(from, 'LICENSE'), 'utf8').match(/Copyright \(c\)[^\n]*/)?.[0];
    if (!copyright) throw new Error('no copyright line in LICENSE');
    return {
      pkg, nodes: json('tabler-nodes-outline.json'),
      words: (n) => [...(info[n]?.tags ?? []).slice(0, 8), ...(info[n]?.category ? [info[n].category.toLowerCase()] : [])],
      brand: (n) => n.startsWith('brand-') || COINS.test(n),
      meta: { name: 'Tabler', license: 'MIT', source: 'https://tabler.io/icons', homepage: 'https://tabler.io/icons', author: 'Paweł Kuna', copyright },
    };
  },
  // Simple Icons: technology logos. The package is CC0; icons that name another license in its data are left out
  // (GPL, CC-BY, custom terms, and MIT or Apache ones whose own notices would have to travel with each icon).
  logo: () => {
    const pkg = json('package.json');
    if (pkg.name !== 'simple-icons' || pkg.license !== 'CC0-1.0') throw new Error(`expected simple-icons under CC0-1.0, got ${pkg.name} ${pkg.license}`);
    const data = json('data/simple-icons.json');
    const list = Array.isArray(data) ? data : data.icons;
    const by = Object.fromEntries(list.map((i) => [i.slug.replace(/_/g, '-'), i]));
    const nodes = {};
    for (const i of list) {
      const svg = readFileSync(join(from, 'icons', `${i.slug}.svg`), 'utf8');
      const d = [...svg.matchAll(/<path d="([^"]+)"\/>/g)].map((m) => m[1]);
      if (d.length !== 1 || !/viewBox="0 0 24 24"/.test(svg)) throw new Error(`${i.slug}: expected one path in a 24 box`);
      // icon names are lower-case letters, digits and dashes (a few slugs carry an underscore)
      nodes[i.slug.replace(/_/g, '-')] = [['path', { d: d[0] }]];
    }
    return {
      pkg, nodes,
      words: (n) => [by[n].title, ...(by[n].aliases?.aka ?? []).slice(0, 4)],
      // Apache-2.0 logos (Kafka, Spark, Flink, Airflow …) stay: their license text ships with the pack and pack.json names them
      brand: (n) => !!by[n].license && !['CC0-1.0', 'Apache-2.0'].includes(by[n].license.type),
      iconLicenses: (n) => by[n].license?.type === 'Apache-2.0' ? 'Apache-2.0' : null,
      extraLicense: `\n\n---\n\nIcons listed under iconLicenses in pack.json (Apache Software Foundation project logos and others) are under the Apache License 2.0:\n\n${readFileSync(join(here, 'scripts', 'licenses', 'Apache-2.0.txt'), 'utf8')}`,
      kind: 'fill', licenseFile: 'LICENSE.md', dropWord: 'icons under another license',
      meta: {
        name: 'Simple Icons', license: 'CC0-1.0', source: 'https://simpleicons.org', homepage: 'https://simpleicons.org', author: 'Simple Icons Collaborators',
        copyright: 'Simple Icons Collaborators (CC0-1.0); some logos Apache-2.0, see pack.json. Logos are trademarks of their owners; use them only to refer to the product.',
        trademarks: true,
      },
    };
  },
};
if (!SOURCES[id] || !from) { console.error(`usage: node scripts/icon-pack.mjs <${Object.keys(SOURCES).join('|')}> <unpacked package folder>`); process.exit(2); }
const src = SOURCES[id]();
const licence = readFileSync(join(from, src.licenseFile ?? 'LICENSE'), 'utf8') + (src.extraLicense ?? '');

const TAGS = new Set(['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);
const ATTRS = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'points', 'fill', 'stroke', 'opacity']);
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const icons = {}, words = {}, dropped = [];
for (const name of Object.keys(src.nodes).sort()) {
  if (src.brand(name)) { dropped.push(name); continue; }
  const parts = [];
  for (const [tag, attrs] of src.nodes[name]) {
    if (!TAGS.has(tag)) throw new Error(`${name}: element ${tag} is not a drawing element`);
    const a = Object.entries(attrs).filter(([k]) => k !== 'key');
    for (const [k] of a) if (!ATTRS.has(k)) throw new Error(`${name}: attribute ${k} is not expected`);
    parts.push(`<${tag} ${a.map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}/>`);
  }
  icons[name] = parts.join('');
  // a few search words per icon (the name itself is searched too)
  words[name] = src.words(name).filter((w) => w !== null && w !== undefined && w !== '').map(String);
}

for (const n of Object.keys(icons)) if (!/^[a-z0-9][a-z0-9-]*$/.test(n)) throw new Error(`${id}: icon name ${n} is not lower-case letters, digits and dashes`);
const iconLicenses = src.iconLicenses ? Object.fromEntries(Object.keys(icons).map((n) => [n, src.iconLicenses(n)]).filter(([, l]) => l)) : undefined;
const meta = { id, ...src.meta, version: src.pkg.version, licenseFile: 'LICENSE', icons: Object.keys(icons).length, ...(iconLicenses ? { iconLicenses } : {}), [src.kind === 'fill' ? 'droppedLicenses' : 'droppedBrands']: dropped };
const dir = join(here, 'icon-packs', id);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'pack.json'), JSON.stringify(meta, null, 2) + '\n');
writeFileSync(join(dir, 'LICENSE'), licence);
mkdirSync(join(here, 'src', 'packs'), { recursive: true });
writeFileSync(join(here, 'src', 'packs', `${id}.generated.ts`), `// Generated by scripts/icon-pack.mjs from ${src.pkg.name} ${src.pkg.version}. Do not edit.
// License: ${meta.license}, see icon-packs/${id}/LICENSE. ${dropped.length} ${src.dropWord ?? 'brand and coin marks'} left out.
import type { IconPack } from '../dg/icons.js';

export const ${id}: IconPack = ${JSON.stringify({ id, name: meta.name, license: meta.license, copyright: meta.copyright, source: meta.source, version: meta.version, viewBox: '0 0 24 24', kind: src.kind ?? 'stroke', icons })};

/** Search words per icon (from the pack's tags). */
export const ${id}Words: Record<string, string[]> = ${JSON.stringify(words)};
`);
console.log(`${id} ${src.pkg.version}: ${meta.icons} icons, ${dropped.length} ${src.dropWord ?? 'brand marks'} left out`);
