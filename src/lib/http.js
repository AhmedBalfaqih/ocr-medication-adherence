import { NextResponse } from 'next/server';

// Methods that change data, and the ones among them that send a body
const UNSAFE = ['POST', 'PUT', 'PATCH', 'DELETE'];
const HAS_BODY = ['POST', 'PUT', 'PATCH'];
// Largest value a Postgres integer id column can hold
const MAX_ID = 2147483647;

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function errorResponse(status, code, message) {
  return NextResponse.json({ error: { code, message } }, { status });
}

// Same checks and one error shape for every handler
export function route(handler) {
  return async (request, context) => {
    try {
      checkOriginAndType(request);
      return await handler(request, context);
    } catch (error) {
      if (error instanceof HttpError) return errorResponse(error.status, error.code, error.message);
      // Log only the error kind; the message can hold user data (DR5)
      console.error('Route failed:', error.name, error.code ?? '');
      return errorResponse(500, 'SERVER_ERROR', 'Something went wrong.');
    }
  };
}

function checkOriginAndType(request) {
  if (!UNSAFE.includes(request.method)) return;
  if (request.headers.get('origin') !== process.env.APP_ORIGIN) {
    throw new HttpError(403, 'BAD_ORIGIN', 'Request origin not allowed.');
  }
  const type = request.headers.get('content-type') ?? '';
  if (HAS_BODY.includes(request.method) && !type.startsWith('application/json')) {
    throw new HttpError(415, 'JSON_ONLY', 'Send JSON.');
  }
}

// The body as JSON, or null when it is empty or not JSON, so the checks refuse it
export async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

// The first failed check becomes the message the screen shows
export function checkInput(body, schema) {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(400, 'VALIDATION', result.error.issues[0]?.message ?? 'Invalid input.');
  }
  return result.data;
}

export async function readJson(request, schema) {
  const body = await readBody(request);
  return checkInput(body, schema);
}

export function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1 || id > MAX_ID) {
    throw new HttpError(404, 'NOT_FOUND', 'Not found.');
  }
  return id;
}
