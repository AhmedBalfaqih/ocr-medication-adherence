import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { parseId, readJson, route } from '@/lib/http';
import { eventHandledInput } from '@/lib/schemas/admin';
import { handleIssues } from '@/services/administrator';

// FR15 Mark an event as handled
export const PATCH = route(async (request, { params }) => {
  await requireRole(request, 'ADMIN');
  const { id } = await params;
  const eventId = parseId(id);
  await readJson(request, eventHandledInput);
  await handleIssues(eventId);
  return new NextResponse(null, { status: 204 });
});
