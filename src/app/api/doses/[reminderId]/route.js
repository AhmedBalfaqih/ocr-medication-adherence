import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { parseId, readJson, route } from '@/lib/http';
import { doseAnswerInput } from '@/lib/schemas/dose';
import { hasDoseLog } from '@/services/dose-log';
import { logDose } from '@/services/patient';
import { findDueDose } from '@/services/reminder';

// FR11 One dose for the dose page, with the answer once there is one
export const GET = route(async (request, { params }) => {
  const user = await requireRole(request, 'PATIENT');
  const { reminderId } = await params;
  return NextResponse.json(await findDueDose(user.userId, parseId(reminderId), new Date()));
});

// FR11 NIR3 Log dose status: one answer per dose; the screen then reads the new totals (NIR4)
export const POST = route(async (request, { params }) => {
  const user = await requireRole(request, 'PATIENT');
  const { reminderId } = await params;
  const id = parseId(reminderId);
  const input = await readJson(request, doseAnswerInput);
  // logDose() returns nothing, so a log already there means a missed dose became taken
  const changesMissed = await hasDoseLog(user.userId, id);
  await logDose(user.userId, id, input.status);
  return new NextResponse(null, { status: changesMissed ? 204 : 201 });
});
