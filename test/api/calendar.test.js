import { afterAll, expect, test } from 'vitest';
import { GET as calendarRoute } from '@/app/api/calendar/route';
import { prisma } from '@/lib/prisma';
import { TIME_ZONE, addDays, todayIn } from '@/lib/time';
import { getCalendar } from '@/services/calendar';
import {
  createDoseLog,
  createMedicine,
  createPatient,
  createReminder,
  createSchedule,
  loginAs,
  makeRequest,
} from '../helpers';

const TABLET = { name: 'Morning Tablet', dosage: '250 mg' };
const SYRUP = { name: 'Night Syrup', dosage: '5 mL' };

// Tuesday 8 December 2026 at 15:00 in Cairo, which is UTC+2 in winter
const NOW = new Date('2026-12-08T13:00:00Z');

const UNAUTHORIZED = { error: { code: 'UNAUTHORIZED', message: 'Please log in.' } };
const FORBIDDEN = { error: { code: 'FORBIDDEN', message: 'You cannot do that.' } };
const BAD_DATE = { error: { code: 'VALIDATION', message: 'Please choose a valid date.' } };

afterAll(async () => {
  await prisma.$disconnect();
});

// One dose time of one medicine, with the start and end dates the test asks for
async function scheduleFor(userId, medicine, fields) {
  const { medicineId } = await createMedicine(userId, medicine);
  return createSchedule(medicineId, fields);
}

// An answered dose at an instant in UTC, with the local date and time its log keeps
async function answeredDose(schedule, status, instant, date, time) {
  const reminder = await createReminder(schedule.scheduleId, {
    reminderTime: new Date(instant),
    status: 'RESOLVED',
  });
  await createDoseLog(reminder, status, date, time);
}

// What the calendar should hold for one dose
function shown(schedule, medicine, date, time, status) {
  return {
    scheduleId: schedule.scheduleId,
    medicineName: medicine.name,
    dosage: medicine.dosage,
    date,
    time,
    status,
  };
}

function dosesOn(calendar, date) {
  return calendar.days.find((day) => day.date === date).doses;
}

test('with no start the calendar is three days back, today and three days ahead', async () => {
  const { user } = await createPatient();

  const calendar = await getCalendar(user.userId, undefined, NOW);
  expect(calendar).toEqual({
    today: '2026-12-08',
    earlier: '2026-11-28',
    later: '2026-12-12',
    days: [
      { date: '2026-12-05', doses: [] },
      { date: '2026-12-06', doses: [] },
      { date: '2026-12-07', doses: [] },
      { date: '2026-12-08', doses: [] },
      { date: '2026-12-09', doses: [] },
      { date: '2026-12-10', doses: [] },
      { date: '2026-12-11', doses: [] },
    ],
  });
});

test('today is the date in Cairo, also when it is still yesterday in UTC', async () => {
  const { user } = await createPatient();

  // 00:30 on 9 December in Cairo
  const calendar = await getCalendar(user.userId, undefined, new Date('2026-12-08T22:30:00Z'));
  expect(calendar.today).toBe('2026-12-09');
  expect(calendar.days[3].date).toBe('2026-12-09');
});

test('each dose sits on its day with its status, in time order', async () => {
  const { user } = await createPatient();
  const startDate = new Date('2026-12-07');
  const morning = await scheduleFor(user.userId, TABLET, { startDate, time: '08:00' });
  const noon = await scheduleFor(user.userId, TABLET, { startDate, time: '14:00' });
  const night = await scheduleFor(user.userId, SYRUP, { startDate, time: '21:00' });
  await answeredDose(night, 'MISSED', '2026-12-07T19:00:00Z', '2026-12-07', '21:00');
  await answeredDose(noon, 'SKIPPED', '2026-12-07T12:00:00Z', '2026-12-07', '14:00');
  await answeredDose(morning, 'TAKEN', '2026-12-07T06:00:00Z', '2026-12-07', '08:00');
  await answeredDose(morning, 'TAKEN', '2026-12-08T06:00:00Z', '2026-12-08', '08:00');
  // Due an hour ago with no answer yet
  await createReminder(noon.scheduleId, { reminderTime: new Date('2026-12-08T12:00:00Z') });
  // The waiting reminder of tonight's dose, which must not show the dose twice
  await createReminder(night.scheduleId, {
    reminderTime: new Date('2026-12-08T19:00:00Z'),
    status: 'PENDING',
  });

  const calendar = await getCalendar(user.userId, undefined, NOW);
  expect(dosesOn(calendar, '2026-12-06')).toEqual([]);
  expect(dosesOn(calendar, '2026-12-07')).toEqual([
    shown(morning, TABLET, '2026-12-07', '08:00', 'TAKEN'),
    shown(noon, TABLET, '2026-12-07', '14:00', 'SKIPPED'),
    shown(night, SYRUP, '2026-12-07', '21:00', 'MISSED'),
  ]);
  expect(dosesOn(calendar, '2026-12-08')).toEqual([
    shown(morning, TABLET, '2026-12-08', '08:00', 'TAKEN'),
    shown(noon, TABLET, '2026-12-08', '14:00', 'DUE'),
    shown(night, SYRUP, '2026-12-08', '21:00', 'UPCOMING'),
  ]);
  for (const date of ['2026-12-09', '2026-12-10', '2026-12-11']) {
    expect(dosesOn(calendar, date)).toEqual([
      shown(morning, TABLET, date, '08:00', 'UPCOMING'),
      shown(noon, TABLET, date, '14:00', 'UPCOMING'),
      shown(night, SYRUP, date, '21:00', 'UPCOMING'),
    ]);
  }
});

test('two doses at the same time are in name order, whatever their status', async () => {
  const { user } = await createPatient();
  const startDate = new Date('2026-12-08');
  const syrup = await scheduleFor(user.userId, SYRUP, { startDate, time: '08:00' });
  const tablet = await scheduleFor(user.userId, TABLET, { startDate, time: '08:00' });
  await answeredDose(syrup, 'TAKEN', '2026-12-08T06:00:00Z', '2026-12-08', '08:00');
  await createReminder(tablet.scheduleId, { reminderTime: new Date('2026-12-08T06:00:00Z') });

  const calendar = await getCalendar(user.userId, undefined, NOW);
  expect(dosesOn(calendar, '2026-12-08')).toEqual([
    shown(tablet, TABLET, '2026-12-08', '08:00', 'DUE'),
    shown(syrup, SYRUP, '2026-12-08', '08:00', 'TAKEN'),
  ]);
});

test('a snoozed dose is still due, and an old unanswered one stays on its own day', async () => {
  const { user } = await createPatient();
  // Saturdays and Tuesdays
  const schedule = await scheduleFor(user.userId, TABLET, {
    startDate: new Date('2026-12-05'),
    frequency: '2,6',
  });
  await createReminder(schedule.scheduleId, { reminderTime: new Date('2026-12-05T06:00:00Z') });
  await createReminder(schedule.scheduleId, {
    reminderTime: new Date('2026-12-08T06:00:00Z'),
    status: 'PENDING',
    snoozedUntil: new Date('2026-12-08T13:05:00Z'),
  });

  const calendar = await getCalendar(user.userId, undefined, NOW);
  expect(dosesOn(calendar, '2026-12-05')).toEqual([
    shown(schedule, TABLET, '2026-12-05', '08:00', 'DUE'),
  ]);
  expect(dosesOn(calendar, '2026-12-08')).toEqual([
    shown(schedule, TABLET, '2026-12-08', '08:00', 'DUE'),
  ]);
});

test('upcoming doses follow the chosen days and the start and end dates', async () => {
  const { user } = await createPatient();
  // Tuesdays, Wednesdays, Fridays and Saturdays
  const days = await scheduleFor(user.userId, TABLET, {
    startDate: new Date('2026-12-01'),
    frequency: '2,3,5,6',
  });
  const short = await scheduleFor(user.userId, SYRUP, {
    startDate: new Date('2026-12-10'),
    endDate: new Date('2026-12-10'),
    time: '21:00',
  });

  const calendar = await getCalendar(user.userId, undefined, NOW);
  // Nothing is made up for Saturday or for this morning, both before now
  expect(dosesOn(calendar, '2026-12-05')).toEqual([]);
  expect(dosesOn(calendar, '2026-12-08')).toEqual([]);
  expect(dosesOn(calendar, '2026-12-09')).toEqual([
    shown(days, TABLET, '2026-12-09', '08:00', 'UPCOMING'),
  ]);
  expect(dosesOn(calendar, '2026-12-10')).toEqual([
    shown(short, SYRUP, '2026-12-10', '21:00', 'UPCOMING'),
  ]);
  expect(dosesOn(calendar, '2026-12-11')).toEqual([
    shown(days, TABLET, '2026-12-11', '08:00', 'UPCOMING'),
  ]);
});

test('a dose time moved to later today shows the old answer and the coming dose', async () => {
  const { user } = await createPatient();
  const schedule = await scheduleFor(user.userId, TABLET, {
    startDate: new Date('2026-12-01'),
    time: '21:00',
    updatedAt: new Date('2026-12-08T10:00:00Z'),
  });
  // Answered at 08:00, before the time was changed
  await answeredDose(schedule, 'TAKEN', '2026-12-08T06:00:00Z', '2026-12-08', '08:00');

  const calendar = await getCalendar(user.userId, undefined, NOW);
  expect(dosesOn(calendar, '2026-12-08')).toEqual([
    shown(schedule, TABLET, '2026-12-08', '08:00', 'TAKEN'),
    shown(schedule, TABLET, '2026-12-08', '21:00', 'UPCOMING'),
  ]);
});

test('an earlier week holds only what was recorded, and a later one only coming doses', async () => {
  const { user } = await createPatient();
  const schedule = await scheduleFor(user.userId, TABLET, { startDate: new Date('2026-11-01') });
  await answeredDose(schedule, 'TAKEN', '2026-11-30T06:00:00Z', '2026-11-30', '08:00');

  const earlier = await getCalendar(user.userId, '2026-11-28', NOW);
  expect(earlier.earlier).toBe('2026-11-21');
  expect(earlier.later).toBe('2026-12-05');
  expect(dosesOn(earlier, '2026-11-30')).toEqual([
    shown(schedule, TABLET, '2026-11-30', '08:00', 'TAKEN'),
  ]);
  expect(dosesOn(earlier, '2026-12-01')).toEqual([]);

  const later = await getCalendar(user.userId, '2026-12-29', NOW);
  expect(later.today).toBe('2026-12-08');
  expect(later.days.map((day) => day.date)).toEqual([
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
    '2027-01-04',
  ]);
  for (const day of later.days) {
    expect(day.doses).toEqual([shown(schedule, TABLET, day.date, '08:00', 'UPCOMING')]);
  }
});

test('a dose at midnight belongs to the day that starts then, once in each week', async () => {
  const { user } = await createPatient();
  const schedule = await scheduleFor(user.userId, TABLET, {
    startDate: new Date('2026-12-01'),
    time: '00:00',
  });

  const week = await getCalendar(user.userId, '2026-12-12', NOW);
  for (const day of week.days) {
    expect(day.doses).toEqual([shown(schedule, TABLET, day.date, '00:00', 'UPCOMING')]);
  }
});

test('a dose the spring clock change skips shows once, at the time it is really due', async () => {
  const { user } = await createPatient();
  const schedule = await scheduleFor(user.userId, TABLET, {
    startDate: new Date('2026-04-01'),
    time: '00:30',
  });
  const now = new Date('2026-04-20T09:00:00Z');

  // The clock in Cairo jumps from 00:00 to 01:00 on 24 April 2026, the first day of this week
  const week = await getCalendar(user.userId, '2026-04-24', now);
  expect(dosesOn(week, '2026-04-24')).toEqual([
    shown(schedule, TABLET, '2026-04-24', '01:00', 'UPCOMING'),
  ]);
  expect(dosesOn(week, '2026-04-25')).toEqual([
    shown(schedule, TABLET, '2026-04-25', '00:30', 'UPCOMING'),
  ]);
  // The week before ends on 23 April and must not hold it too
  const before = await getCalendar(user.userId, '2026-04-17', now);
  expect(dosesOn(before, '2026-04-23')).toEqual([
    shown(schedule, TABLET, '2026-04-23', '00:30', 'UPCOMING'),
  ]);
});

test('DR5 the doses of another patient never show in my calendar', async () => {
  const me = await createPatient();
  const other = await createPatient();
  const schedule = await scheduleFor(other.user.userId, TABLET, {
    startDate: new Date('2026-12-01'),
  });
  await answeredDose(schedule, 'TAKEN', '2026-12-07T06:00:00Z', '2026-12-07', '08:00');
  await createReminder(schedule.scheduleId, { reminderTime: new Date('2026-12-08T06:00:00Z') });

  const mine = await getCalendar(me.user.userId, undefined, NOW);
  expect(mine.days.flatMap((day) => day.doses)).toEqual([]);
  const theirs = await getCalendar(other.user.userId, undefined, NOW);
  expect(theirs.days.flatMap((day) => day.doses)).toHaveLength(5);
});

function openCalendar(cookie, query = '') {
  return calendarRoute(makeRequest(`/api/calendar${query}`, { cookie }));
}

test('the route answers this week, or the week that starts on the date asked for', async () => {
  const patient = await createPatient();
  const cookie = await loginAs(patient.email, patient.password);
  const today = todayIn(TIME_ZONE);

  const thisWeek = await openCalendar(cookie);
  expect(thisWeek.status).toBe(200);
  const body = await thisWeek.json();
  expect(body.today).toBe(today);
  expect(body.days[0].date).toBe(addDays(today, -3));

  const asked = await openCalendar(cookie, '?start=2026-02-01');
  expect(asked.status).toBe(200);
  const askedBody = await asked.json();
  expect(askedBody.days[0].date).toBe('2026-02-01');
  expect(askedBody.days[6].date).toBe('2026-02-07');
});

test('a start that is not a date, or is far away, gets 400', async () => {
  const patient = await createPatient();
  const cookie = await loginAs(patient.email, patient.password);

  for (const start of ['', 'tomorrow', '2026-02-30', '1999-12-31', '2101-01-01', '9999-12-31']) {
    const response = await openCalendar(cookie, `?start=${start}`);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(BAD_DATE);
  }
});

test('the calendar needs a session, and the admin gets 403', async () => {
  const loggedOut = await openCalendar();
  expect(loggedOut.status).toBe(401);
  expect(await loggedOut.json()).toEqual(UNAUTHORIZED);

  const adminCookie = await loginAs(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);
  const admin = await openCalendar(adminCookie);
  expect(admin.status).toBe(403);
  expect(await admin.json()).toEqual(FORBIDDEN);
});
