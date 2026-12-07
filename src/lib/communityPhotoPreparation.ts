/** Shared preparation contract for photos contributed to any Atlas entity.
 * This module performs local normalization only. The server must independently
 * validate decoded media, quotas, ownership, entity ID and publication rights. */
export const COMMUNITY_PHOTO_LIMITS = {
  maxFiles: 5, maxInputBytes: 10 * 1024 * 1024, maxPixels: 40_000_000,
  maxEdge: 1600, jpegQuality: 0.82, maxCaption: 300,
} as const;

export const COMMUNITY_PHOTO_KINDS = [
  'crag','sector','climbing_route','refuge','bivouac','trail','ferrata','summit','gym','cai','lake','village',
] as const;
export type CommunityPhotoKind = typeof COMMUNITY_PHOTO_KINDS[number];
export type CommunityPhotoTarget = { kind: CommunityPhotoKind; atlasEntityId: string };

export function photoDimensions(width: number, height: number) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
    width < 1 || height < 1 || width * height > COMMUNITY_PHOTO_LIMITS.maxPixels)
    throw new Error('Dimensioni della foto non supportate.');
  const scale = Math.min(1, COMMUNITY_PHOTO_LIMITS.maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function validatePhotoFile(file: Pick<File, 'type' | 'size'>) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type))
    throw new Error('Usa una foto JPEG, PNG o WebP.');
  if (file.size < 1 || file.size > COMMUNITY_PHOTO_LIMITS.maxInputBytes)
    throw new Error('La foto deve essere inferiore o uguale a 10 MB.');
}

/** Re-encode pixels, preserving aspect ratio for future photo topo overlays.
 * No original file or embedded EXIF/GPS is sent by this utility. This is not
 * sufficient for server-side moderation or security against hostile clients. */
export async function prepareCommunityPhoto(file: File): Promise<Blob> {
  validatePhotoFile(file);
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = photoDimensions(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Elaborazione della foto non disponibile.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob && blob.type === 'image/jpeg' ? resolve(blob)
        : reject(new Error('Impossibile preparare la foto.')), 'image/jpeg', COMMUNITY_PHOTO_LIMITS.jpegQuality);
    });
  } finally { bitmap.close(); }
}
