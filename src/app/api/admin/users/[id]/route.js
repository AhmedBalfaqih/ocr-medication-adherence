import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { parseId, readJson, route } from '@/lib/http';
import { accountStatusInput } from '@/lib/schemas/admin';
import { changeAccountStatus, removeAccount } from '@/services/administrator';

// FR14 Manage user accounts: suspend or activate a patient
export const PATCH = route(async (request, { params }) => {
  await requireRole(request, 'ADMIN');
  const { id } = await params;
  const userId = parseId(id);
  const input = await readJson(request, accountStatusInput);
  const account = await changeAccountStatus(userId, input.status);
  return NextResponse.json(account);
});

// FR14 DR5 Manage user accounts: remove a patient; their photos and medical data go with them
export const DELETE = route(async (request, { params }) => {
  await requireRole(request, 'ADMIN');
  const { id } = await params;
  await removeAccount(parseId(id));
  return new NextResponse(null, { status: 204 });
});
