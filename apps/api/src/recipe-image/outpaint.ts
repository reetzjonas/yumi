import type { ai } from "../ai";
import type { Size } from "./extend";
import { decodePng, encodePng, type Pixels } from "./png";

type ImageAi = Pick<typeof ai, "editImage">;
type Point = { x: number; y: number };

// FLUX renders at about 1 megapixel; a larger request only costs upload time.
const AI_LONG_SIDE = 1360;
const PROMPT =
  "Seamlessly extend this food photo into the masked areas, continuing the table surface, background and lighting as a wider shot of the same scene. No text, no borders.";

/** Distance of a photo pixel to the nearest photo edge that borders added canvas. */
function edgeDistance(
  photo: Size,
  at: Point,
  canvas: Size,
  x: number,
  y: number,
) {
  return Math.min(
    at.x > 0 ? x : Number.POSITIVE_INFINITY,
    at.x + photo.width < canvas.width
      ? photo.width - 1 - x
      : Number.POSITIVE_INFINITY,
    at.y > 0 ? y : Number.POSITIVE_INFINITY,
    at.y + photo.height < canvas.height
      ? photo.height - 1 - y
      : Number.POSITIVE_INFINITY,
  );
}

/**
 * Puts the photo's own pixels back onto an extended canvas. Towards edges that
 * border added canvas it fades into the fill over a few pixels, so a generated
 * band that drifts in color leaves no hard seam.
 */
export function overlayPhoto(canvas: Pixels, photo: Pixels, at: Point): Pixels {
  const data = new Uint8Array(canvas.data);
  const feather = Math.max(
    4,
    Math.round(Math.max(canvas.width, canvas.height) * 0.015),
  );
  for (let y = 0; y < photo.height; y++)
    for (let x = 0; x < photo.width; x++) {
      const t = Math.min(1, edgeDistance(photo, at, canvas, x, y) / feather);
      const p = ((at.y + y) * canvas.width + at.x + x) * 4;
      const s = (y * photo.width + x) * 4;
      for (let c = 0; c < 4; c++)
        data[p + c] =
          (photo.data[s + c] ?? 0) * t + (data[p + c] ?? 0) * (1 - t);
    }
  return { ...canvas, data };
}

/** White where the model may paint: everything but the photo, minus a small overlap. */
function mask(size: Size, photo: Size, at: Point, canvas: Size, scale: number) {
  const data = new Uint8Array(size.width * size.height * 4).fill(255);
  const overlap = 8;
  for (let y = 0; y < size.height; y++)
    for (let x = 0; x < size.width; x++) {
      const px = Math.floor(x / scale) - at.x;
      const py = Math.floor(y / scale) - at.y;
      const inside =
        px >= 0 && py >= 0 && px < photo.width && py < photo.height;
      if (inside && edgeDistance(photo, at, canvas, px, py) * scale >= overlap)
        data.set([0, 0, 0, 255], (y * size.width + x) * 4);
    }
  return encodePng({ ...size, data });
}

/**
 * Lets the image model paint the added canvas (masked outpainting). Returns
 * the generated canvas at full size, or null when AI is unavailable or fails;
 * the caller then keeps the mirrored fill.
 */
export async function outpaint(
  canvas: Pixels,
  photo: Pixels,
  at: Point,
  client: ImageAi,
): Promise<Pixels | null> {
  const scale = Math.min(
    1,
    AI_LONG_SIDE / Math.max(canvas.width, canvas.height),
  );
  const size = {
    width: Math.round(canvas.width * scale),
    height: Math.round(canvas.height * scale),
  };
  const result = await client.editImage("recipe-image-fit", {
    prompt: PROMPT,
    image: await new Bun.Image(encodePng(canvas))
      .resize(size.width, size.height)
      .png()
      .bytes(),
    mask: mask(size, photo, at, canvas, scale),
  });
  if (result.status !== "success") return null;
  try {
    return decodePng(
      await new Bun.Image(result.value)
        .resize(canvas.width, canvas.height, { fit: "fill" })
        .png()
        .bytes(),
    );
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: "recipe-image.outpaint-undecodable",
        error: String(error),
      }),
    );
    return null;
  }
}
