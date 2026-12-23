// Icon packs: outside icon sets that a .dg can use as icon=<pack>:<name>.
// A pack only gets in when its license allows commercial use
// and it holds generic shapes, never product logos or trademarks.
// The packs themselves land in PACKS below (one file per pack under src/dg/icon-packs/, generated from the
// upstream release by scripts/icon-pack.mjs); until then the list is empty and only the built-in icons exist.

/** SPDX ids a pack may carry. */
export const ICON_LICENSES = ['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'CC0-1.0'] as const;

export interface IconPack {
  /** Prefix in icon=<id>:<name>; lower-case letters, digits and dashes. */
  id: string;
  name: string;
  /** SPDX id, one of ICON_LICENSES. */
  license: string;
  /** Copyright line to repeat in notices and in exported decks that use the pack. */
  copyright: string;
  /** Where the release came from (repository or package page) and which version. */
  source: string;
  version: string;
  /** viewBox of every icon in the pack, usually 0 0 24 24. */
  viewBox: string;
  /** Line icons take the figure's stroke; filled icons take currentColor as fill. */
  kind: 'stroke' | 'fill';
  /** name -> inner SVG markup (paths only). */
  icons: Record<string, string>;
}

/** Inner markup a pack icon may hold: drawing elements only (no script, links, images, styles or events). */
const SAFE = /^(\s*<(path|circle|ellipse|rect|line|polyline|polygon|g)\b[^<>]*?(\/>|>)\s*|\s*<\/(g)>\s*)*$/;
const ID = /^[a-z][a-z0-9-]*$/;
/** Icon names may start with a digit (Tabler: 3d-rotate, 2fa). */
const NAME = /^[a-z0-9][a-z0-9-]*$/;

/** Problems with a pack; empty when it can ship. */
export function checkPack(p: IconPack): string[] {
  const bad: string[] = [];
  if (!ID.test(p.id)) bad.push(`pack id must be lower-case letters, digits and dashes (got ${p.id})`);
  if (!(ICON_LICENSES as readonly string[]).includes(p.license)) bad.push(`pack ${p.id}: license ${p.license} is not allowed (${ICON_LICENSES.join(', ')})`);
  if (!p.copyright.trim()) bad.push(`pack ${p.id}: copyright line is empty`);
  if (!/^0 0 \d+ \d+$/.test(p.viewBox)) bad.push(`pack ${p.id}: viewBox must be "0 0 w h" (got ${p.viewBox})`);
  for (const [n, body] of Object.entries(p.icons)) {
    if (!NAME.test(n)) bad.push(`pack ${p.id}: icon name ${n} must be lower-case letters, digits and dashes`);
    if (!SAFE.test(body) || /\s(on\w+|href|xlink:href|style)\s*=/i.test(body)) bad.push(`pack ${p.id}: icon ${n} holds more than drawing elements`);
  }
  return bad;
}

const PACKS: IconPack[] = [];

/** Add a pack at run time (tests, and later packs a deck brings along). Throws when checkPack finds problems. */
export function registerIconPack(p: IconPack): void {
  const bad = checkPack(p);
  if (bad.length) throw new Error(bad.join('; '));
  const i = PACKS.findIndex((q) => q.id === p.id);
  if (i >= 0) PACKS[i] = p; else PACKS.push(p);
}

/** Packs that ship with this build. */
export function iconPacks(): readonly IconPack[] {
  return PACKS;
}

/** The line a picture or deck that uses a pack carries (ISC · MIT ask to keep the notice with copies). */
export function packCredit(p: IconPack): string {
  return `${p.name} ${p.version} icons, ${p.license}, ${p.copyright}, ${p.source}`;
}

/** The pack an icon reference names (icon=<pack>:<name>), if it is registered. */
export function packOf(ref: string, packs: readonly IconPack[] = PACKS): IconPack | undefined {
  const i = ref.indexOf(':');
  return i < 0 ? undefined : packs.find((p) => p.id === ref.slice(0, i));
}

/** What a figure carries for one pack icon: viewBox, kind and markup. */
export interface PackIcon { v: string; k: 'stroke' | 'fill'; b: string }

/** icon=<pack>:<name> -> the icon, or an error message. Names without a colon are built-in icons (null). */
export function resolvePackIcon(ref: string, packs: readonly IconPack[] = PACKS): PackIcon | string | null {
  const i = ref.indexOf(':');
  if (i < 0) return null;
  const pack = packs.find((p) => p.id === ref.slice(0, i));
  if (!pack) return `unknown icon pack ${ref.slice(0, i)} in icon=${ref} (${packs.length ? packs.map((p) => p.id).join(', ') : 'no packs installed yet'})`;
  const body = pack.icons[ref.slice(i + 1)];
  if (body === undefined) return `pack ${pack.id} has no icon ${ref.slice(i + 1)}`;
  return { v: pack.viewBox, k: pack.kind, b: body };
}

/** Icon pack notices as an HTML/SVG comment (no "--" inside). */
export function creditComment(lines: string[]): string {
  return `<!-- ${lines.map((l) => l.replace(/-{2,}/g, '-')).join('\n     ')} -->\n`;
}
