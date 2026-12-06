import { NextResponse } from 'next/server';
import { route } from '@/lib/http';
import { logout } from '@/services/user';

// FR13 Logout: clears the cookie even when the session has already gone
export const POST = route(async () => {
  const response = new NextResponse(null, { status: 204 });
  logout(response);
  return response;
});
