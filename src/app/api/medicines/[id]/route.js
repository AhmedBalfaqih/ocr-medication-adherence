import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { parseId, readJson, route } from '@/lib/http';
import { medicineInput } from '@/lib/schemas/medicine';
import { deleteMedicine, editMedicine, findMedicine } from '@/services/medicine';

// FR4 Manage medicine records: view one
export const GET = route(async (request, { params }) => {
  const user = await requireRole(request, 'PATIENT');
  const { id } = await params;
  return NextResponse.json(await findMedicine(user.userId, parseId(id)));
});

// FR4 DR7 UIR4 Manage medicine records: edit the name, dose and notes
export const PATCH = route(async (request, { params }) => {
  const user = await requireRole(request, 'PATIENT');
  const { id } = await params;
  const medicineId = parseId(id);
  const input = await readJson(request, medicineInput);
  await editMedicine(user.userId, medicineId, input);
  return new NextResponse(null, { status: 204 });
});

// FR4 DR5 DR7 Manage medicine records: delete one with its photos, schedules, reminders and logs
export const DELETE = route(async (request, { params }) => {
  const user = await requireRole(request, 'PATIENT');
  const { id } = await params;
  await deleteMedicine(user.userId, parseId(id));
  return new NextResponse(null, { status: 204 });
});
