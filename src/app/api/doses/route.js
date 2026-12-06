import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { route } from '@/lib/http';
import { listDueDoses } from '@/services/reminder';

// FR10 FR11 Due list: the patient's unanswered doses that are due now, newest first
export const GET = route(async (request) => {
  const user = await requireRole(request, 'PATIENT');
  return NextResponse.json(await listDueDoses(user.userId, new Date()));
});
