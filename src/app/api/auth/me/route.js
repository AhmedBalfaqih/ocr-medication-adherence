import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { route } from '@/lib/http';
import { TIME_ZONE, todayIn } from '@/lib/time';
import { readProfile } from '@/services/user';

// FR3 View profile details; the screens also use it to check the session
export const GET = route(async (request) => {
  const user = await requireUser(request);
  const profile = await readProfile(user.userId);
  // Date fields start from the patient's today, worked out here and not on the device
  profile.today = todayIn(TIME_ZONE);
  return NextResponse.json(profile);
});
