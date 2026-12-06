import { afterEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api';

// The screens' session check sends the user to /login only on a 401
afterEach(() => {
  vi.unstubAllGlobals();
});

function answerWith(status, body) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
}

test('FR13 a 401 from the session check means logged out', async () => {
  answerWith(401, { error: { code: 'UNAUTHORIZED', message: 'Please log in.' } });
  const error = await api('/auth/me').catch((thrown) => thrown);
  expect(error.status).toBe(401);
});

test('a server error from the session check is not a logout', async () => {
  answerWith(500, { error: { code: 'SERVER_ERROR', message: 'Something went wrong.' } });
  const error = await api('/auth/me').catch((thrown) => thrown);
  expect(error).toMatchObject({
    status: 500,
    code: 'SERVER_ERROR',
    message: 'Something went wrong.',
  });
});

test('a network failure during the session check is not a logout', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }),
  );
  const error = await api('/auth/me').catch((thrown) => thrown);
  expect(error.status).not.toBe(401);
});

// Figure 5 operations such as addMedicine() and logDose() answer with no body
function answerEmpty(status) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status })),
  );
}

test('UC3 a 201 with no body gives null, so a screen can move on', async () => {
  answerEmpty(201);
  const answer = await api('/medicines', { method: 'POST', body: { name: 'VITAMEDOL' } });
  expect(answer).toBe(null);
});

test('a 204 gives null', async () => {
  answerEmpty(204);
  const answer = await api('/auth/profile', { method: 'PATCH', body: { name: 'Sam' } });
  expect(answer).toBe(null);
});

test('a POST with nothing to send still sends an empty JSON object', async () => {
  answerEmpty(204);
  await api('/doses/7/snooze', { method: 'POST' });
  const [path, options] = fetch.mock.calls[0];
  expect(path).toBe('/api/doses/7/snooze');
  expect(options.headers).toEqual({ 'Content-Type': 'application/json' });
  expect(options.body).toBe('{}');
});
