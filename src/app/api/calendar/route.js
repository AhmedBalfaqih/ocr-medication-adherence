import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { checkInput, route } from '@/lib/http';
import { calendarInput } from '@/lib/schemas/calendar';
import { getCalendar } from '@/services/calendar';

// FR12 DIR5 View adherence dashboard: seven days with past, due and upcoming doses
export const GET = route(async (request) => {
  const user = await requireRole(request, 'PATIENT');
  const start = request.nextUrl.searchParams.get('start') ?? undefined;
  const input = checkInput({ start }, calendarInput);
  return NextResponse.json(await getCalendar(user.userId, input.start, new Date()));
});
