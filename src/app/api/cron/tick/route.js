import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/http';
import { trigger } from '@/services/reminder';

// A server with no secret set refuses every tick
function hasCronSecret(request) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;
  return request.headers.get('x-cron-secret') === expected;
}

// FR10 UC6 Called every minute by cron-job.org, which sends no Origin, so the secret is the check
export async function POST(request) {
  if (!hasCronSecret(request)) return errorResponse(401, 'UNAUTHORIZED', 'Wrong cron secret.');
  await trigger(new Date());
  return new NextResponse(null, { status: 204 });
}
