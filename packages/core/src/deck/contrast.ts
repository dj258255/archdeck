// Colour contrast (WCAG 2.2, 1.4.3 text 4.5:1 and 1.4.11 non-text 3:1): https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio
// Used to warn when deck.json theme colours make text or lines hard to read.

const NAMED: Record<string, string> = { black: '#000000', white: '#ffffff', navy: '#000080' };

/** #rgb, #rrggbb (alpha ignored) or rgb()/rgba() → [r, g, b] 0-255; other forms (most names, hsl) → null. */
export function rgb(c: string): [number, number, number] | null {
  const s = NAMED[c.trim().toLowerCase()] ?? c.trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3,4})$/);
  if (m) return [0, 1, 2].map((i) => parseInt(m![1][i] + m![1][i], 16)) as [number, number, number];
  m = s.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1].slice(i, i + 2), 16)) as [number, number, number];
  m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return null;
}

/** Relative luminance (sRGB). */
export function luminance([r, g, b]: [number, number, number]): number {
  const f = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Contrast ratio 1-21, or null when a colour cannot be read. */
export function contrast(a: string, b: string): number | null {
  const x = rgb(a), y = rgb(b);
  if (!x || !y) return null;
  const [l1, l2] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** A background that needs light text and lines on it (they stand out more against it than dark ones). */
export function isDark(bg: string | undefined): boolean {
  const c = bg ? rgb(bg) : null;
  return c !== null && luminance(c) < 0.18;
}

/** Backgrounds to offer in a picker. Built-in text and lines keep their contrast on every one of them. */
export const BACKGROUNDS = ['#ffffff', '#f3f4f6', '#faf5ea', '#edf4fc', '#eef6f0', '#16171a', '#12233f'] as const;

/** Built-in token values (styles.css, figure layer) for each mode. */
export const THEME_DEFAULTS: Record<'light' | 'dark', Record<string, string>> = {
  light: { bg: '#ffffff', fg: '#16181b', sub: '#33373d', faint: '#5a5f66', acc: '#1c6fc4', 'e-data': '#0c8599', 'e-sync': '#e8590c', 'e-async': '#1c7ed6', 'e-ctrl': '#4b5a6e', bad: '#e03131', dg: '#2b8a3e', focus: '#495057' },
  dark: { bg: '#16171a', fg: '#ececee', sub: '#c9cad0', faint: '#a0a2aa', acc: '#5aa2e6', 'e-data': '#3bc9db', 'e-sync': '#ff922b', 'e-async': '#4dabf7', 'e-ctrl': '#a3b1c4', bad: '#ff6b6b', dg: '#69db7c', focus: '#ced4da' },
};
/** Tokens drawn on the background and the ratio they need: text 4.5, lines and marks 3. */
export const CONTRAST_NEED: Record<string, number> = { fg: 4.5, sub: 4.5, faint: 4.5, acc: 3, 'e-data': 3, 'e-sync': 3, 'e-async': 3, 'e-ctrl': 3, bad: 3, dg: 3, focus: 3 };

/** Pairs below the ratio once `set` is applied over the defaults of `mode`. Only pairs touching a set token are checked. */
export function lowContrast(mode: 'light' | 'dark', set: Record<string, string>): { token: string; ratio: number; need: number }[] {
  const t = { ...THEME_DEFAULTS[isDark(set.bg) ? 'dark' : mode], ...set };
  const out: { token: string; ratio: number; need: number }[] = [];
  for (const [k, need] of Object.entries(CONTRAST_NEED)) {
    if (!(k in set) && !('bg' in set)) continue;
    const r = contrast(t[k], t.bg);
    if (r !== null && r < need) out.push({ token: k, ratio: Math.round(r * 100) / 100, need });
  }
  return out;
}
