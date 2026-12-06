import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { readJson, route } from '@/lib/http';
import { profileInput } from '@/lib/schemas/auth';
import { updateProfile } from '@/services/user';

// FR3 Manage profile: the patient changes only their own details
export const PATCH = route(async (request) => {
  const user = await requireRole(request, 'PATIENT');
  const input = await readJson(request, profileInput);
  await updateProfile(user.userId, input);
  return new NextResponse(null, { status: 204 });
});
