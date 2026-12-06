import { sourceSize } from '@/features/ocr/prepare-image';

// §3.10.4 Figure 4 A smaller color copy of the captured photo, sent only with Confirm and save

// The longer side of the copy stops here, which keeps it well under the 1 MB limit
export const PHOTO_LONG_SIDE = 1000;
const PHOTO_QUALITY = 0.8;

// A smaller picture keeps its shape; a picture already small enough keeps its size
export function photoCopySize(width, height) {
  const longSide = Math.max(width, height);
  if (longSide <= PHOTO_LONG_SIDE) return { width, height };
  const scale = PHOTO_LONG_SIDE / longSide;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

// "data:image/jpeg;base64,/9j/..." gives "/9j/...", which is what the API takes
export function base64FromDataUrl(dataUrl) {
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

// The camera frame or the opened photo, kept in color, drawn smaller and saved as a JPEG
export function copyLabelPhoto(source) {
  const { width, height } = sourceSize(source);
  const size = photoCopySize(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext('2d').drawImage(source, 0, 0, size.width, size.height);
  return base64FromDataUrl(canvas.toDataURL('image/jpeg', PHOTO_QUALITY));
}
