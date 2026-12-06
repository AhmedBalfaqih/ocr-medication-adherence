import { afterAll, expect, test } from 'vitest';
import { prisma } from '@/lib/prisma';
import { timeValue } from '@/lib/time';
import { getAdherenceRate, getStatistics } from '@/services/dashboard';
import { getHistory } from '@/services/dose-log';
import {
  createDoseLog,
  createMedicine,
  createPatient,
  createReminder,
  createSchedule,
} from '../helpers';

const MORNING = { name: 'Morning Tablet', dosage: '250 mg' };
const NIGHT = { name: 'Night Syrup', dosage: '5 mL' };

afterAll(async () => {
  await prisma.$disconnect();
});

// A medicine with one daily schedule; each test adds the logs it needs
async function scheduleFor(userId, medicine) {
  const { medicineId } = await createMedicine(userId, medicine);
  return createSchedule(medicineId, { startDate: new Date('2026-03-01') });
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

// Many answered doses at 08:00 on days in a row from 1 March 2026, the logs in one createMany
async function loggedDoses(scheduleId, statuses) {
  // Each log needs its own reminder, so those are made first
  const reminders = await prisma.reminder.createManyAndReturn({
    data: statuses.map((_, index) => ({
      scheduleId,
      reminderTime: new Date(Date.UTC(2026, 2, 1 + index, 8)),
      status: 'RESOLVED',
    })),
  });
  return prisma.doseLog.createMany({
    data: reminders.map((reminder, index) => ({
      scheduleId,
      reminderId: reminder.reminderId,
      status: statuses[index],
      date: new Date(reminder.reminderTime.toISOString().slice(0, 10)),
      time: timeValue('08:00'),
    })),
  });
}

// The statistics as a plain object, so one comparison checks all three
async function totalsOf(userId) {
  return Object.fromEntries(await getStatistics(userId));
}

// What the history should hold for one log
function shown(log, medicine, date, time) {
  return {
    logId: log.logId,
    medicineName: medicine.name,
    dosage: medicine.dosage,
    date,
    time,
    status: log.status,
  };
}

test('Figure 5 getStatistics() returns a Map with the three totals by their Figure 5 names', async () => {
  const { user } = await createPatient();
  const schedule = await scheduleFor(user.userId, MORNING);
  for (const [index, status] of ['TAKEN', 'MISSED', 'TAKEN', 'SKIPPED'].entries()) {
    await loggedDose(schedule.scheduleId, status, `2026-03-1${index}`);
  }

  const statistics = await getStatistics(user.userId);
  expect(statistics).toBeInstanceOf(Map);
  expect([...statistics.entries()]).toEqual([
    ['totalTaken', 2],
    ['totalMissed', 1],
    ['totalSkipped', 1],
  ]);
});

test('a new patient has zero totals, no rate and an empty history', async () => {
  const { user } = await createPatient();

  const statistics = await getStatistics(user.userId);
  expect(Object.fromEntries(statistics)).toEqual({
    totalTaken: 0,
    totalMissed: 0,
    totalSkipped: 0,
  });
  expect(getAdherenceRate(statistics)).toBeNull();
  expect(await getHistory(user.userId)).toEqual([]);
});

test('the rate counts skipped doses: 3 taken, 1 missed and 1 skipped give 60', async () => {
  const { user } = await createPatient();
  const schedule = await scheduleFor(user.userId, MORNING);
  const statuses = ['TAKEN', 'MISSED', 'TAKEN', 'SKIPPED', 'TAKEN'];
  for (const [index, status] of statuses.entries()) {
    await loggedDose(schedule.scheduleId, status, `2026-03-1${index}`);
  }

  const statistics = await getStatistics(user.userId);
  expect(Object.fromEntries(statistics)).toEqual({
    totalTaken: 3,
    totalMissed: 1,
    totalSkipped: 1,
  });
  expect(getAdherenceRate(statistics)).toBe(60);
});

test('the rate is rounded down to a whole percent', async () => {
  const first = await createPatient();
  const firstSchedule = await scheduleFor(first.user.userId, MORNING);
  // 2 of 3 is 66.7%, rounded down to 66
  for (const [index, status] of ['TAKEN', 'TAKEN', 'SKIPPED'].entries()) {
    await loggedDose(firstSchedule.scheduleId, status, `2026-03-1${index}`);
  }
  const second = await createPatient();
  const secondSchedule = await scheduleFor(second.user.userId, MORNING);
  // 1 of 3 is 33.3%, rounded down to 33
  for (const [index, status] of ['TAKEN', 'MISSED', 'MISSED'].entries()) {
    await loggedDose(secondSchedule.scheduleId, status, `2026-03-1${index}`);
  }

  expect(getAdherenceRate(await getStatistics(first.user.userId))).toBe(66);
  expect(getAdherenceRate(await getStatistics(second.user.userId))).toBe(33);
});

test('the rate is 100 only when every logged dose was taken: 200 of 201 give 99', async () => {
  const oneMissed = await createPatient();
  const oneMissedSchedule = await scheduleFor(oneMissed.user.userId, MORNING);
  // 200 of 201 is 99.5%, which rounding to the nearest would show as 100
  await loggedDoses(oneMissedSchedule.scheduleId, ['MISSED', ...Array(200).fill('TAKEN')]);
  const allTaken = await createPatient();
  const allTakenSchedule = await scheduleFor(allTaken.user.userId, MORNING);
  await loggedDoses(allTakenSchedule.scheduleId, Array(201).fill('TAKEN'));

  expect(await totalsOf(oneMissed.user.userId)).toEqual({
    totalTaken: 200,
    totalMissed: 1,
    totalSkipped: 0,
  });
  expect(getAdherenceRate(await getStatistics(oneMissed.user.userId))).toBe(99);
  expect(getAdherenceRate(await getStatistics(allTaken.user.userId))).toBe(100);
});

test('the rate is worked out in whole numbers: 29 taken of 100 give 29', () => {
  // (29 / 100) * 100 is 28.999... in JavaScript, which would round down to 28
  const statistics = new Map([
    ['totalTaken', 29],
    ['totalMissed', 0],
    ['totalSkipped', 71],
  ]);
  expect(getAdherenceRate(statistics)).toBe(29);
});

test('the rate stays null while a patient with dose times has no logs', async () => {
  const { user } = await createPatient();
  await scheduleFor(user.userId, MORNING);

  expect(getAdherenceRate(await getStatistics(user.userId))).toBeNull();
});

test('the history is newest first by date, then time, then key', async () => {
  const { user } = await createPatient();
  const morning = await scheduleFor(user.userId, MORNING);
  const night = await scheduleFor(user.userId, NIGHT);
  const first = await loggedDose(morning.scheduleId, 'TAKEN', '2026-03-10', '08:00');
  const second = await loggedDose(night.scheduleId, 'MISSED', '2026-03-10', '21:00');
  const third = await loggedDose(morning.scheduleId, 'SKIPPED', '2026-03-11', '08:00');
  const fourth = await loggedDose(night.scheduleId, 'TAKEN', '2026-03-09', '21:00');
  // Same date and time on two medicines: the later log comes first
  const fifth = await loggedDose(morning.scheduleId, 'TAKEN', '2026-03-12', '08:00');
  const sixth = await loggedDose(night.scheduleId, 'TAKEN', '2026-03-12', '08:00');

  const history = await getHistory(user.userId);
  expect(history).toEqual([
    shown(sixth, NIGHT, '2026-03-12', '08:00'),
    shown(fifth, MORNING, '2026-03-12', '08:00'),
    shown(third, MORNING, '2026-03-11', '08:00'),
    shown(second, NIGHT, '2026-03-10', '21:00'),
    shown(first, MORNING, '2026-03-10', '08:00'),
    shown(fourth, NIGHT, '2026-03-09', '21:00'),
  ]);
  expect(await getHistory(user.userId, 2)).toEqual(history.slice(0, 2));
});

test('the logs of another patient never change my totals or my history', async () => {
  const me = await createPatient();
  const mySchedule = await scheduleFor(me.user.userId, MORNING);
  const myLog = await loggedDose(mySchedule.scheduleId, 'TAKEN', '2026-03-10');
  const other = await createPatient();
  const otherSchedule = await scheduleFor(other.user.userId, NIGHT);
  // Newer than mine, so a leak would sit at the top of my history
  const otherLogs = [
    await loggedDose(otherSchedule.scheduleId, 'MISSED', '2026-03-11'),
    await loggedDose(otherSchedule.scheduleId, 'MISSED', '2026-03-12'),
    await loggedDose(otherSchedule.scheduleId, 'SKIPPED', '2026-03-13'),
  ];

  expect(await totalsOf(me.user.userId)).toEqual({
    totalTaken: 1,
    totalMissed: 0,
    totalSkipped: 0,
  });
  expect(await getHistory(me.user.userId)).toEqual([shown(myLog, MORNING, '2026-03-10', '08:00')]);

  expect(await totalsOf(other.user.userId)).toEqual({
    totalTaken: 0,
    totalMissed: 2,
    totalSkipped: 1,
  });
  expect(getAdherenceRate(await getStatistics(other.user.userId))).toBe(0);
  expect(await getHistory(other.user.userId)).toEqual([
    shown(otherLogs[2], NIGHT, '2026-03-13', '08:00'),
    shown(otherLogs[1], NIGHT, '2026-03-12', '08:00'),
    shown(otherLogs[0], NIGHT, '2026-03-11', '08:00'),
  ]);
});
