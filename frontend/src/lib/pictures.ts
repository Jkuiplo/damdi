import { tr } from "../i18n";
/** Turning a phone photo into a small JPEG before upload: plain canvas, no library. */

export const PICTURE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_SIDE = 1600;          // px; menu cards show far less
const MAX_INPUT_BYTES = 30 * 1024 * 1024;  // refuse absurd files before decoding them

/** The size to scale to: the longer side at most maxSide, never enlarged. */
export function fitWithin(width: number, height: number, maxSide = MAX_SIDE) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** An error message for a file the user picked, or null when it can be used. */
export function checkPictureFile(file: { type: string; size: number }): string | null {
  if (!PICTURE_TYPES.includes(file.type)) return tr("Please choose a JPEG, PNG or WebP picture.");
  if (file.size > MAX_INPUT_BYTES) return tr("This file is too large.");
  return null;
}

/**
 * Scales the picture down and saves it as JPEG. Re-encoding also drops the photo's metadata
 * (EXIF), which on phones often includes where it was taken.
 */
export async function shrinkPicture(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(tr("This browser cannot prepare the picture."));
  ctx.fillStyle = "white";               // transparent PNG areas become white, not black
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(tr("Could not prepare the picture.")))), "image/jpeg", 0.85));
}
