// Number helpers that reproduce Python behaviour so the TS layout matches the Python reference byte for byte.

/** Python round(x, nd): round half to even on the exact binary value. */
export function pyRound(x: number, nd = 0): number {
  if (!Number.isFinite(x)) return x;
  const fixed = x.toFixed(nd);
  // toFixed breaks exact ties upward (toward +inf). Detect an exact tie and fix it to even.
  const long = x.toFixed(Math.min(100, nd + 30));
  const tail = long.slice(long.length - 30);
  if (tail !== '5' + '0'.repeat(29)) return Number(fixed);
  const f = 10 ** nd;
  const lo = Math.floor(x * f);
  const hi = lo + 1;
  const pick = lo % 2 === 0 ? lo : hi;
  return pick / f;
}

/** Python f'{x:g}' (6 significant digits, trailing zeros removed). */
export function fmtG(x: number): string {
  if (x === 0) return Object.is(x, -0) ? '-0' : '0';
  if (!Number.isFinite(x)) return String(x);
  const e = x.toExponential(5);
  const [mant, expS] = e.split('e');
  const exp = Number(expS);
  if (exp < -4 || exp >= 6) {
    const m = mant.includes('.') ? mant.replace(/0+$/, '').replace(/\.$/, '') : mant;
    const sign = exp < 0 ? '-' : '+';
    const a = Math.abs(exp);
    return `${m}e${sign}${a < 10 ? '0' + a : a}`;
  }
  const s = x.toFixed(Math.max(0, 5 - exp));
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}

const KO = /[가-힣ㄱ-ㆎ一-鿿①-⑳]/u;

/** Text width estimate (CJK = 1em, capitals/digits .62em, others .53em, space .3em). */
export function txw(s: unknown, px: number): number {
  let w = 0;
  for (const c of String(s ?? '')) {
    w += KO.test(c) ? px : c === ' ' ? px * 0.3 : (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ? px * 0.62 : px * 0.53;
  }
  return w;
}

// Pretendard advance widths in 1/100 em (weight 650, the widest used in a figure), measured in Chrome
const ADV: Record<string, number> = {};
for (const g of ["20'", '23 ', '25ijl', '26I', '28,.:;·', '30!', '35|', '36f', '37/\\t', '38"()[]r{}「」', '45-_', '46^1', '48`–', '53*?s', '54JLxz', '55ak', '56Fcvy', '577e', '58E', '59hnou', '60gpq', '612bd', '62#5P', '63$BRSZ', '64&3689T', '65+04<=>~', '66K', '67X', '69Y', '70DU', '71ANV', '72CH', '73G', '75OQ', '81w', '83…', '87m', '88@M', '92→', '94%', '98W']) for (const c of g.slice(2)) ADV[c] = Number(g.slice(0, 2)) / 100;

/** Text width in Pretendard. txw is the Python reference's rougher (wider) estimate; use this where parity does not matter. */
export function textW(s: unknown, px: number): number {
  let w = 0;
  for (const c of String(s ?? '')) w += ADV[c] ?? (KO.test(c) ? 0.88 : 1);
  return w * px;
}

/** First index with the smallest key (Python min(..., key=)). */
export function argmin<T>(xs: T[], key: (x: T) => number): T {
  let best = xs[0];
  let bk = key(best);
  for (let i = 1; i < xs.length; i++) {
    const k = key(xs[i]);
    if (k < bk) { best = xs[i]; bk = k; }
  }
  return best;
}

/** First item with the largest key (Python max(..., key=)). */
export function argmax<T>(xs: T[], key: (x: T) => number): T {
  let best = xs[0];
  let bk = key(best);
  for (let i = 1; i < xs.length; i++) {
    const k = key(xs[i]);
    if (k > bk) { best = xs[i]; bk = k; }
  }
  return best;
}

export const max = (xs: number[]): number => xs.reduce((a, b) => (b > a ? b : a));
export const min = (xs: number[]): number => xs.reduce((a, b) => (b < a ? b : a));
export const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
