import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { route } from '@/lib/http';
import { monitorSystem } from '@/services/administrator';

// FR15 Monitor system: the 50 newest events, newest first
export const GET = route(async (request) => {
  await requireRole(request, 'ADMIN');
  return NextResponse.json(await monitorSystem());
});
