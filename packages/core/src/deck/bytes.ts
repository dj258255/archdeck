// Byte helpers that work the same in browsers and Node (no Buffer, no fs).

/** Text of a file as people save it: UTF-8 (with or without a mark), UTF-16 with a mark, and old Korean Windows files
 *  (CP949), which are never valid UTF-8 once they hold Hangul. */
export function decodeText(u: Uint8Array): string {
  if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(u);
  if (u[0] === 0xfe && u[1] === 0xff) return new TextDecoder('utf-16be').decode(u);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { /* not UTF-8 */ }
  try { return new TextDecoder('euc-kr', { fatal: true }).decode(u); } catch { return new TextDecoder().decode(u); }
}

export function text(v: string | Uint8Array): string {
  return typeof v === 'string' ? v.replace(/^\uFEFF/, '') : decodeText(v);
}

export function bytes(v: string | Uint8Array): Uint8Array {
  return typeof v === 'string' ? new TextEncoder().encode(v) : v;
}

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function b64(u: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < u.length; i += 3) {
    const n = (u[i] << 16) | (u[i + 1] << 8) | u[i + 2];
    out += ABC[(n >> 18) & 63] + ABC[(n >> 12) & 63] + ABC[(n >> 6) & 63] + ABC[n & 63];
  }
  if (i < u.length) {
    const n = (u[i] << 16) | ((i + 1 < u.length ? u[i + 1] : 0) << 8);
    out += ABC[(n >> 18) & 63] + ABC[(n >> 12) & 63] + (i + 1 < u.length ? ABC[(n >> 6) & 63] : '=') + '=';
  }
  return out;
}

const MIME: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
export function dataUri(path: string, v: string | Uint8Array): string {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  return `data:${MIME[ext] ?? 'application/octet-stream'};base64,${b64(bytes(v))}`;
}

/** Width / height of an SVG (viewBox, then width/height) or PNG (IHDR). 1 when unknown. */
export function logoRatio(path: string, v: string | Uint8Array): number {
  if (path.toLowerCase().endsWith('.png')) {
    const u = bytes(v);
    if (u.length < 24) return 1;
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    const w = dv.getUint32(16), h = dv.getUint32(20);
    return h ? w / h : 1;
  }
  const t = text(v);
  const m = t.match(/viewBox="\s*[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)[ ,]+([\d.]+)/);
  if (m) return Number(m[1]) / Number(m[2]);
  const w = t.match(/<svg[^>]*\swidth="([\d.]+)/), h = t.match(/<svg[^>]*\sheight="([\d.]+)/);
  return w && h ? Number(w[1]) / Number(h[1]) : 1;
}
