import { extendedSize, extendPixels } from "./extend";
import { decodePng, encodePng } from "./png";

export type ImageVariant = "thumb" | "full";
export type ImageVariants = Record<ImageVariant, Uint8Array>;

const VARIANT_WIDTH: Record<ImageVariant, number> = { thumb: 400, full: 1200 };

/**
 * The aspect ratios the views crop to (ADR 0020): `thumb` feeds the library
 * card (`.recipe-card-art`, 1 / 0.86) and plan cards, `full` the recipe cover
 * (430 x 268 on phones, about 16:10). The fitted `full` may grow to 1920 px so
 * a portrait photo keeps its own pixels 1:1 next to the added bands.
 */
const FIT: Record<ImageVariant, { ratio: number; maxWidth: number }> = {
  thumb: { ratio: 1 / 0.86, maxWidth: 400 },
  full: { ratio: 16 / 10, maxWidth: 1920 },
};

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

async function fitVariant(original: Uint8Array, variant: ImageVariant) {
  const { ratio, maxWidth } = FIT[variant];
  const { width, height } = await new Bun.Image(original).metadata();
  const scale = Math.min(
    1,
    maxWidth / extendedSize(width, height, ratio).width,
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
  return webp(new Bun.Image(encodePng(extendPixels(photo, ratio).pixels)));
}

/**
 * Variants extended (never cropped or regenerated) to the views' aspect
 * ratios. `original` is the unfitted `full` variant, kept for restoring.
 */
export async function fittedVariants(
  original: Uint8Array,
): Promise<ImageVariants> {
  const [thumb, full] = await Promise.all([
    fitVariant(original, "thumb"),
    fitVariant(original, "full"),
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
