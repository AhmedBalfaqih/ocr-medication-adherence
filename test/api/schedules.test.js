import { afterAll, expect, test } from 'vitest';
import { GET as listRoute, POST as createRoute } from '@/app/api/schedules/route';
import {
  DELETE as deleteRoute,
  GET as readRoute,
  PATCH as updateRoute,
} from '@/app/api/schedules/[id]/route';
import { prisma } from '@/lib/prisma';
import { localDateTime, nextOccurrenceAfter, timeText, timeValue } from '@/lib/time';
import {
  createDoseLog,
  createMedicine,
  createPatient,
  createReminder,
  createSchedule,
  loginAs,
  makeRequest,
  withParams,
} from '../helpers';

// Every account is in Cairo
const CAIRO = 'Africa/Cairo';
const OTHER_ORIGIN = 'https://other-site.example';
const SCHEDULE_NOT_FOUND = { error: { code: 'NOT_FOUND', message: 'Schedule not found.' } };
const MEDICINE_NOT_FOUND = { error: { code: 'NOT_FOUND', message: 'Medicine not found.' } };
const BAD_ID = { error: { code: 'NOT_FOUND', message: 'Not found.' } };
const UNAUTHORIZED = { error: { code: 'UNAUTHORIZED', message: 'Please log in.' } };
const FORBIDDEN = { error: { code: 'FORBIDDEN', message: 'You cannot do that.' } };
const BAD_ORIGIN = { error: { code: 'BAD_ORIGIN', message: 'Request origin not allowed.' } };

// 10 March 2030 is a Sunday, so the next dose is easy to work out by hand
const FUTURE_START = '2030-03-10';
// Friday is 5
const EDITED = {
  time: '21:30',
  frequency: '5',
  startDate: FUTURE_START,
  endDate: '2030-03-31',
};

afterAll(async () => {
  await prisma.$disconnect();
});

function listSchedules(medicineId, cookie) {
  return listRoute(makeRequest(`/api/schedules?medicineId=${medicineId}`, { cookie }));
}

function addSchedules(body, cookie, origin) {
  return createRoute(makeRequest('/api/schedules', { method: 'POST', body, cookie, origin }));
}

function readSchedule(id, cookie) {
  return readRoute(makeRequest(`/api/schedules/${id}`, { cookie }), withParams({ id: String(id) }));
}

function updateSchedule(id, body, cookie, origin) {
  return updateRoute(
    makeRequest(`/api/schedules/${id}`, { method: 'PATCH', body, cookie, origin }),
    withParams({ id: String(id) }),
  );
}

function deleteSchedule(id, cookie, origin) {
  return deleteRoute(
    makeRequest(`/api/schedules/${id}`, { method: 'DELETE', cookie, origin }),
    withParams({ id: String(id) }),
  );
}

async function loggedInPatient() {
  const patient = await createPatient();
  const cookie = await loginAs(patient.email, patient.password);
  return { ...patient, cookie };
}

function storedSchedule(scheduleId) {
  return prisma.schedule.findUnique({ where: { scheduleId } });
}

function storedSchedules(medicineId) {
  return prisma.schedule.findMany({ where: { medicineId }, orderBy: { scheduleId: 'asc' } });
}

function remindersOf(scheduleId) {
  return prisma.reminder.findMany({ where: { scheduleId }, orderBy: { reminderTime: 'asc' } });
}

// The rule time.js reads, from a stored row
function ruleOf(schedule) {
  return { ...schedule, time: timeText(schedule.time) };
}

// The next dose as time.js works it out, the way the handler should
function nextAt(schedule, now) {
  const next = nextOccurrenceAfter(ruleOf(schedule), CAIRO, now);
  return next ? localDateTime(next, CAIRO) : null;
}

function dateText(date) {
  return date.toISOString().slice(0, 10);
}

test('a patient adds a schedule with two times and gets two rows with 201', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);

  const response = await addSchedules(
    {
      medicineId: medicine.medicineId,
      times: ['20:00', '08:00'],
      frequency: 'DAILY',
      startDate: FUTURE_START,
      endDate: '',
    },
    cookie,
  );
  expect(response.status).toBe(201);
  expect(await response.text()).toBe('');

  // Earliest time first, so the keys follow the order of the list
  const stored = await storedSchedules(medicine.medicineId);
  expect(stored.map((schedule) => timeText(schedule.time))).toEqual(['08:00', '20:00']);
  for (const schedule of stored) {
    expect(schedule).toMatchObject({
      frequency: 'DAILY',
      startDate: new Date(FUTURE_START),
      endDate: null,
    });
  }

  const list = await listSchedules(medicine.medicineId, cookie);
  expect(await list.json()).toEqual([
    {
      scheduleId: stored[0].scheduleId,
      medicineId: medicine.medicineId,
      time: '08:00',
      frequency: 'DAILY',
      startDate: FUTURE_START,
      endDate: null,
      next: { date: FUTURE_START, time: '08:00' },
    },
    {
      scheduleId: stored[1].scheduleId,
      medicineId: medicine.medicineId,
      time: '20:00',
      frequency: 'DAILY',
      startDate: FUTURE_START,
      endDate: null,
      next: { date: FUTURE_START, time: '20:00' },
    },
  ]);
});

test('Figure 5 each saved dose time gets its next reminder at once', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);

  const response = await addSchedules(
    {
      medicineId: medicine.medicineId,
      times: ['08:00', '20:00'],
      frequency: 'DAILY',
      startDate: FUTURE_START,
    },
    cookie,
  );
  expect(response.status).toBe(201);

  for (const schedule of await storedSchedules(medicine.medicineId)) {
    const reminders = await remindersOf(schedule.scheduleId);
    expect(reminders).toEqual([
      expect.objectContaining({
        reminderTime: nextOccurrenceAfter(ruleOf(schedule), CAIRO, schedule.updatedAt),
        status: 'PENDING',
        snoozedUntil: null,
      }),
    ]);
    // A waiting reminder is the dose on the start date, at its own time
    expect(localDateTime(reminders[0].reminderTime, CAIRO)).toEqual({
      date: FUTURE_START,
      time: timeText(schedule.time),
    });
  }
});

test('a schedule on chosen days keeps its days in order and its next dose falls on one', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);

  const response = await addSchedules(
    {
      medicineId: medicine.medicineId,
      times: ['09:15'],
      frequency: '3,1',
      startDate: FUTURE_START,
      endDate: '2030-04-30',
    },
    cookie,
  );
  expect(response.status).toBe(201);
  const [stored] = await storedSchedules(medicine.medicineId);
  expect(stored).toMatchObject({ frequency: '1,3', endDate: new Date('2030-04-30') });

  // Monday 11 March is the first chosen day after the Sunday start
  const read = await readSchedule(stored.scheduleId, cookie);
  expect(await read.json()).toMatchObject({
    frequency: '1,3',
    startDate: FUTURE_START,
    endDate: '2030-04-30',
    next: { date: '2030-03-11', time: '09:15' },
  });
  const [reminder] = await remindersOf(stored.scheduleId);
  expect(localDateTime(reminder.reminderTime, CAIRO)).toEqual({
    date: '2030-03-11',
    time: '09:15',
  });
});

test('the list holds only the chosen medicine of mine, earliest time first', async () => {
  const patientA = await loggedInPatient();
  const patientB = await createPatient();
  const medicine = await createMedicine(patientA.user.userId);
  const otherMedicine = await createMedicine(patientA.user.userId, { name: 'Other Tablet' });
  const medicineB = await createMedicine(patientB.user.userId);
  // Saved first but later in the day, so the order must come from the time
  const evening = await createSchedule(medicine.medicineId, { time: '20:00' });
  const morning = await createSchedule(medicine.medicineId, { time: '07:30' });
  await createSchedule(otherMedicine.medicineId, { time: '12:00' });
  await createSchedule(medicineB.medicineId, { time: '06:00' });

  const before = new Date();
  const response = await listSchedules(medicine.medicineId, patientA.cookie);
  const after = new Date();
  expect(response.status).toBe(200);
  const schedules = await response.json();
  expect(schedules.map((schedule) => schedule.scheduleId)).toEqual([
    morning.scheduleId,
    evening.scheduleId,
  ]);

  const { next, ...rest } = schedules[0];
  expect(rest).toEqual({
    scheduleId: morning.scheduleId,
    medicineId: medicine.medicineId,
    time: '07:30',
    frequency: 'DAILY',
    startDate: dateText(morning.startDate),
    endDate: null,
  });
  // The handler ran between the two moments
  expect([nextAt(morning, before), nextAt(morning, after)]).toContainEqual(next);
});

test('a medicine with no schedules gets an empty list', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);

  const response = await listSchedules(medicine.medicineId, cookie);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([]);
});

test('the next dose of a daily schedule matches time.js in Cairo', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);
  const schedule = await createSchedule(medicine.medicineId, { time: '08:00' });

  const before = new Date();
  const response = await readSchedule(schedule.scheduleId, cookie);
  const after = new Date();
  expect(response.status).toBe(200);
  const { next } = await response.json();
  expect(next).not.toBeNull();
  expect(next.time).toBe('08:00');
  // The handler ran between the two moments
  expect([nextAt(schedule, before), nextAt(schedule, after)]).toContainEqual(next);
});

test('a schedule that has ended has no next dose and no waiting reminder', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);

  const response = await addSchedules(
    {
      medicineId: medicine.medicineId,
      times: ['08:00'],
      frequency: 'DAILY',
      startDate: '2026-01-01',
      endDate: '2026-01-31',
    },
    cookie,
  );
  expect(response.status).toBe(201);
  const [stored] = await storedSchedules(medicine.medicineId);
  expect(await remindersOf(stored.scheduleId)).toEqual([]);

  const read = await readSchedule(stored.scheduleId, cookie);
  expect(await read.json()).toMatchObject({
    startDate: '2026-01-01',
    endDate: '2026-01-31',
    next: null,
  });
});

test('a patient reads, edits and deletes their own schedule', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);
  const schedule = await createSchedule(medicine.medicineId, {
    startDate: new Date(FUTURE_START),
  });

  const read = await readSchedule(schedule.scheduleId, cookie);
  expect(read.status).toBe(200);
  expect(await read.json()).toEqual({
    scheduleId: schedule.scheduleId,
    medicineId: medicine.medicineId,
    time: '08:00',
    frequency: 'DAILY',
    startDate: FUTURE_START,
    endDate: null,
    next: { date: FUTURE_START, time: '08:00' },
  });

  const beforeEdit = new Date();
  const edited = await updateSchedule(schedule.scheduleId, EDITED, cookie);
  const afterEdit = new Date();
  expect(edited.status).toBe(204);
  expect(await edited.text()).toBe('');
  // The tick counts the changed time only from the moment of this save
  const { updatedAt } = await storedSchedule(schedule.scheduleId);
  expect(updatedAt.getTime()).toBeGreaterThanOrEqual(beforeEdit.getTime());
  expect(updatedAt.getTime()).toBeLessThanOrEqual(afterEdit.getTime());
  // Friday 15 March is the first chosen day after the Sunday start
  expect(await (await readSchedule(schedule.scheduleId, cookie)).json()).toEqual({
    scheduleId: schedule.scheduleId,
    medicineId: medicine.medicineId,
    ...EDITED,
    next: { date: '2030-03-15', time: '21:30' },
  });
  expect(await storedSchedule(schedule.scheduleId)).toMatchObject({
    medicineId: medicine.medicineId,
    time: timeValue('21:30'),
    frequency: '5',
    startDate: new Date(FUTURE_START),
    endDate: new Date('2030-03-31'),
  });

  const daily = await updateSchedule(
    schedule.scheduleId,
    { ...EDITED, frequency: 'DAILY', endDate: '' },
    cookie,
  );
  expect(daily.status).toBe(204);
  expect(await storedSchedule(schedule.scheduleId)).toMatchObject({
    frequency: 'DAILY',
    endDate: null,
  });

  const deleted = await deleteSchedule(schedule.scheduleId, cookie);
  expect(deleted.status).toBe(204);
  expect(await deleted.text()).toBe('');
  expect(await storedSchedule(schedule.scheduleId)).toBeNull();
  expect(await prisma.medicine.count({ where: { medicineId: medicine.medicineId } })).toBe(1);

  const readAgain = await readSchedule(schedule.scheduleId, cookie);
  expect(readAgain.status).toBe(404);
  expect(await readAgain.json()).toEqual(SCHEDULE_NOT_FOUND);

  const deleteAgain = await deleteSchedule(schedule.scheduleId, cookie);
  expect(deleteAgain.status).toBe(404);
  expect(await deleteAgain.json()).toEqual(SCHEDULE_NOT_FOUND);
});

test('changing a dose time replaces its waiting reminder and keeps the doses already due', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);
  const added = await addSchedules(
    {
      medicineId: medicine.medicineId,
      times: ['08:00'],
      frequency: 'DAILY',
      startDate: FUTURE_START,
    },
    cookie,
  );
  expect(added.status).toBe(201);
  const [schedule] = await storedSchedules(medicine.medicineId);
  const [waiting] = await remindersOf(schedule.scheduleId);
  // Doses already due stay as they are: one sent and one answered
  const sent = await createReminder(schedule.scheduleId, {
    reminderTime: new Date('2026-03-10T06:00:00Z'),
  });
  const answered = await createReminder(schedule.scheduleId, {
    reminderTime: new Date('2026-03-09T06:00:00Z'),
    status: 'RESOLVED',
  });
  await createDoseLog(answered, 'TAKEN', '2026-03-09');

  const response = await updateSchedule(
    schedule.scheduleId,
    { time: '21:30', frequency: 'DAILY', startDate: FUTURE_START, endDate: '' },
    cookie,
  );
  expect(response.status).toBe(204);

  const changed = await storedSchedule(schedule.scheduleId);
  const reminders = await remindersOf(schedule.scheduleId);
  expect(reminders.map((reminder) => reminder.reminderId)).not.toContain(waiting.reminderId);
  expect(reminders).toEqual([
    answered,
    sent,
    expect.objectContaining({
      reminderTime: nextOccurrenceAfter(ruleOf(changed), CAIRO, changed.updatedAt),
      status: 'PENDING',
    }),
  ]);
  expect(localDateTime(reminders[2].reminderTime, CAIRO)).toEqual({
    date: FUTURE_START,
    time: '21:30',
  });
});

test('deleting a schedule also removes its reminders and dose logs', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);
  const schedule = await createSchedule(medicine.medicineId, {
    startDate: new Date('2026-11-01'),
  });
  const reminder = await createReminder(schedule.scheduleId, {
    reminderTime: new Date('2026-11-01T06:00:00Z'),
    status: 'RESOLVED',
  });
  await createDoseLog(reminder, 'TAKEN', '2026-11-01');

  const response = await deleteSchedule(schedule.scheduleId, cookie);
  expect(response.status).toBe(204);
  expect(await prisma.reminder.count({ where: { reminderId: reminder.reminderId } })).toBe(0);
  expect(await prisma.doseLog.count({ where: { reminderId: reminder.reminderId } })).toBe(0);
});

test('another patient gets 404 on my schedules and they stay the same', async () => {
  const patientA = await createPatient();
  const patientB = await loggedInPatient();
  const medicine = await createMedicine(patientA.user.userId);
  const schedule = await createSchedule(medicine.medicineId);

  const responses = [
    await listSchedules(medicine.medicineId, patientB.cookie),
    await addSchedules(
      {
        medicineId: medicine.medicineId,
        times: ['09:00'],
        frequency: 'DAILY',
        startDate: FUTURE_START,
      },
      patientB.cookie,
    ),
  ];
  for (const response of responses) {
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual(MEDICINE_NOT_FOUND);
  }

  const scheduleResponses = [
    await readSchedule(schedule.scheduleId, patientB.cookie),
    await updateSchedule(schedule.scheduleId, EDITED, patientB.cookie),
    await deleteSchedule(schedule.scheduleId, patientB.cookie),
  ];
  for (const response of scheduleResponses) {
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual(SCHEDULE_NOT_FOUND);
  }
  expect(await storedSchedules(medicine.medicineId)).toEqual([schedule]);
  expect(await remindersOf(schedule.scheduleId)).toEqual([]);
});

test('an edit cannot move a schedule to another medicine', async () => {
  const patientA = await loggedInPatient();
  const patientB = await createPatient();
  const medicine = await createMedicine(patientA.user.userId);
  const medicineB = await createMedicine(patientB.user.userId);
  const schedule = await createSchedule(medicine.medicineId);

  const response = await updateSchedule(
    schedule.scheduleId,
    { ...EDITED, medicineId: medicineB.medicineId, scheduleId: 999999 },
    patientA.cookie,
  );
  expect(response.status).toBe(204);
  expect(await storedSchedule(schedule.scheduleId)).toMatchObject({
    medicineId: medicine.medicineId,
  });
  expect(await storedSchedules(medicineB.medicineId)).toEqual([]);
});

test('an id that is not a number, is too large or does not exist gets 404', async () => {
  const { cookie } = await loggedInPatient();

  for (const medicineId of ['', 'abc', '1.5', '2147483648']) {
    const response = await listSchedules(medicineId, cookie);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual(BAD_ID);
  }
  const noQuery = await listRoute(makeRequest('/api/schedules', { cookie }));
  expect(noQuery.status).toBe(404);
  expect(await noQuery.json()).toEqual(BAD_ID);

  for (const id of ['abc', '1.5', '2147483648']) {
    const responses = [
      await readSchedule(id, cookie),
      await updateSchedule(id, EDITED, cookie),
      await deleteSchedule(id, cookie),
    ];
    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual(BAD_ID);
    }
  }

  const missingMedicine = await addSchedules(
    { medicineId: 2147483647, times: ['09:00'], frequency: 'DAILY', startDate: FUTURE_START },
    cookie,
  );
  expect(missingMedicine.status).toBe(404);
  expect(await missingMedicine.json()).toEqual(MEDICINE_NOT_FOUND);
  const missingSchedule = await readSchedule(2147483647, cookie);
  expect(missingSchedule.status).toBe(404);
  expect(await missingSchedule.json()).toEqual(SCHEDULE_NOT_FOUND);
});

test('UC5 a missing time or frequency gets 400 with the plain message', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);
  const schedule = await createSchedule(medicine.medicineId);
  const base = { medicineId: medicine.medicineId, startDate: FUTURE_START };

  const noTime = await addSchedules({ ...base, frequency: 'DAILY' }, cookie);
  expect(noTime.status).toBe(400);
  expect(await noTime.json()).toEqual({
    error: { code: 'VALIDATION', message: 'Please choose a time.' },
  });

  const noFrequency = await addSchedules({ ...base, times: ['08:00'] }, cookie);
  expect(noFrequency.status).toBe(400);
  expect(await noFrequency.json()).toEqual({
    error: { code: 'VALIDATION', message: 'Please choose how often.' },
  });

  const editNoTime = await updateSchedule(schedule.scheduleId, { ...EDITED, time: '' }, cookie);
  expect(editNoTime.status).toBe(400);
  expect(await editNoTime.json()).toEqual({
    error: { code: 'VALIDATION', message: 'Please choose a time.' },
  });

  const editNoFrequency = await updateSchedule(
    schedule.scheduleId,
    { ...EDITED, frequency: undefined },
    cookie,
  );
  expect(editNoFrequency.status).toBe(400);
  expect(await editNoFrequency.json()).toEqual({
    error: { code: 'VALIDATION', message: 'Please choose how often.' },
  });

  expect(await storedSchedules(medicine.medicineId)).toEqual([schedule]);
});

test('UC5 a schedule on chosen days with no day gets 400', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);
  const schedule = await createSchedule(medicine.medicineId);
  const noDay = { error: { code: 'VALIDATION', message: 'Please choose at least one day.' } };

  const added = await addSchedules(
    {
      medicineId: medicine.medicineId,
      times: ['08:00'],
      frequency: '',
      startDate: FUTURE_START,
    },
    cookie,
  );
  expect(added.status).toBe(400);
  expect(await added.json()).toEqual(noDay);

  const edited = await updateSchedule(schedule.scheduleId, { ...EDITED, frequency: '' }, cookie);
  expect(edited.status).toBe(400);
  expect(await edited.json()).toEqual(noDay);

  expect(await storedSchedules(medicine.medicineId)).toEqual([schedule]);
});

test('UC5 days outside Sunday to Saturday get 400', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);
  const notValid = {
    error: {
      code: 'VALIDATION',
      message: 'Please choose every day, or days from Sunday to Saturday.',
    },
  };

  for (const frequency of ['7', '1,1', 'WEEKLY', 'SPECIFIC_DAYS']) {
    const response = await addSchedules(
      { medicineId: medicine.medicineId, times: ['08:00'], frequency, startDate: FUTURE_START },
      cookie,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(notValid);
  }
  expect(await storedSchedules(medicine.medicineId)).toEqual([]);
});

test('UC5 an end date before the start date gets 400', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);
  const schedule = await createSchedule(medicine.medicineId);
  const endBeforeStart = {
    error: { code: 'VALIDATION', message: 'The end date cannot be before the start date.' },
  };

  const added = await addSchedules(
    {
      medicineId: medicine.medicineId,
      times: ['08:00'],
      frequency: 'DAILY',
      startDate: FUTURE_START,
      endDate: '2030-03-09',
    },
    cookie,
  );
  expect(added.status).toBe(400);
  expect(await added.json()).toEqual(endBeforeStart);

  const edited = await updateSchedule(
    schedule.scheduleId,
    { ...EDITED, endDate: '2030-03-09' },
    cookie,
  );
  expect(edited.status).toBe(400);
  expect(await edited.json()).toEqual(endBeforeStart);

  expect(await storedSchedules(medicine.medicineId)).toEqual([schedule]);
});

test('every schedule route needs a session', async () => {
  const { user } = await createPatient();
  const medicine = await createMedicine(user.userId);
  const schedule = await createSchedule(medicine.medicineId);

  const responses = [
    await listSchedules(medicine.medicineId),
    await addSchedules({
      medicineId: medicine.medicineId,
      times: ['09:00'],
      frequency: 'DAILY',
      startDate: FUTURE_START,
    }),
    await readSchedule(schedule.scheduleId),
    await updateSchedule(schedule.scheduleId, EDITED),
    await deleteSchedule(schedule.scheduleId),
  ];
  for (const response of responses) {
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual(UNAUTHORIZED);
  }
  expect(await storedSchedules(medicine.medicineId)).toEqual([schedule]);
});

test('the admin gets 403 on every schedule route', async () => {
  const adminCookie = await loginAs(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);
  const { user } = await createPatient();
  const medicine = await createMedicine(user.userId);
  const schedule = await createSchedule(medicine.medicineId);

  const responses = [
    await listSchedules(medicine.medicineId, adminCookie),
    await addSchedules(
      {
        medicineId: medicine.medicineId,
        times: ['09:00'],
        frequency: 'DAILY',
        startDate: FUTURE_START,
      },
      adminCookie,
    ),
    await readSchedule(schedule.scheduleId, adminCookie),
    await updateSchedule(schedule.scheduleId, EDITED, adminCookie),
    await deleteSchedule(schedule.scheduleId, adminCookie),
  ];
  for (const response of responses) {
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(FORBIDDEN);
  }
  expect(await storedSchedules(medicine.medicineId)).toEqual([schedule]);
});

test('a schedule change from another origin gets 403 and changes nothing', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);
  const schedule = await createSchedule(medicine.medicineId);

  const responses = [
    await addSchedules(
      {
        medicineId: medicine.medicineId,
        times: ['09:00'],
        frequency: 'DAILY',
        startDate: FUTURE_START,
      },
      cookie,
      OTHER_ORIGIN,
    ),
    await updateSchedule(schedule.scheduleId, EDITED, cookie, OTHER_ORIGIN),
    await deleteSchedule(schedule.scheduleId, cookie, OTHER_ORIGIN),
  ];
  for (const response of responses) {
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(BAD_ORIGIN);
  }
  expect(await storedSchedules(medicine.medicineId)).toEqual([schedule]);
});
