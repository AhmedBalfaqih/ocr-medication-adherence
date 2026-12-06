import { afterAll, expect, test } from 'vitest';
import { POST as reportRoute } from '@/app/api/problem-reports/route';
import { prisma } from '@/lib/prisma';
import { createPatient, loginAs, makeRequest } from '../helpers';

const NO_PROBLEM = { error: { code: 'VALIDATION', message: 'Please choose a problem.' } };
const UNAUTHORIZED = { error: { code: 'UNAUTHORIZED', message: 'Please log in.' } };
const FORBIDDEN = { error: { code: 'FORBIDDEN', message: 'You cannot do that.' } };
const BAD_ORIGIN = { error: { code: 'BAD_ORIGIN', message: 'Request origin not allowed.' } };

afterAll(async () => {
  await prisma.$disconnect();
});

function sendReport(body, cookie, origin) {
  return reportRoute(makeRequest('/api/problem-reports', { method: 'POST', body, cookie, origin }));
}

async function loggedInPatient() {
  const patient = await createPatient();
  const cookie = await loginAs(patient.email, patient.password);
  return { ...patient, cookie };
}

function reportsOf(userId) {
  return prisma.systemEvent.findMany({
    where: { type: 'PROBLEM_REPORTED', userId },
    orderBy: { eventId: 'asc' },
    select: { type: true, message: true, userId: true, handled: true },
  });
}

test('FR15 a patient reports each fixed choice and the admin gets one event for each', async () => {
  const { user, cookie } = await loggedInPatient();

  for (const problem of ['REMINDERS', 'SCREEN', 'OTHER']) {
    const response = await sendReport({ problem }, cookie);
    expect(response.status).toBe(201);
    expect(await response.text()).toBe('');
  }

  const report = { type: 'PROBLEM_REPORTED', userId: user.userId, handled: false };
  expect(await reportsOf(user.userId)).toEqual([
    { ...report, message: 'A patient reported: Reminders are not arriving.' },
    { ...report, message: 'A patient reported: A screen does not work.' },
    { ...report, message: 'A patient reported: Something else.' },
  ]);
});

test('typed text never reaches the event, only the fixed words', async () => {
  const { user, cookie } = await loggedInPatient();

  const response = await sendReport(
    { problem: 'OTHER', message: 'My blood pressure is high', userId: 1 },
    cookie,
  );
  expect(response.status).toBe(201);
  const [report] = await reportsOf(user.userId);
  expect(report.message).toBe('A patient reported: Something else.');
  expect(JSON.stringify(await reportsOf(user.userId))).not.toContain('blood pressure');
});

test('anything but a fixed choice gets 400 and saves nothing', async () => {
  const { user, cookie } = await loggedInPatient();
  const bodies = [
    {},
    { problem: '' },
    { problem: 'reminders' },
    { problem: 'Reminders are not arriving' },
    { problem: 'BILLING' },
    { problem: null },
    { problem: 1 },
  ];

  for (const body of bodies) {
    const response = await sendReport(body, cookie);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(NO_PROBLEM);
  }
  expect(await reportsOf(user.userId)).toEqual([]);
});

test('only a patient can report: the admin gets 403 and no session gets 401', async () => {
  const adminCookie = await loginAs(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);
  const before = await prisma.systemEvent.count({ where: { type: 'PROBLEM_REPORTED' } });

  const asAdmin = await sendReport({ problem: 'SCREEN' }, adminCookie);
  expect(asAdmin.status).toBe(403);
  expect(await asAdmin.json()).toEqual(FORBIDDEN);

  const noSession = await sendReport({ problem: 'SCREEN' });
  expect(noSession.status).toBe(401);
  expect(await noSession.json()).toEqual(UNAUTHORIZED);

  expect(await prisma.systemEvent.count({ where: { type: 'PROBLEM_REPORTED' } })).toBe(before);
});

test('a report from another origin gets 403 and saves nothing', async () => {
  const { user, cookie } = await loggedInPatient();

  const response = await sendReport({ problem: 'REMINDERS' }, cookie, 'https://other-site.example');
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual(BAD_ORIGIN);
  expect(await reportsOf(user.userId)).toEqual([]);
});
