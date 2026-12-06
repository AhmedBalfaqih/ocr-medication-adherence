import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { readJson, route } from '@/lib/http';
import { problemReportInput } from '@/lib/schemas/problem';
import { reportProblem } from '@/services/events';

// FR15 Report a problem: one of the fixed choices, seen by the admin on the Events screen
export const POST = route(async (request) => {
  const user = await requireRole(request, 'PATIENT');
  const input = await readJson(request, problemReportInput);
  await reportProblem(user.userId, input.problem);
  return new NextResponse(null, { status: 201 });
});
