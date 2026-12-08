import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { afterAll, expect, test } from 'vitest';
import { GET as dashboardRoute } from '@/app/api/dashboard/route';
import { prisma } from '@/lib/prisma';
import { TIME_ZONE, addDays, todayIn } from '@/lib/time';
import {
  createDoseLog,
  createMedicine,
  createPatient,
  createReminder,
  createSchedule,
  loginAs,
  makeRequest,
} from '../helpers';

const MORNING = { name: 'Morning Tablet', dosage: '250 mg' };
const NIGHT = { name: 'Night Syrup', dosage: '5 mL' };
const NO_DOSES = { totalTaken: 0, totalMissed: 0, totalSkipped: 0, adherenceRate: null };
const NO_TOTALS = { daily: NO_DOSES, weekly: NO_DOSES, monthly: NO_DOSES };

const UNAUTHORIZED = { error: { code: 'UNAUTHORIZED', message: 'Please log in.' } };
const FORBIDDEN = { error: { code: 'FORBIDDEN', message: 'You cannot do that.' } };

afterAll(async () => {
  await prisma.$disconnect();
});

function openDashboard(cookie) {
  return dashboardRoute(makeRequest('/api/dashboard', { cookie }));
}

async function loggedInPatient() {
  const patient = await createPatient();
  const cookie = await loginAs(patient.email, patient.password);
  return { ...patient, cookie };
}

// A medicine with one daily schedule; each test adds the logs it needs
async function scheduleFor(userId, medicine) {
  const { medicineId } = await createMedicine(userId, medicine);
  return createSchedule(medicineId, { startDate: new Date('2026-01-01') });
}

// An answered dose, written straight to the database as the answer route would
async function loggedDose(scheduleId, status, date, time = '08:00') {
  // Any instant works, as long as each dose of a schedule has its own
  const reminder = await createReminder(scheduleId, {
    reminderTime: new Date(`${date}T${time}:00.000Z`),
    status: 'RESOLVED',
  });
  return createDoseLog(reminder, status, date, time);
}

test('a new patient gets zero totals, no rate and no medicines (UC7)', async () => {
  const { cookie } = await loggedInPatient();

  const response = await openDashboard(cookie);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    today: todayIn(TIME_ZONE),
    totals: NO_TOTALS,
    medicineCount: 0,
  });
});

test('a medicine with no answers yet counts, while the rate stays empty', async () => {
  const { user, cookie } = await loggedInPatient();
  await scheduleFor(user.userId, MORNING);

  const response = await openDashboard(cookie);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    today: todayIn(TIME_ZONE),
    totals: NO_TOTALS,
    medicineCount: 1,
  });
});

test('the totals are for today, the last 7 days and the last 30 days', async () => {
  const { user, cookie } = await loggedInPatient();
  const { scheduleId } = await scheduleFor(user.userId, MORNING);
  const today = todayIn(TIME_ZONE);
  await loggedDose(scheduleId, 'TAKEN', today);
  // The first day of the week, then the day before it
  await loggedDose(scheduleId, 'MISSED', addDays(today, -6));
  await loggedDose(scheduleId, 'SKIPPED', addDays(today, -7));
  // The first day of the month, then the day before it
  await loggedDose(scheduleId, 'SKIPPED', addDays(today, -29));
  await loggedDose(scheduleId, 'MISSED', addDays(today, -30));

  const response = await openDashboard(cookie);
  expect((await response.json()).totals).toEqual({
    daily: { totalTaken: 1, totalMissed: 0, totalSkipped: 0, adherenceRate: 100 },
    weekly: { totalTaken: 1, totalMissed: 1, totalSkipped: 0, adherenceRate: 50 },
    monthly: { totalTaken: 1, totalMissed: 1, totalSkipped: 2, adherenceRate: 25 },
  });
});

test('a patient with only old doses has empty totals', async () => {
  const { user, cookie } = await loggedInPatient();
  const { scheduleId } = await scheduleFor(user.userId, MORNING);
  await loggedDose(scheduleId, 'TAKEN', addDays(todayIn(TIME_ZONE), -30));

  const response = await openDashboard(cookie);
  expect((await response.json()).totals).toEqual(NO_TOTALS);
});

test('the dashboard counts only my doses and my medicines', async () => {
  const { user, cookie } = await loggedInPatient();
  const today = todayIn(TIME_ZONE);
  const morning = await scheduleFor(user.userId, MORNING);
  const night = await scheduleFor(user.userId, NIGHT);
  // A medicine with no dose times still counts
  await createMedicine(user.userId, { name: 'Spare Cream', dosage: '1 tube' });
  await loggedDose(morning.scheduleId, 'TAKEN', today, '08:00');
  await loggedDose(night.scheduleId, 'MISSED', today, '21:00');
  await loggedDose(morning.scheduleId, 'SKIPPED', today, '14:00');
  await loggedDose(night.scheduleId, 'TAKEN', today, '22:00');
  await loggedDose(morning.scheduleId, 'TAKEN', today, '09:00');

  const other = await loggedInPatient();
  const otherMedicine = { name: 'Other Tablet', dosage: '10 mg' };
  const otherSchedule = await scheduleFor(other.user.userId, otherMedicine);
  await loggedDose(otherSchedule.scheduleId, 'TAKEN', today, '08:00');
  await loggedDose(otherSchedule.scheduleId, 'TAKEN', today, '21:00');

  // Every dose is from today, so the three periods hold the same totals
  const mine = { totalTaken: 3, totalMissed: 1, totalSkipped: 1, adherenceRate: 60 };
  const theirs = { totalTaken: 2, totalMissed: 0, totalSkipped: 0, adherenceRate: 100 };

  const response = await openDashboard(cookie);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    today,
    totals: { daily: mine, weekly: mine, monthly: mine },
    medicineCount: 3,
  });

  const otherResponse = await openDashboard(other.cookie);
  expect(await otherResponse.json()).toEqual({
    today,
    totals: { daily: theirs, weekly: theirs, monthly: theirs },
    medicineCount: 1,
  });
});

test('Figure 5 a patient account with no Patient row has no dashboard to view', async () => {
  // Made by hand, as register() and the seed always make the Patient row
  const email = `no-patient-row-${randomUUID()}@example.com`;
  const password = 'test-password-123';
  await prisma.user.create({
    data: {
      name: 'Test Patient',
      email,
      passwordHash: await bcrypt.hash(password, 4),
      role: 'PATIENT',
    },
  });
  const cookie = await loginAs(email, password);

  const response = await openDashboard(cookie);
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({
    error: { code: 'NOT_FOUND', message: 'We could not find your patient details.' },
  });
});

test('the dashboard needs a session', async () => {
  const response = await openDashboard();
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual(UNAUTHORIZED);
});

test('the admin gets 403 on the dashboard', async () => {
  const adminCookie = await loginAs(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);

  const response = await openDashboard(adminCookie);
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual(FORBIDDEN);
});
