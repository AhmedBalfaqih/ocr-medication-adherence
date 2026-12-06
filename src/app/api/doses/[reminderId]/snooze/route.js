import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { parseId, route } from '@/lib/http';
import { snooze } from '@/services/reminder';

// FR10 DR2 Remind me in 10 minutes; the dose time never changes
export const POST = route(async (request, { params }) => {
  const user = await requireRole(request, 'PATIENT');
  const { reminderId } = await params;
  await snooze(user.userId, parseId(reminderId), new Date());
  return new NextResponse(null, { status: 204 });
});
