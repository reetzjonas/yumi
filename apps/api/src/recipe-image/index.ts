import type { ai } from "../ai";
import { extendPixels, type Size } from "./extend";
import { outpaint, overlayPhoto } from "./outpaint";
import { decodePng, encodePng, type Pixels } from "./png";

export type ImageVariant = "thumb" | "full";
export type ImageVariants = Record<ImageVariant, Uint8Array>;

const VARIANT_WIDTH: Record<ImageVariant, number> = { thumb: 400, full: 1200 };

/**
 * The aspect ratios the views crop to (ADR 0020): `thumb` feeds the library
 * card (`.recipe-card-art`, 1 / 0.86) and plan cards, `full` the recipe cover
 * (430 x 268 on phones, about 16:10). The fit canvas may grow to 1920 px wide
 * so a portrait photo keeps its own pixels 1:1 next to the added bands.
 */
const FIT_RATIO: Record<ImageVariant, number> = {
  thumb: 1 / 0.86,
  full: 16 / 10,
};
const MAX_CANVAS_WIDTH = 1920;

export class InvalidFitCanvasError extends Error {
  override readonly name = "InvalidFitCanvasError";
}

function webp(image: Bun.Image) {
  return image.webp({ quality: 80 }).bytes();
}

function resizeImage(bytes: Uint8Array, width: number) {
  return webp(
    new Bun.Image(bytes).resize(width, width * 2, {
      fit: "inside",
      withoutEnlargement: true,
    }),
  );
}

/** Variants of an uploaded photo at its own aspect ratio. */
export async function imageVariants(bytes: Uint8Array): Promise<ImageVariants> {
  const [thumb, full] = await Promise.all([
    resizeImage(bytes, VARIANT_WIDTH.thumb),
    resizeImage(bytes, VARIANT_WIDTH.full),
  ]);
  return { thumb, full };
}

/**
 * One canvas holds the photo at both view ratios: `full` crops it to 16:10,
 * `thumb` to the card ratio, and both crops contain the whole photo.
 */
function canvasSize({ width, height }: Size): Size {
  return {
    width: Math.max(width, Math.round(height * FIT_RATIO.full)),
    height: Math.max(height, Math.round(width / FIT_RATIO.thumb)),
  };
}

/** The photo scaled so its canvas fits MAX_CANVAS_WIDTH, centered on that canvas. */
async function fitLayout(original: Uint8Array) {
  const { width, height } = await new Bun.Image(original).metadata();
  const scale = Math.min(
    1,
    MAX_CANVAS_WIDTH / canvasSize({ width, height }).width,
  );
  const photo = decodePng(
    await new Bun.Image(original)
      .resize(
        Math.max(1, Math.round(width * scale)),
        Math.max(1, Math.round(height * scale)),
      )
      .png()
      .bytes(),
  );
  const size = canvasSize(photo);
  const at = {
    x: Math.floor((size.width - photo.width) / 2),
    y: Math.floor((size.height - photo.height) / 2),
  };
  return { photo, size, at };
}

/** The `ratio` crop of the canvas that contains the photo, centered on it. */
function cropToRatio(
  canvas: Pixels,
  photo: Size,
  at: { x: number; y: number },
  ratio: number,
): Pixels {
  const width = Math.min(
    canvas.width,
    Math.max(photo.width, Math.round(photo.height * ratio)),
  );
  const height = Math.min(canvas.height, Math.round(width / ratio));
  const clamp = (value: number, max: number) =>
    Math.min(Math.max(Math.round(value), 0), max);
  const x = clamp(at.x + (photo.width - width) / 2, canvas.width - width);
  const y = clamp(at.y + (photo.height - height) / 2, canvas.height - height);
  const data = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    const from = ((y + row) * canvas.width + x) * 4;
    data.set(canvas.data.subarray(from, from + width * 4), row * width * 4);
  }
  return { width, height, data };
}

export type FitPreview = {
  readonly canvas: Uint8Array;
  readonly method: "ai" | "mirror";
};

/**
 * The extended canvas for a fit, shown as preview and posted back to save it,
 * so the saved result is exactly the previewed one even though AI output
 * differs per call. AI paints the added area when available; otherwise, or
 * when it fails, the bands mirror the photo's blurred edges.
 */
export async function fitPreview(
  original: Uint8Array,
  client: Pick<typeof ai, "editImage">,
): Promise<FitPreview> {
  const { photo, size, at } = await fitLayout(original);
  const mirrored = extendPixels(photo, size).pixels;
  const painted = await outpaint(mirrored, photo, at, client);
  const canvas = painted ? overlayPhoto(painted, photo, at) : mirrored;
  return {
    canvas: await webp(new Bun.Image(encodePng(canvas))),
    method: painted ? "ai" : "mirror",
  };
}

/**
 * Variants cut from a previewed canvas. The photo's own pixels are laid back
 * on top, so they survive any change to the canvas in transit. `original` is
 * the unfitted `full` variant, kept for restoring.
 */
export async function fittedVariants(
  original: Uint8Array,
  canvasBytes: Uint8Array,
): Promise<ImageVariants> {
  const { photo, size, at } = await fitLayout(original);
  const decoded = await new Bun.Image(canvasBytes)
    .png()
    .bytes()
    .catch(() => {
      throw new InvalidFitCanvasError("undecodable canvas");
    });
  const received = decodePng(decoded);
  if (received.width !== size.width || received.height !== size.height)
    throw new InvalidFitCanvasError("canvas size does not match the photo");
  const canvas = overlayPhoto(received, photo, at);
  const crop = (variant: ImageVariant) =>
    new Bun.Image(
      encodePng(cropToRatio(canvas, photo, at, FIT_RATIO[variant])),
    );
  const [thumb, full] = await Promise.all([
    webp(
      crop("thumb").resize(VARIANT_WIDTH.thumb, VARIANT_WIDTH.thumb * 2, {
        fit: "inside",
        withoutEnlargement: true,
      }),
    ),
    webp(crop("full")),
  ]);
  return { thumb, full };
}

/** Variants rebuilt from a kept original, undoing a fit. */
export async function restoredVariants(
  original: Uint8Array,
): Promise<ImageVariants> {
  return {
    thumb: await resizeImage(original, VARIANT_WIDTH.thumb),
    full: original,
  };
}
