import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { HttpError, parseId, route } from '@/lib/http';
import { readLabelPhoto } from '@/lib/storage';
import { findLabelPhotoPath } from '@/services/medicine';

// §3.10.4 Photo of the label: only its own patient gets it, and no cache keeps a copy
export const GET = route(async (request, { params }) => {
  const user = await requireRole(request, 'PATIENT');
  const { id } = await params;
  const imagePath = await findLabelPhotoPath(user.userId, parseId(id));
  const photo = await readPhoto(imagePath);
  return new NextResponse(photo, {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' },
  });
});

// The storage service can fail apart from the app
async function readPhoto(imagePath) {
  try {
    return await readLabelPhoto(imagePath);
  } catch {
    throw new HttpError(503, 'STORAGE_FAILED', 'We could not load the label photo.');
  }
}
