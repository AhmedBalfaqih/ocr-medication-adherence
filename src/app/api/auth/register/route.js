import { NextResponse } from 'next/server';
import { HttpError, readJson, route } from '@/lib/http';
import { registerInput } from '@/lib/schemas/auth';
import { register } from '@/services/user';

// FR1 UC1 User registration: always a patient, and no session, so the patient logs in next
export const POST = route(async (request) => {
  const input = await readJson(request, registerInput);
  const registered = await register(input);
  if (!registered) throw new HttpError(409, 'EMAIL_TAKEN', 'That email is already registered.');
  return new NextResponse(null, { status: 201 });
});
