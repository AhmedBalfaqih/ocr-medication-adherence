import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { POST as tickRoute } from '@/app/api/cron/tick/route';
import { prisma } from '@/lib/prisma';
import { timeText, timeValue } from '@/lib/time';
import { addReminders, reminderTimes, trigger } from '@/services/reminder';
import { updateSchedule } from '@/services/schedule';
import {
  createDoseLog,
  createMedicine,
  createPatient,
  createReminder,
  createSchedule,
} from '../helpers';

// No push leaves the test; each one reports success unless a test says otherwise
const { sendPush } = vi.hoisted(() => ({ sendPush: vi.fn() }));
vi.mock('@/lib/push', () => ({ sendPush }));

// occurrencesBetween() throws while a test asks, to make the first step of the tick fail
const { brokenTime } = vi.hoisted(() => ({ brokenTime: { on: false } }));
vi.mock('@/lib/time', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    occurrencesBetween: (...args) => {
      if (brokenTime.on) throw new RangeError('A broken schedule');
      return actual.occurrencesBetween(...args);
    },
  };
});

// The made up doses below are in early 2024, when Cairo was UTC+2, so 08:00 there is 06:00 UTC
const DAY = 24 * 60 * 60 * 1000;
const WRONG_SECRET = { error: { code: 'UNAUTHORIZED', message: 'Wrong cron secret.' } };
const PUSH_FAILED_MESSAGE = 'A reminder could not be sent to one device.';

beforeEach(() => {
  sendPush.mockReset();
  sendPush.mockResolvedValue({ ok: true });
  brokenTime.on = false;
});

afterAll(async () => {
  await prisma.$disconnect();
});

// cron-job.org sends the secret and no Origin
function tickRequest(secret) {
  const headers = secret === undefined ? {} : { 'x-cron-secret': secret };
  return new NextRequest(new URL('/api/cron/tick', process.env.APP_ORIGIN), {
    method: 'POST',
    headers,
  });
}

// A patient with one medicine and one device, so a sent reminder reaches sendPush
async function patientWithDevice() {
  const { user } = await createPatient();
  const medicine = await createMedicine(user.userId, { name: 'Testamol', dosage: '500 mg' });
  const device = await prisma.pushSubscription.create({
    data: {
      userId: user.userId,
      endpoint: `https://push.example.com/send/${randomUUID()}`,
      p256dh: 'test-p256dh-key',
      auth: 'test-auth-secret',
    },
  });
  return { user, medicine, device };
}

// A daily dose time between two local dates, both days included
function dailyAt(medicineId, time, startDate, endDate = startDate) {
  return createSchedule(medicineId, {
    time,
    startDate: new Date(startDate),
    endDate: new Date(endDate),
  });
}

// The patient changes a dose time at a set moment, the way the dose time screen saves it
function changeTime(user, schedule, time, now) {
  return updateSchedule(
    user.userId,
    schedule.scheduleId,
    {
      time,
      frequency: schedule.frequency,
      startDate: schedule.startDate.toISOString().slice(0, 10),
      endDate: schedule.endDate ? schedule.endDate.toISOString().slice(0, 10) : '',
    },
    new Date(now),
  );
}

// A @db.Date is stored as UTC midnight
function daysAgo(days) {
  return new Date(new Date(Date.now() - days * DAY).toISOString().slice(0, 10));
}

function remindersOf(scheduleId) {
  return prisma.reminder.findMany({ where: { scheduleId }, orderBy: { reminderTime: 'asc' } });
}

function timesOf(reminders) {
  return reminders.map((reminder) => reminder.reminderTime.toISOString());
}

function storedReminder(reminderId) {
  return prisma.reminder.findUnique({ where: { reminderId } });
}

function logsOf(reminderId) {
  return prisma.doseLog.findMany({
    where: { reminderId },
    select: { scheduleId: true, status: true, date: true, time: true },
  });
}

function missedLog(scheduleId, date, time) {
  return { scheduleId, status: 'MISSED', date: new Date(date), time: timeValue(time) };
}

function pushesFor(reminderId) {
  return sendPush.mock.calls.filter(([, payload]) => payload.reminderId === reminderId);
}

function pushesTo(device) {
  return sendPush.mock.calls.filter(([target]) => target.endpoint === device.endpoint);
}

test('a missing, empty or wrong cron secret gets 401 and creates nothing', async () => {
  const { medicine } = await patientWithDevice();
  // Started three days ago, so a dose falls in the last 24 hours
  const schedule = await createSchedule(medicine.medicineId, { startDate: daysAgo(3) });
  const secret = process.env.CRON_SECRET;
  const sameLength = `${secret.slice(0, -1)}${secret.endsWith('x') ? 'y' : 'x'}`;

  for (const given of [undefined, '', 'wrong', sameLength, `${secret}x`]) {
    const response = await tickRoute(tickRequest(given));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual(WRONG_SECRET);
  }
  expect(await remindersOf(schedule.scheduleId)).toEqual([]);
  expect(sendPush).not.toHaveBeenCalled();
});

test('with no cron secret set on the server every tick gets 401', async () => {
  vi.stubEnv('CRON_SECRET', '');
  try {
    for (const given of [undefined, '']) {
      const response = await tickRoute(tickRequest(given));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual(WRONG_SECRET);
    }
  } finally {
    vi.unstubAllEnvs();
  }
});

test('the right cron secret runs trigger() and answers 204', async () => {
  const { medicine } = await patientWithDevice();
  const schedule = await createSchedule(medicine.medicineId, { startDate: daysAgo(3) });

  const before = new Date();
  const response = await tickRoute(tickRequest(process.env.CRON_SECRET));
  const after = new Date();
  expect(response.status).toBe(204);
  expect(await response.text()).toBe('');

  // The tick ran between the two moments: the doses of the last day and the next one to come
  const rule = { ...schedule, time: timeText(schedule.time) };
  const expected = [before, after].map((now) =>
    reminderTimes(rule, now).map((instant) => instant.toISOString()),
  );
  expect(expected).toContainEqual(timesOf(await remindersOf(schedule.scheduleId)));
});

test('two ticks at the same moment leave the same reminder rows', async () => {
  const { medicine } = await patientWithDevice();
  const morning = await dailyAt(medicine.medicineId, '08:00', '2024-01-10', '2024-01-12');
  const evening = await dailyAt(medicine.medicineId, '20:00', '2024-01-10', '2024-01-12');
  // 09:00 in Cairo on 11 January
  const now = new Date('2024-01-11T07:00:00Z');

  await trigger(now);
  const afterFirst = [
    ...(await remindersOf(morning.scheduleId)),
    ...(await remindersOf(evening.scheduleId)),
  ];
  // Each schedule has its due dose, sent, and its next dose, waiting
  expect(timesOf(afterFirst)).toEqual([
    '2024-01-11T06:00:00.000Z',
    '2024-01-12T06:00:00.000Z',
    '2024-01-10T18:00:00.000Z',
    '2024-01-11T18:00:00.000Z',
  ]);
  expect(afterFirst.map((reminder) => reminder.status)).toEqual([
    'SENT',
    'PENDING',
    'SENT',
    'PENDING',
  ]);

  await trigger(now);
  const afterSecond = [
    ...(await remindersOf(morning.scheduleId)),
    ...(await remindersOf(evening.scheduleId)),
  ];
  expect(afterSecond).toEqual(afterFirst);
  const [morningDose, morningNext, eveningDose, eveningNext] = afterSecond;
  expect(pushesFor(morningDose.reminderId)).toHaveLength(1);
  expect(pushesFor(eveningDose.reminderId)).toHaveLength(1);
  expect(pushesFor(morningNext.reminderId)).toEqual([]);
  expect(pushesFor(eveningNext.reminderId)).toEqual([]);
});

test('Figure 5 the tick keeps one waiting reminder per schedule, the next dose after now', async () => {
  const { medicine } = await patientWithDevice();
  const schedule = await dailyAt(medicine.medicineId, '08:00', '2024-05-01', '2024-05-31');

  // Cairo is UTC+3 in May 2024, so 08:00 there is 05:00 UTC; ticks before, at and after a dose
  const moments = [
    '2024-05-02T04:59:00Z',
    '2024-05-02T05:00:00Z',
    '2024-05-02T05:01:00Z',
    '2024-05-02T20:00:00Z',
    '2024-05-03T05:00:00Z',
  ];
  for (const moment of moments) {
    const now = new Date(moment);
    await trigger(now);
    // After each tick, exactly one reminder is still to come, and it is never pushed early
    const reminders = await remindersOf(schedule.scheduleId);
    const waiting = reminders.filter((reminder) => reminder.reminderTime > now);
    expect(waiting).toHaveLength(1);
    expect(waiting[0].status).toBe('PENDING');
    expect(pushesFor(waiting[0].reminderId)).toEqual([]);
  }
  expect(timesOf(await remindersOf(schedule.scheduleId)).at(-1)).toBe('2024-05-04T05:00:00.000Z');

  // A waiting reminder that went missing is made again by the next tick
  await prisma.reminder.deleteMany({
    where: { scheduleId: schedule.scheduleId, reminderTime: { gt: new Date(moments.at(-1)) } },
  });
  await trigger(new Date('2024-05-03T06:00:00Z'));
  expect(timesOf(await remindersOf(schedule.scheduleId)).at(-1)).toBe('2024-05-04T05:00:00.000Z');
});

test('after missed ticks the next tick sends only the doses of the last 24 hours', async () => {
  const { medicine, device } = await patientWithDevice();
  const morning = await dailyAt(medicine.medicineId, '08:00', '2024-02-04', '2024-02-29');
  const evening = await dailyAt(medicine.medicineId, '20:00', '2024-02-04', '2024-02-29');
  const target = { endpoint: device.endpoint, p256dh: device.p256dh, auth: device.auth };

  // The last tick ran at 07:00 in Cairo on 4 February, before the first dose
  await trigger(new Date('2024-02-04T05:00:00Z'));
  expect(timesOf(await remindersOf(morning.scheduleId))).toEqual(['2024-02-04T06:00:00.000Z']);
  expect(timesOf(await remindersOf(evening.scheduleId))).toEqual(['2024-02-04T18:00:00.000Z']);
  expect(sendPush).not.toHaveBeenCalled();

  // No tick ran again until 19:30 on 5 February, so 08:00 on 4 February is more than a day old
  const now = new Date('2024-02-05T17:30:00Z');
  await trigger(now);
  const [oldMorning, morningDose, nextMorning] = await remindersOf(morning.scheduleId);
  const [eveningDose, nextEvening] = await remindersOf(evening.scheduleId);
  expect(morningDose).toMatchObject({
    reminderTime: new Date('2024-02-05T06:00:00Z'),
    status: 'SENT',
  });
  expect(eveningDose).toMatchObject({
    reminderTime: new Date('2024-02-04T18:00:00Z'),
    status: 'SENT',
  });
  expect(nextMorning).toMatchObject({
    reminderTime: new Date('2024-02-06T06:00:00Z'),
    status: 'PENDING',
  });
  expect(nextEvening).toMatchObject({
    reminderTime: new Date('2024-02-05T18:00:00Z'),
    status: 'PENDING',
  });

  // The dose more than a day old is never pushed; its next dose has passed, so it is missed
  expect(pushesFor(oldMorning.reminderId)).toEqual([]);
  expect(await logsOf(oldMorning.reminderId)).toEqual([
    missedLog(morning.scheduleId, '2024-02-04', '08:00'),
  ]);

  // NIR2 each push names the medicine, its dose and the local time
  expect(pushesFor(morningDose.reminderId)).toEqual([
    [
      target,
      {
        reminderId: morningDose.reminderId,
        title: 'Testamol',
        body: '500 mg due at 08:00',
        url: `/doses/${morningDose.reminderId}`,
      },
    ],
  ]);
  expect(pushesFor(eveningDose.reminderId)).toEqual([
    [
      target,
      {
        reminderId: eveningDose.reminderId,
        title: 'Testamol',
        body: '500 mg due at 20:00',
        url: `/doses/${eveningDose.reminderId}`,
      },
    ],
  ]);
  expect(sendPush).toHaveBeenCalledTimes(2);

  // Each next dose is still to come, so neither sent dose is missed yet
  expect(await logsOf(morningDose.reminderId)).toEqual([]);
  expect(await logsOf(eveningDose.reminderId)).toEqual([]);
});

test('two ticks at once send each reminder once', async () => {
  const { medicine } = await patientWithDevice();
  const schedules = [];
  for (const time of ['08:00', '08:10', '08:20']) {
    schedules.push(await dailyAt(medicine.medicineId, time, '2024-03-04'));
  }
  // 08:30 in Cairo on 4 March, after all three doses
  const now = new Date('2024-03-04T06:30:00Z');

  await Promise.all([trigger(now), trigger(now)]);
  for (const schedule of schedules) {
    // The schedules end that day, so there is no next dose to wait for
    const reminders = await remindersOf(schedule.scheduleId);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({ status: 'SENT' });
    expect(pushesFor(reminders[0].reminderId)).toHaveLength(1);
  }
});

test('UC6 an unanswered dose is missed once the next dose is due, and an answered one stays', async () => {
  const { medicine } = await patientWithDevice();
  const unanswered = await dailyAt(medicine.medicineId, '08:00', '2024-03-11', '2024-03-20');
  const answered = await dailyAt(medicine.medicineId, '08:00', '2024-03-11', '2024-03-20');
  const lastDay = await dailyAt(medicine.medicineId, '08:00', '2024-03-11');

  // 08:00 in Cairo on 11 March
  await trigger(new Date('2024-03-11T06:00:00Z'));
  const [firstDose] = await remindersOf(unanswered.scheduleId);
  const [answeredDose] = await remindersOf(answered.scheduleId);
  const [lastDose] = await remindersOf(lastDay.scheduleId);

  // The patient answers Taken, saved the way the dose route saves it
  await createDoseLog(answeredDose, 'TAKEN', '2024-03-11');
  await prisma.reminder.update({
    where: { reminderId: answeredDose.reminderId },
    data: { status: 'RESOLVED' },
  });

  // 22:00 the same day, before the next dose
  await trigger(new Date('2024-03-11T20:00:00Z'));
  expect(await storedReminder(firstDose.reminderId)).toMatchObject({ status: 'SENT' });
  expect(await logsOf(firstDose.reminderId)).toEqual([]);
  expect(await logsOf(lastDose.reminderId)).toEqual([]);

  // 08:00 the next day, when the next dose is due; a second tick changes nothing
  const nextDay = new Date('2024-03-12T06:00:00Z');
  await trigger(nextDay);
  await trigger(nextDay);

  expect(await logsOf(firstDose.reminderId)).toEqual([
    missedLog(unanswered.scheduleId, '2024-03-11', '08:00'),
  ]);
  expect(await storedReminder(firstDose.reminderId)).toMatchObject({ status: 'RESOLVED' });
  expect(await logsOf(answeredDose.reminderId)).toEqual([
    {
      scheduleId: answered.scheduleId,
      status: 'TAKEN',
      date: new Date('2024-03-11'),
      time: timeValue('08:00'),
    },
  ]);
  expect(await storedReminder(answeredDose.reminderId)).toMatchObject({ status: 'RESOLVED' });

  // The last dose of a schedule that ended is missed when its next dose would have been due
  expect(await logsOf(lastDose.reminderId)).toEqual([
    missedLog(lastDay.scheduleId, '2024-03-11', '08:00'),
  ]);
  expect(await remindersOf(lastDay.scheduleId)).toHaveLength(1);

  // The new day's dose was waiting, is now sent and waits for an answer; the next one waits
  const [, secondDose, thirdDose, ...rest] = await remindersOf(unanswered.scheduleId);
  expect(rest).toEqual([]);
  expect(secondDose).toMatchObject({ reminderTime: nextDay, status: 'SENT' });
  expect(pushesFor(secondDose.reminderId)).toHaveLength(1);
  expect(await logsOf(secondDose.reminderId)).toEqual([]);
  expect(thirdDose).toMatchObject({
    reminderTime: new Date('2024-03-13T06:00:00Z'),
    status: 'PENDING',
  });
});

test('a dose time moved later gets no reminder for the day before the change', async () => {
  const { user, medicine } = await patientWithDevice();
  const schedule = await dailyAt(medicine.medicineId, '08:00', '2024-04-01', '2024-04-10');
  const morningTime = new Date('2024-04-02T06:00:00Z');
  const eveningTime = new Date('2024-04-02T19:30:00Z');

  // 08:00 in Cairo on 2 April, so that dose is sent and 3 April's waits
  await trigger(morningTime);
  const [morningDose, waiting] = await remindersOf(schedule.scheduleId);
  expect(morningDose).toMatchObject({ reminderTime: morningTime, status: 'SENT' });
  expect(waiting).toMatchObject({
    reminderTime: new Date('2024-04-03T06:00:00Z'),
    status: 'PENDING',
  });

  // At 10:00 the patient moves the time to 21:30; the waiting 08:00 makes way for 21:30
  await changeTime(user, schedule, '21:30', '2024-04-02T08:00:00Z');
  expect(timesOf(await remindersOf(schedule.scheduleId))).toEqual([
    morningTime.toISOString(),
    eveningTime.toISOString(),
  ]);

  // 21:30 on 1 April is within the last 24 hours, but it was never a dose
  await trigger(new Date('2024-04-02T08:01:00Z'));
  expect(timesOf(await remindersOf(schedule.scheduleId))).toEqual([
    morningTime.toISOString(),
    eveningTime.toISOString(),
  ]);
  expect(pushesFor(morningDose.reminderId)).toHaveLength(1);

  // 21:30 on 2 April: the new time is sent and the open 08:00 dose is missed
  await trigger(eveningTime);
  const afterEvening = await remindersOf(schedule.scheduleId);
  expect(timesOf(afterEvening)).toEqual([
    morningTime.toISOString(),
    eveningTime.toISOString(),
    '2024-04-03T19:30:00.000Z',
  ]);
  expect(afterEvening[1]).toMatchObject({ status: 'SENT' });
  expect(await logsOf(morningDose.reminderId)).toEqual([
    missedLog(schedule.scheduleId, '2024-04-02', '08:00'),
  ]);
});

test('FR10 a dose time already past today when it is added starts tomorrow', async () => {
  const { medicine } = await patientWithDevice();
  // 08:00 from 15 January, added at 14:00 in Cairo that day, which is 12:00 UTC
  const schedule = await createSchedule(medicine.medicineId, {
    time: '08:00',
    startDate: new Date('2024-01-15'),
    endDate: new Date('2024-01-16'),
    updatedAt: new Date('2024-01-15T12:00:00Z'),
  });
  const nextMorning = new Date('2024-01-16T06:00:00Z');

  // The next tick at 14:01 and a late one at 23:59 make nothing for the 08:00 that had passed
  await trigger(new Date('2024-01-15T12:01:00Z'));
  await trigger(new Date('2024-01-15T21:59:00Z'));
  const [waiting, ...others] = await remindersOf(schedule.scheduleId);
  expect(others).toEqual([]);
  expect(waiting).toMatchObject({ reminderTime: nextMorning, status: 'PENDING' });
  expect(sendPush).not.toHaveBeenCalled();

  // 08:00 the next day
  await trigger(nextMorning);
  const [dose, ...rest] = await remindersOf(schedule.scheduleId);
  expect(rest).toEqual([]);
  expect(dose).toMatchObject({ reminderId: waiting.reminderId, status: 'SENT' });
  expect(pushesFor(dose.reminderId)).toHaveLength(1);
});

test('FR10 a dose time still to come today when it is added is due today', async () => {
  const { medicine } = await patientWithDevice();
  // 16:00 on 18 January, added at 14:00 in Cairo that day, which is 12:00 UTC
  const schedule = await createSchedule(medicine.medicineId, {
    time: '16:00',
    startDate: new Date('2024-01-18'),
    endDate: new Date('2024-01-18'),
    updatedAt: new Date('2024-01-18T12:00:00Z'),
  });
  const doseTime = new Date('2024-01-18T14:00:00Z');

  await trigger(new Date('2024-01-18T12:01:00Z'));
  expect(await remindersOf(schedule.scheduleId)).toEqual([
    expect.objectContaining({ reminderTime: doseTime, status: 'PENDING' }),
  ]);
  expect(sendPush).not.toHaveBeenCalled();

  // 16:00 that day
  await trigger(doseTime);
  const [dose, ...rest] = await remindersOf(schedule.scheduleId);
  expect(rest).toEqual([]);
  expect(dose).toMatchObject({ reminderTime: doseTime, status: 'SENT' });
  expect(pushesFor(dose.reminderId)).toHaveLength(1);
});

test('FR10 a dose time changed to a time already past today starts tomorrow', async () => {
  const { user, medicine } = await patientWithDevice();
  const schedule = await dailyAt(medicine.medicineId, '20:00', '2024-01-24', '2024-01-25');
  const nextMorning = new Date('2024-01-25T07:00:00Z');

  // At 14:00 in Cairo on 24 January, 12:00 UTC, the patient changes 20:00 to 09:00
  await changeTime(user, schedule, '09:00', '2024-01-24T12:00:00Z');

  // Ticks at 14:01 and 20:00 that day make no 09:00 dose and no dose at the old time
  await trigger(new Date('2024-01-24T12:01:00Z'));
  await trigger(new Date('2024-01-24T18:00:00Z'));
  expect(await remindersOf(schedule.scheduleId)).toEqual([
    expect.objectContaining({ reminderTime: nextMorning, status: 'PENDING' }),
  ]);
  expect(sendPush).not.toHaveBeenCalled();

  // 09:00 the next day
  await trigger(nextMorning);
  const [dose, ...rest] = await remindersOf(schedule.scheduleId);
  expect(rest).toEqual([]);
  expect(dose).toMatchObject({ reminderTime: nextMorning, status: 'SENT' });
  expect(pushesFor(dose.reminderId)).toHaveLength(1);
});

test('UC6 an open dose is missed once the changed time has passed that day, and the new time starts tomorrow', async () => {
  const { user, medicine } = await patientWithDevice();
  const schedule = await dailyAt(medicine.medicineId, '08:00', '2024-01-24', '2024-01-25');
  const morningTime = new Date('2024-01-24T06:00:00Z');
  const nextMorning = new Date('2024-01-25T07:00:00Z');

  // 08:00 in Cairo on 24 January, so that dose is sent and left unanswered
  await trigger(morningTime);
  const [morningDose] = await remindersOf(schedule.scheduleId);
  expect(morningDose).toMatchObject({ reminderTime: morningTime, status: 'SENT' });

  // At 14:00 in Cairo, 12:00 UTC, the patient changes 08:00 to 09:00
  await changeTime(user, schedule, '09:00', '2024-01-24T12:00:00Z');

  // The 14:01 tick makes no 09:00 dose for 24 January; 25 January's 09:00 is waiting
  await trigger(new Date('2024-01-24T12:01:00Z'));
  expect(timesOf(await remindersOf(schedule.scheduleId))).toEqual([
    morningTime.toISOString(),
    nextMorning.toISOString(),
  ]);

  // Yet 09:00 that day is the next dose after 08:00, so the open dose is missed
  expect(await logsOf(morningDose.reminderId)).toEqual([
    missedLog(schedule.scheduleId, '2024-01-24', '08:00'),
  ]);
  expect(await storedReminder(morningDose.reminderId)).toMatchObject({ status: 'RESOLVED' });

  // 09:00 the next day gets the first reminder at the new time; a second tick adds nothing
  await trigger(nextMorning);
  await trigger(nextMorning);
  const reminders = await remindersOf(schedule.scheduleId);
  expect(timesOf(reminders)).toEqual([morningTime.toISOString(), nextMorning.toISOString()]);
  const [, dose] = reminders;
  expect(dose).toMatchObject({ status: 'SENT' });
  expect(pushesFor(dose.reminderId)).toHaveLength(1);
  expect(await logsOf(dose.reminderId)).toEqual([]);
});

test('FR10 after skipped ticks the next tick creates every dose since the save, each once', async () => {
  const { medicine } = await patientWithDevice();
  // Both added at 14:00 in Cairo on 28 March, 12:00 UTC, for that day only
  const added = {
    startDate: new Date('2024-03-28'),
    endDate: new Date('2024-03-28'),
    updatedAt: new Date('2024-03-28T12:00:00Z'),
  };
  const first = await createSchedule(medicine.medicineId, { time: '14:05', ...added });
  const second = await createSchedule(medicine.medicineId, { time: '14:15', ...added });

  // No tick ran until 14:20, and one more a minute later adds nothing
  await trigger(new Date('2024-03-28T12:20:00Z'));
  await trigger(new Date('2024-03-28T12:21:00Z'));
  const doses = [
    [first, new Date('2024-03-28T12:05:00Z')],
    [second, new Date('2024-03-28T12:15:00Z')],
  ];
  for (const [schedule, doseTime] of doses) {
    const reminders = await remindersOf(schedule.scheduleId);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({ reminderTime: doseTime, status: 'SENT' });
    expect(pushesFor(reminders[0].reminderId)).toHaveLength(1);
  }
});

test('a snoozed reminder is not sent before the snooze ends and is sent after it', async () => {
  const { medicine } = await patientWithDevice();
  const schedule = await dailyAt(medicine.medicineId, '08:00', '2024-03-18');
  const doseTime = new Date('2024-03-18T06:00:00Z');
  const snoozeEnd = new Date('2024-03-18T06:12:00Z');
  // Sent at 08:00 in Cairo, then snoozed for 10 minutes at 08:02
  const reminder = await createReminder(schedule.scheduleId, {
    reminderTime: doseTime,
    status: 'PENDING',
    snoozedUntil: snoozeEnd,
  });

  await trigger(new Date('2024-03-18T06:05:00Z'));
  expect(pushesFor(reminder.reminderId)).toEqual([]);
  expect(await storedReminder(reminder.reminderId)).toMatchObject({ status: 'PENDING' });

  await trigger(snoozeEnd);
  expect(pushesFor(reminder.reminderId)).toHaveLength(1);
  expect(await storedReminder(reminder.reminderId)).toMatchObject({ status: 'SENT' });
  expect(await remindersOf(schedule.scheduleId)).toHaveLength(1);
});

test('a snoozed dose more than a day old is still sent once the snooze ends', async () => {
  const { medicine } = await patientWithDevice();
  // Mondays only, so a dose stays open for a week; 1 is Monday
  const schedule = await createSchedule(medicine.medicineId, {
    frequency: '1',
    startDate: new Date('2024-03-04'),
    endDate: new Date('2024-03-31'),
  });
  // The Monday dose, snoozed on Wednesday
  const reminder = await createReminder(schedule.scheduleId, {
    reminderTime: new Date('2024-03-04T06:00:00Z'),
    status: 'PENDING',
    snoozedUntil: new Date('2024-03-06T10:10:00Z'),
  });

  await trigger(new Date('2024-03-06T10:10:00Z'));
  expect(pushesFor(reminder.reminderId)).toHaveLength(1);
  expect(await storedReminder(reminder.reminderId)).toMatchObject({ status: 'SENT' });
});

test('a suspended patient gets no reminders', async () => {
  const active = await patientWithDevice();
  const suspended = await patientWithDevice();
  await prisma.user.update({
    where: { userId: suspended.user.userId },
    data: { status: 'SUSPENDED' },
  });
  const activeSchedule = await dailyAt(active.medicine.medicineId, '08:00', '2024-03-25');
  const suspendedSchedule = await dailyAt(suspended.medicine.medicineId, '08:00', '2024-03-25');

  await trigger(new Date('2024-03-25T06:30:00Z'));
  expect(await remindersOf(activeSchedule.scheduleId)).toHaveLength(1);
  expect(pushesTo(active.device)).toHaveLength(1);
  expect(await remindersOf(suspendedSchedule.scheduleId)).toEqual([]);
  expect(pushesTo(suspended.device)).toEqual([]);
});

test('a failed push is logged without patient data and the other reminders still go out', async () => {
  const failing = await patientWithDevice();
  const gone = await patientWithDevice();
  const working = await patientWithDevice();
  const patients = [failing, gone, working];
  const schedules = [];
  for (const patient of patients) {
    schedules.push(await dailyAt(patient.medicine.medicineId, '08:00', '2024-01-22'));
  }
  sendPush.mockImplementation(async (target) => {
    if (target.endpoint === failing.device.endpoint) return { ok: false };
    // sendPush has already removed a device that is gone, so it is not a failure to log
    if (target.endpoint === gone.device.endpoint) return { ok: false, gone: true };
    return { ok: true };
  });

  await trigger(new Date('2024-01-22T06:30:00Z'));
  for (const schedule of schedules) {
    const [reminder] = await remindersOf(schedule.scheduleId);
    expect(reminder).toMatchObject({ status: 'SENT' });
    expect(pushesFor(reminder.reminderId)).toHaveLength(1);
  }
  const events = await prisma.systemEvent.findMany({
    where: {
      type: 'PUSH_FAILED',
      userId: { in: patients.map((patient) => patient.user.userId) },
    },
    select: { userId: true, message: true },
  });
  expect(events).toEqual([{ userId: failing.user.userId, message: PUSH_FAILED_MESSAGE }]);
});

test('a step that fails is logged as TICK_FAILED and the tick still finishes', async () => {
  const { medicine } = await patientWithDevice();
  const good = await dailyAt(medicine.medicineId, '08:00', '2024-01-29');
  const waiting = await createReminder(good.scheduleId, {
    reminderTime: new Date('2024-01-29T06:00:00Z'),
    status: 'PENDING',
  });
  const lastEvent = await prisma.systemEvent.findFirst({ orderBy: { eventId: 'desc' } });

  brokenTime.on = true;
  await trigger(new Date('2024-01-29T06:30:00Z'));
  brokenTime.on = false;

  const events = await prisma.systemEvent.findMany({
    where: { type: 'TICK_FAILED', eventId: { gt: lastEvent?.eventId ?? 0 } },
    select: { userId: true, message: true },
  });
  expect(events).toEqual([
    { userId: null, message: 'The tick stopped while creating reminders (RangeError).' },
  ]);
  // The send step still ran after the failed step
  expect(await storedReminder(waiting.reminderId)).toMatchObject({ status: 'SENT' });
  expect(pushesFor(waiting.reminderId)).toHaveLength(1);
});

test('a waiting reminder made from a dose time read just before a change is dropped, not sent', async () => {
  const { user, medicine } = await patientWithDevice();
  const schedule = await dailyAt(medicine.medicineId, '08:00', '2024-04-01', '2024-04-10');
  await trigger(new Date('2024-04-02T06:00:00Z'));

  // At 10:00 the patient moves the time to 21:30, then a tick that read the old time adds 08:00
  await changeTime(user, schedule, '21:30', '2024-04-02T08:00:00Z');
  const outdated = await createReminder(schedule.scheduleId, {
    reminderTime: new Date('2024-04-03T06:00:00Z'),
    status: 'PENDING',
  });

  // 08:00 on 3 April: the old time is dropped without a push, and the new time still comes
  await trigger(new Date('2024-04-03T06:00:00Z'));
  expect(await storedReminder(outdated.reminderId)).toBeNull();
  expect(pushesFor(outdated.reminderId)).toEqual([]);
  expect(timesOf(await remindersOf(schedule.scheduleId))).toEqual([
    '2024-04-02T06:00:00.000Z',
    '2024-04-02T19:30:00.000Z',
    '2024-04-03T19:30:00.000Z',
  ]);
});

test('a schedule deleted while the tick runs does not stop the reminders of the others', async () => {
  const { medicine } = await patientWithDevice();
  const kept = await dailyAt(medicine.medicineId, '08:00', '2024-02-01');
  const deleted = await dailyAt(medicine.medicineId, '20:00', '2024-02-01');
  await prisma.schedule.delete({ where: { scheduleId: deleted.scheduleId } });

  // The rows the tick worked out before the delete, one of them for the deleted schedule
  await addReminders([
    { scheduleId: deleted.scheduleId, reminderTime: new Date('2024-02-01T18:00:00Z') },
    { scheduleId: kept.scheduleId, reminderTime: new Date('2024-02-01T06:00:00Z') },
  ]);
  expect(timesOf(await remindersOf(kept.scheduleId))).toEqual(['2024-02-01T06:00:00.000Z']);
  expect(await remindersOf(deleted.scheduleId)).toEqual([]);
});
