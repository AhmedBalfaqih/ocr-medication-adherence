import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { route } from '@/lib/http';
import { manageAccounts } from '@/services/administrator';

// FR14 Manage user accounts: every account, the highest key first
export const GET = route(async (request) => {
  await requireRole(request, 'ADMIN');
  return NextResponse.json(await manageAccounts());
});
