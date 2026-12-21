import type { Pixels } from "./png";

type Blurred = { width: number; height: number; data: Float32Array };

// Mirror index i into 0..n-1 (… 2 1 0 | 0 1 2 … n-1 | n-1 n-2 …), any distance.
function reflect(i: number, n: number) {
  const period = 2 * n;
  const m = ((i % period) + period) % period;
  return m < n ? m : period - 1 - m;
}

// Separable box blur; three passes approximate a Gaussian.
function blur(image: Blurred, radius: number): Blurred {
  const { width, height } = image;
  let src: Float32Array = image.data;
  let dst: Float32Array = new Float32Array(src.length);
  const scale = 1 / (2 * radius + 1);
  const pass = (
    length: number,
    lines: number,
    step: number,
    lineStep: number,
  ) => {
    for (let line = 0; line < lines; line++) {
      const base = line * lineStep;
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++)
          sum += src[base + reflect(k, length) * step + c] ?? 0;
        for (let i = 0; i < length; i++) {
          dst[base + i * step + c] = sum * scale;
          sum +=
            (src[base + reflect(i + radius + 1, length) * step + c] ?? 0) -
            (src[base + reflect(i - radius, length) * step + c] ?? 0);
        }
      }
    }
    [src, dst] = [dst, src];
  };
  for (let n = 0; n < 3; n++) {
    pass(width, height, 4, width * 4);
    pass(height, width, width * 4, 4);
  }
  return { width, height, data: src };
}

function sample(image: Blurred, x: number, y: number, c: number) {
  const fx = Math.min(Math.max(x, 0), image.width - 1);
  const fy = Math.min(Math.max(y, 0), image.height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, image.width - 1);
  const y1 = Math.min(y0 + 1, image.height - 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const at = (px: number, py: number) =>
    image.data[(py * image.width + px) * 4 + c] ?? 0;
  return (
    (at(x0, y0) * (1 - tx) + at(x1, y0) * tx) * (1 - ty) +
    (at(x0, y1) * (1 - tx) + at(x1, y1) * tx) * ty
  );
}

/** Canvas size that contains the photo at `ratio` (width / height) without cropping. */
export function extendedSize(width: number, height: number, ratio: number) {
  return width / height > ratio
    ? { width, height: Math.round(width / ratio) }
    : { width: Math.round(height * ratio), height };
}

/**
 * Extends the photo to `ratio` without cropping or altering it: the added
 * bands mirror the photo's edges and blur more the further they are from the
 * photo, so the seam stays soft and the fill never reads as content. The blur
 * runs on a downscaled canvas because the fill carries no detail anyway.
 */
export function extendPixels(photo: Pixels, ratio: number) {
  const size = extendedSize(photo.width, photo.height, ratio);
  const at = {
    x: Math.floor((size.width - photo.width) / 2),
    y: Math.floor((size.height - photo.height) / 2),
  };
  const longSide = Math.max(size.width, size.height);
  const step = Math.max(1, Math.floor(longSide / 400));
  const small: Blurred = {
    width: Math.ceil(size.width / step),
    height: Math.ceil(size.height / step),
    data: new Float32Array(
      Math.ceil(size.width / step) * Math.ceil(size.height / step) * 4,
    ),
  };
  for (let sy = 0; sy < small.height; sy++)
    for (let sx = 0; sx < small.width; sx++) {
      const sum = [0, 0, 0, 0];
      for (let dy = 0; dy < step; dy++) {
        const py = reflect(sy * step + dy - at.y, photo.height);
        for (let dx = 0; dx < step; dx++) {
          const p =
            (py * photo.width + reflect(sx * step + dx - at.x, photo.width)) *
            4;
          for (let c = 0; c < 4; c++)
            sum[c] = (sum[c] ?? 0) + (photo.data[p + c] ?? 0);
        }
      }
      small.data.set(
        sum.map((value) => value / (step * step)),
        (sy * small.width + sx) * 4,
      );
    }
  const smallLong = Math.max(small.width, small.height);
  const near = blur(small, Math.max(1, Math.round(smallLong * 0.012)));
  const far = blur(small, Math.max(2, Math.round(smallLong * 0.05)));
  const fade = Math.max(1, longSide * 0.08);
  const data = new Uint8Array(size.width * size.height * 4);
  for (let y = 0; y < size.height; y++) {
    const dy = Math.max(at.y - y, y - (at.y + photo.height - 1), 0);
    for (let x = 0; x < size.width; x++) {
      const dx = Math.max(at.x - x, x - (at.x + photo.width - 1), 0);
      if (dx === 0 && dy === 0) {
        const row = (y - at.y) * photo.width * 4;
        data.set(
          photo.data.subarray(row, row + photo.width * 4),
          (y * size.width + x) * 4,
        );
        x += photo.width - 1;
        continue;
      }
      const t = Math.min(1, Math.max(dx, dy) / fade);
      const sx = (x + 0.5) / step - 0.5;
      const sy = (y + 0.5) / step - 0.5;
      const p = (y * size.width + x) * 4;
      for (let c = 0; c < 4; c++)
        data[p + c] =
          sample(near, sx, sy, c) * (1 - t) + sample(far, sx, sy, c) * t;
    }
  }
  return { pixels: { ...size, data }, at };
}
