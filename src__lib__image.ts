/**
 * Client-side image compression for screenshots: scales to max 1200px on the long edge and
 * re-encodes as WebP (JPEG fallback). Falls back to the original file if anything goes wrong.
 */
export async function compressImage(file: File, maxEdge = 1200, quality = 0.82): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blobOf = (type: string) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));
    let blob = await blobOf('image/webp');
    let ext = 'webp';
    if (!blob || blob.type !== 'image/webp') {
      blob = await blobOf('image/jpeg');
      ext = 'jpg';
    }
    if (!blob || (blob.size >= file.size && scale === 1)) return file;
    const base = file.name.replace(/\.[^.]+$/, '') || 'image';
    return new File([blob], `${base}.${ext}`, { type: blob.type });
  } catch {
    return file;
  }
}
