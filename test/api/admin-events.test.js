import { NextRequest } from 'next/server';
import { afterAll, afterEach, expect, test } from 'vitest';
import { GET as eventsRoute } from '@/app/api/admin/events/route';
import { PATCH as handleRoute } from '@/app/api/admin/events/[id]/route';
import {
  DELETE as deleteAccountRoute,
  PATCH as updateAccountRoute,
} from '@/app/api/admin/users/[id]/route';
import { prisma } from '@/lib/prisma';
import { createPatient, loginAs, makeRequest, withParams } from '../helpers';

const EVENT_KEYS = ['createdAt', 'email', 'eventId', 'handled', 'message', 'type'];
// Made up events are dated far ahead, so they sit at the top of the list
const FUTURE = Date.parse('2099-01-01T00:00:00.000Z');

const EVENT_NOT_FOUND = {
  error: { code: 'NOT_FOUND', message: 'We could not find this event.' },
};
const NOT_HANDLED = {
  error: { code: 'VALIDATION', message: 'Please mark the event as handled.' },
};
const BAD_ID = { error: { code: 'NOT_FOUND', message: 'Not found.' } };
const UNAUTHORIZED = { error: { code: 'UNAUTHORIZED', message: 'Please log in.' } };
const FORBIDDEN = { error: { code: 'FORBIDDEN', message: 'You cannot do that.' } };
const BAD_ORIGIN = { error: { code: 'BAD_ORIGIN', message: 'Request origin not allowed.' } };

afterEach(async () => {
  // Otherwise the made up events would hide the real ones in later tests
  await prisma.systemEvent.deleteMany({ where: { type: 'TEST_EVENT' } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

function listEvents(cookie) {
  return eventsRoute(makeRequest('/api/admin/events', { cookie }));
}

function markHandled(id, body, cookie, origin) {
  return handleRoute(
    makeRequest(`/api/admin/events/${id}`, { method: 'PATCH', body, cookie, origin }),
    withParams({ id: String(id) }),
  );
}

function adminCookie() {
  return loginAs(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);
}

function suspendAccount(id, cookie) {
  return updateAccountRoute(
    makeRequest(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: { status: 'SUSPENDED' },
      cookie,
    }),
    withParams({ id: String(id) }),
  );
}

function removeAccount(id, cookie) {
  return deleteAccountRoute(
    makeRequest(`/api/admin/users/${id}`, { method: 'DELETE', cookie }),
    withParams({ id: String(id) }),
  );
}

function testEvent(fields = {}) {
  return prisma.systemEvent.create({
    data: { type: 'TEST_EVENT', message: 'Test event.', createdAt: new Date(FUTURE), ...fields },
  });
}

function storedEvent(eventId) {
  return prisma.systemEvent.findUnique({ where: { eventId } });
}

// The event as the API sends it
function shownEvent(event, email) {
  return {
    eventId: event.eventId,
    type: event.type,
    message: event.message,
    createdAt: event.createdAt.toISOString(),
    email,
    handled: event.handled,
  };
}

test('the list holds the 50 newest events, newest first', async () => {
  const cookie = await adminCookie();
  // Each one a second older than the one before, so the newest has the lowest key
  const older = await prisma.systemEvent.createManyAndReturn({
    data: Array.from({ length: 55 }, (_, index) => ({
      type: 'TEST_EVENT',
      message: `Test event ${index}.`,
      createdAt: new Date(FUTURE - index * 1000),
    })),
  });
  // Two at the same moment and newer than the rest, so the higher key comes first
  const tied = await prisma.systemEvent.createManyAndReturn({
    data: [1, 2].map((number) => ({
      type: 'TEST_EVENT',
      message: `Tied event ${number}.`,
      createdAt: new Date(FUTURE + 1000),
    })),
  });

  const response = await listEvents(cookie);
  expect(response.status).toBe(200);
  const events = await response.json();
  expect(events).toHaveLength(50);

  const expected = [
    ...tied.toSorted((first, second) => second.eventId - first.eventId),
    ...older.toSorted((first, second) => second.createdAt - first.createdAt),
  ];
  expect(events).toEqual(expected.slice(0, 50).map((event) => shownEvent(event, null)));
  expect(events[2].message).toBe('Test event 0.');
  expect(events[49].message).toBe('Test event 47.');
});

test('each event shows the linked account email or null, and no other account field', async () => {
  const cookie = await adminCookie();
  const kept = await createPatient();
  const gone = await createPatient();
  const linked = await testEvent({
    message: 'Linked to an account.',
    userId: kept.user.userId,
    createdAt: new Date(FUTURE + 3000),
  });
  const linkedToGone = await testEvent({
    message: 'Linked to a removed account.',
    userId: gone.user.userId,
    createdAt: new Date(FUTURE + 2000),
  });
  const notLinked = await testEvent({
    message: 'Not linked to an account.',
    createdAt: new Date(FUTURE + 1000),
  });
  await prisma.user.delete({ where: { userId: gone.user.userId } });

  const response = await listEvents(cookie);
  expect(response.status).toBe(200);
  const text = await response.text();
  expect(text).not.toContain('passwordHash');
  expect(text).not.toContain('$2b$');
  expect(text).not.toContain(gone.email);

  const events = JSON.parse(text);
  expect(events.slice(0, 3)).toEqual([
    shownEvent(linked, kept.email),
    shownEvent(linkedToGone, null),
    shownEvent(notLinked, null),
  ]);
  for (const event of events) {
    expect(Object.keys(event).toSorted()).toEqual(EVENT_KEYS);
  }
});

test('a suspension shows with the email, which is gone once the account is removed', async () => {
  const cookie = await adminCookie();
  const { user, email } = await createPatient();

  await suspendAccount(user.userId, cookie);
  const afterSuspend = await (await listEvents(cookie)).json();
  expect(afterSuspend[0]).toMatchObject({
    type: 'ACCOUNT_SUSPENDED',
    message: 'An account was suspended.',
    email,
    handled: false,
  });

  await removeAccount(user.userId, cookie);
  const afterRemove = await (await listEvents(cookie)).json();
  expect(afterRemove[0]).toMatchObject({
    type: 'ACCOUNT_REMOVED',
    message: `Account ${user.userId} was removed.`,
    email: null,
  });
  expect(afterRemove[1]).toMatchObject({
    eventId: afterSuspend[0].eventId,
    type: 'ACCOUNT_SUSPENDED',
    email: null,
  });
  expect(JSON.stringify(afterRemove)).not.toContain(email);
});

test('FR15 the admin marks an event as handled and the list shows it', async () => {
  const cookie = await adminCookie();
  const event = await testEvent();
  const other = await testEvent({ message: 'Another event.' });

  const response = await markHandled(event.eventId, { handled: true }, cookie);
  expect(response.status).toBe(204);
  expect(await response.text()).toBe('');
  expect(await storedEvent(event.eventId)).toEqual({ ...event, handled: true });
  expect(await storedEvent(other.eventId)).toEqual(other);

  // Marking it again changes nothing and is not an error
  const again = await markHandled(event.eventId, { handled: true }, cookie);
  expect(again.status).toBe(204);

  const events = await (await listEvents(cookie)).json();
  expect(events).toContainEqual(shownEvent({ ...event, handled: true }, null));
  expect(events).toContainEqual(shownEvent(other, null));
});

test('Mark as handled only takes handled true', async () => {
  const cookie = await adminCookie();
  const event = await testEvent();

  for (const body of [{}, { handled: false }, { handled: 'true' }, { handled: null }]) {
    const response = await markHandled(event.eventId, body, cookie);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(NOT_HANDLED);
  }

  // The message, type and date never change, only the handled mark
  const withMore = await markHandled(
    event.eventId,
    { handled: true, message: 'Changed.', type: 'OTHER' },
    cookie,
  );
  expect(withMore.status).toBe(204);
  expect(await storedEvent(event.eventId)).toEqual({ ...event, handled: true });
});

test('Mark as handled gets 404 for an unknown event or a bad id', async () => {
  const cookie = await adminCookie();

  const unknown = await markHandled(2147483647, { handled: true }, cookie);
  expect(unknown.status).toBe(404);
  expect(await unknown.json()).toEqual(EVENT_NOT_FOUND);

  for (const id of ['abc', '1.5', '0', '2147483648']) {
    const response = await markHandled(id, { handled: true }, cookie);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual(BAD_ID);
  }
});

test('Mark as handled is for the admin only, from the app origin, as JSON', async () => {
  const patient = await createPatient();
  const patientCookie = await loginAs(patient.email, patient.password);
  const cookie = await adminCookie();
  const event = await testEvent();

  const asPatient = await markHandled(event.eventId, { handled: true }, patientCookie);
  expect(asPatient.status).toBe(403);
  expect(await asPatient.json()).toEqual(FORBIDDEN);

  const noCookie = await markHandled(event.eventId, { handled: true });
  expect(noCookie.status).toBe(401);
  expect(await noCookie.json()).toEqual(UNAUTHORIZED);

  const otherOrigin = await markHandled(
    event.eventId,
    { handled: true },
    cookie,
    'https://other-site.example',
  );
  expect(otherOrigin.status).toBe(403);
  expect(await otherOrigin.json()).toEqual(BAD_ORIGIN);

  const notJson = await handleRoute(
    new NextRequest(new URL(`/api/admin/events/${event.eventId}`, process.env.APP_ORIGIN), {
      method: 'PATCH',
      headers: { origin: process.env.APP_ORIGIN, 'content-type': 'text/plain', cookie },
      body: 'handled=true',
    }),
    withParams({ id: String(event.eventId) }),
  );
  expect(notJson.status).toBe(415);

  expect(await storedEvent(event.eventId)).toEqual(event);
});

test('a patient gets 403 and no cookie gets 401 on the events list', async () => {
  const patient = await createPatient();
  const patientCookie = await loginAs(patient.email, patient.password);

  const asPatient = await listEvents(patientCookie);
  expect(asPatient.status).toBe(403);
  expect(await asPatient.json()).toEqual(FORBIDDEN);

  const noCookie = await listEvents();
  expect(noCookie.status).toBe(401);
  expect(await noCookie.json()).toEqual(UNAUTHORIZED);
});
