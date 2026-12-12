/** Proporción estándar de una tarjeta (ISO/IEC 7810 ID-1). */
export const CARD_RATIO = 85.6 / 53.98;

/**
 * Convierte una foto en imagen de tarjeta: la gira si está vertical, la recorta al centro con
 * la proporción de una tarjeta y la comprime a JPEG para que pese poco al guardarla y sincronizarla.
 */
export async function photoToCard(file: File, width = 960): Promise<string> {
  const bitmap = await loadBitmap(file);
  const portrait = bitmap.height > bitmap.width;
  const srcW = portrait ? bitmap.height : bitmap.width;
  const srcH = portrait ? bitmap.width : bitmap.height;

  // Recorte centrado a la proporción de la tarjeta, en coordenadas ya giradas.
  let cropW = srcW;
  let cropH = srcW / CARD_RATIO;
  if (cropH > srcH) {
    cropH = srcH;
    cropW = srcH * CARD_RATIO;
  }
  const outW = Math.min(width, Math.round(cropW));
  const outH = Math.round(outW / CARD_RATIO);
  const scale = outW / cropW;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(outW / 2, outH / 2);
  ctx.scale(scale, scale);
  if (portrait) ctx.rotate(-Math.PI / 2);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  if ('close' in bitmap) bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.84);
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      /* Safari antiguo: cae al <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Gira 180° una foto ya recortada (por si quedó al revés al girarla desde vertical). */
export async function rotate180(dataUrl: string): Promise<string> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(img.width, img.height);
  ctx.rotate(Math.PI);
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.84);
}
