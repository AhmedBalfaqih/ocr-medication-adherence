import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { parseId, readJson, route } from '@/lib/http';
import { scheduleCreateInput } from '@/lib/schemas/schedule';
import { addDoseTimes, listSchedules } from '@/services/schedule';

// FR9 Manage medication schedule: list the schedules of one of the patient's medicines
export const GET = route(async (request) => {
  const user = await requireRole(request, 'PATIENT');
  const medicineId = parseId(request.nextUrl.searchParams.get('medicineId'));
  return NextResponse.json(await listSchedules(user.userId, medicineId, new Date()));
});

// FR9 UC5 Manage medication schedule: one row per time, each with its next reminder, all or none
export const POST = route(async (request) => {
  const user = await requireRole(request, 'PATIENT');
  const input = await readJson(request, scheduleCreateInput);
  await addDoseTimes(user.userId, input, new Date());
  return new NextResponse(null, { status: 201 });
});
