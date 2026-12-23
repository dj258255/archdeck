// A zip archive from { path: text or bytes }, for the editor extension files.
import { crc32, deflateRawSync } from 'node:zlib';

export function zip(files) {
  const parts = [], central = [];
  let at = 0;
  for (const [name, v] of Object.entries(files)) {
    const raw = Buffer.from(v), data = deflateRawSync(raw), path = Buffer.from(name);
    const h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt32LE(0x210000, 6); // UTF-8 names, deflate, 1980-01-01
    h.writeUInt32LE(crc32(raw), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(path.length, 22);
    parts.push(Buffer.from('PK\x03\x04'), h, path, data);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    central.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), h, tail, path);
    at += 30 + path.length + data.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(18), n = Object.keys(files).length;
  end.writeUInt16LE(n, 4); end.writeUInt16LE(n, 6); end.writeUInt32LE(dir.length, 8); end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, dir, Buffer.from('PK\x05\x06'), end]);
}
