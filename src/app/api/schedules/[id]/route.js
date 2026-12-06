import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { parseId, readJson, route } from '@/lib/http';
import { scheduleUpdateInput } from '@/lib/schemas/schedule';
import { deleteSchedule, findSchedule, updateSchedule } from '@/services/schedule';

// FR9 Manage medication schedule: view one
export const GET = route(async (request, { params }) => {
  const user = await requireRole(request, 'PATIENT');
  const { id } = await params;
  return NextResponse.json(await findSchedule(user.userId, parseId(id), new Date()));
});

// FR9 UC5 DR2 Manage medication schedule: edit one, only with the patient's own input
export const PATCH = route(async (request, { params }) => {
  const user = await requireRole(request, 'PATIENT');
  const { id } = await params;
  const scheduleId = parseId(id);
  const input = await readJson(request, scheduleUpdateInput);
  await updateSchedule(user.userId, scheduleId, input, new Date());
  return new NextResponse(null, { status: 204 });
});

// FR9 DR7 Manage medication schedule: delete one with its reminders and logs
export const DELETE = route(async (request, { params }) => {
  const user = await requireRole(request, 'PATIENT');
  const { id } = await params;
  await deleteSchedule(user.userId, parseId(id));
  return new NextResponse(null, { status: 204 });
});
