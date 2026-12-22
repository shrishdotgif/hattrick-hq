import "server-only";
import sharp from "sharp";

const WHITE = { r: 255, g: 255, b: 255 };

/**
 * Turns an uploaded favicon or logo into a square, solid home-screen icon. Phones round the
 * corners themselves and show see-through areas as black, so the picture sits on its own
 * background color (or white). `maskable` leaves the wider margin Android needs, because it may
 * crop the icon to a circle.
 */
export async function renderAppIcon(input: Buffer, size: number, maskable: boolean) {
  // SVGs are drawn at their own size, which can be tiny, so draw them larger first.
  const isSvg = (await sharp(input).metadata()).format === "svg";
  const source = await sharp(input, isSvg ? { density: 300 } : {})
    .rotate()
    .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
    .ensureAlpha()
    .png()
    .toBuffer();

  const { data: corner } = await sharp(source).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  const solid = corner[3] > 250;
  const background = solid ? { r: corner[0], g: corner[1], b: corner[2] } : WHITE;

  // Drop the empty margin around the artwork, so every logo ends up the same size on the icon.
  const before = await sharp(source).metadata();
  const art = await sharp(source).trim({ threshold: 12 }).png().toBuffer({ resolveWithObject: true });
  const trimmed = art.info.width < before.width || art.info.height < before.height;

  // A picture that already fills its frame (a photo or a finished icon) fills the whole icon.
  if (solid && !trimmed) {
    return sharp(source).resize(size, size, { fit: "cover" }).flatten({ background }).png().toBuffer();
  }

  const box = Math.round(size * (maskable ? 0.66 : 0.8));
  const fitted = await sharp(art.data).resize(box, box, { fit: "inside" }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 3, background } })
    .composite([{ input: fitted, gravity: "centre" }])
    .removeAlpha()
    .png()
    .toBuffer();
}
