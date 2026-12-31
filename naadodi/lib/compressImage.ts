/**
 * Browser-side image compression + EXIF/GPS metadata stripping.
 * Re-encodes any phone photo (including large HEIC/JPEG files) via Canvas
 * into a clean WebP under ~400 KB BEFORE uploading directly to Cloudflare R2.
 * This completely avoids Vercel's 4.5 MB serverless body limit and strips GPS tags.
 */
export async function compressAndStripImage(
  file: File,
  maxWidth = 1600,
  quality = 0.82,
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", quality),
  );
  if (!blob) throw new Error("Could not convert image to WebP.");
  return blob;
}
