import { NextResponse } from 'next/server';
import { HttpError, readJson, route } from '@/lib/http';
import { loginInput } from '@/lib/schemas/auth';
import { login } from '@/services/user';

// FR2 User login with email and password; login() sets the cookie on this response
export const POST = route(async (request) => {
  const input = await readJson(request, loginInput);
  const response = NextResponse.json({ loggedIn: true });
  const loggedIn = await login(input.email, input.password, response);
  if (!loggedIn) throw new HttpError(401, 'LOGIN_FAILED', 'Email or password is incorrect.');
  return response;
});
