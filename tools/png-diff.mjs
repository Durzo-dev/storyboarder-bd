// tools/png-diff.mjs — compares two screenshots, pixel by pixel, without any dependency.
//
// Used by tools/app-driver.mjs (`diff`) to measure a visual change with a witness: how many pixels
// changed between a « before » and an « after » screenshot, and where (the bounding box), plus an image of
// the difference to look at. Node built-ins only (zlib): the PNGs come from Chromium's screenshots, 8 bits
// per channel, RGB or RGBA, not interlaced; anything else is refused rather than misread.
//
//   node tools/png-diff.mjs before.png after.png [--out diff.png] [--tolerance 8]

import { inflateSync, deflateSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Decodes a PNG buffer to { width, height, data } (RGBA, 4 bytes per pixel). Throws on what it cannot read. */
export function decodePng(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 || !buffer.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error('not a PNG');
  }
  let offset = 8, width = 0, height = 0, depth = 0, colour = 0, interlace = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    const body = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4);
      depth = body[8]; colour = body[9]; interlace = body[12];
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  if (depth !== 8 || (colour !== 2 && colour !== 6) || interlace !== 0) {
    throw new Error(`unsupported PNG (depth ${depth}, colour type ${colour}, interlace ${interlace})`);
  }
  const channels = colour === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  if (raw.length !== (stride + 1) * height) throw new Error('truncated PNG');
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? pixels.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[x - channels] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw new Error(`unknown PNG filter ${filter}`);
      out[x] = v & 0xff;
    }
  }
  if (channels === 4) return { width, height, data: pixels };
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0, j = 0; i < pixels.length; i += 3, j += 4) {
    data[j] = pixels[i]; data[j + 1] = pixels[i + 1]; data[j + 2] = pixels[i + 2]; data[j + 3] = 255;
  }
  return { width, height, data };
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

/** Encodes { width, height, data } (RGBA) to a PNG buffer (filter 0 on every line). */
export function encodePng({ width, height, data }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) data.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * Compares two decoded images of the same size. A pixel counts as changed when one of its channels
 * differs by more than `tolerance` (0..255; antialiasing and JPEG-like noise stay under 8).
 * Returns { changed, total, ratio, box: {x, y, width, height}|null, image } — `image`: the « after » image
 * greyed, changed pixels in red.
 */
export function diffImages(before, after, { tolerance = 8 } = {}) {
  if (before.width !== after.width || before.height !== after.height) {
    throw new Error(`sizes differ: ${before.width}x${before.height} and ${after.width}x${after.height}`);
  }
  const { width, height } = after;
  const image = { width, height, data: Buffer.alloc(width * height * 4) };
  let changed = 0, minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let differs = false;
      for (let k = 0; k < 4; k++) if (Math.abs(before.data[i + k] - after.data[i + k]) > tolerance) differs = true;
      if (differs) {
        changed++;
        if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y;
        image.data[i] = 255; image.data[i + 1] = 0; image.data[i + 2] = 0;
      } else {
        const g = Math.round((after.data[i] + after.data[i + 1] + after.data[i + 2]) / 3 * 0.35 + 160);
        image.data[i] = g; image.data[i + 1] = g; image.data[i + 2] = g;
      }
      image.data[i + 3] = 255;
    }
  }
  const total = width * height;
  const box = changed ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 } : null;
  return { changed, total, ratio: changed / total, box, image };
}

/** The command line: prints the result as JSON, writes the difference image if asked. */
function main(argv) {
  const files = [], opts = { out: null, tolerance: 8 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') opts.out = argv[++i];
    else if (argv[i] === '--tolerance') opts.tolerance = Number(argv[++i]);
    else files.push(argv[i]);
  }
  if (files.length !== 2) {
    console.error('usage: node tools/png-diff.mjs before.png after.png [--out diff.png] [--tolerance 8]');
    process.exit(2);
  }
  const result = diffImages(decodePng(readFileSync(files[0])), decodePng(readFileSync(files[1])), opts);
  if (opts.out) writeFileSync(opts.out, encodePng(result.image));
  console.log(JSON.stringify({ changed: result.changed, total: result.total, ratio: result.ratio, box: result.box }));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main(process.argv.slice(2));
