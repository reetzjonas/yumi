import { deflateSync, inflateSync } from "node:zlib";

/**
 * Raw 8-bit RGBA pixels. Bun.Image has no raw pixel access, so pixels travel
 * through PNG: Bun encodes the decoded photo as PNG, this module unpacks it,
 * and the edited pixels go back to Bun.Image as PNG.
 */
export type Pixels = { width: number; height: number; data: Uint8Array };

const SIGNATURE = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
// Channels per PNG color type at bit depth 8: gray, RGB, gray+alpha, RGBA.
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

function paeth(a: number, b: number, c: number) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Decodes an 8-bit, non-interlaced PNG as written by Bun.Image. */
export function decodePng(png: Uint8Array): Pixels {
  if (!SIGNATURE.every((byte, i) => png[i] === byte))
    throw new Error("not a PNG");
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat: Uint8Array[] = [];
  for (let offset = 8; offset < png.length; ) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...png.subarray(offset + 4, offset + 8));
    const body = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      const [depth, colorType, , , interlace] = body.subarray(8, 13);
      channels = CHANNELS[colorType ?? -1] ?? 0;
      if (depth !== 8 || interlace !== 0 || channels === 0)
        throw new Error("unsupported PNG layout");
    } else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    offset += length + 12;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? (rows[out + i - channels] ?? 0) : 0;
      const b = y > 0 ? (rows[out - stride + i] ?? 0) : 0;
      const c =
        y > 0 && i >= channels ? (rows[out - stride + i - channels] ?? 0) : 0;
      const value = line[i] ?? 0;
      rows[out + i] =
        filter === 0
          ? value
          : filter === 1
            ? value + a
            : filter === 2
              ? value + b
              : filter === 3
                ? value + ((a + b) >> 1)
                : value + paeth(a, b, c);
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const s = p * channels;
    const gray = channels < 3;
    data[p * 4] = rows[s] ?? 0;
    data[p * 4 + 1] = rows[gray ? s : s + 1] ?? 0;
    data[p * 4 + 2] = rows[gray ? s : s + 2] ?? 0;
    data[p * 4 + 3] =
      channels === 4
        ? (rows[s + 3] ?? 0)
        : channels === 2
          ? (rows[s + 1] ?? 0)
          : 255;
  }
  return { width, height, data };
}

function chunk(type: string, body: Uint8Array) {
  const out = new Uint8Array(body.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(body, 8);
  view.setUint32(
    body.length + 8,
    Bun.hash.crc32(out.subarray(4, body.length + 8)),
  );
  return out;
}

/** Encodes RGBA pixels as an unfiltered PNG, only as input for Bun.Image. */
export function encodePng({ width, height, data }: Pixels) {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++)
    raw.set(
      data.subarray(y * width * 4, (y + 1) * width * 4),
      y * (width * 4 + 1) + 1,
    );
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 1 })),
    chunk("IEND", new Uint8Array()),
  ]);
}
