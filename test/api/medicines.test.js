import { NextRequest } from 'next/server';
import { afterAll, expect, test } from 'vitest';
import { GET as listRoute, POST as createRoute } from '@/app/api/medicines/route';
import {
  DELETE as deleteRoute,
  GET as readRoute,
  PATCH as updateRoute,
} from '@/app/api/medicines/[id]/route';
import { prisma } from '@/lib/prisma';
import { nextOccurrenceAfter, timeText, timeValue, todayIn } from '@/lib/time';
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

const CAIRO = 'Africa/Cairo';
const OTHER_ORIGIN = 'https://other-site.example';
const MEDICINE_NOT_FOUND = { error: { code: 'NOT_FOUND', message: 'Medicine not found.' } };
const BAD_ID = { error: { code: 'NOT_FOUND', message: 'Not found.' } };
const UNAUTHORIZED = { error: { code: 'UNAUTHORIZED', message: 'Please log in.' } };
const FORBIDDEN = { error: { code: 'FORBIDDEN', message: 'You cannot do that.' } };
const BAD_ORIGIN = { error: { code: 'BAD_ORIGIN', message: 'Request origin not allowed.' } };

// UIR2 the add form asks for How often and Time with the details
const FIRST_DOSE = { frequency: 'DAILY', time: '08:00' };

afterAll(async () => {
  await prisma.$disconnect();
});

function listMedicines(cookie) {
  return listRoute(makeRequest('/api/medicines', { cookie }));
}

function addMedicine(body, cookie, origin) {
  return createRoute(makeRequest('/api/medicines', { method: 'POST', body, cookie, origin }));
}

function readMedicine(id, cookie) {
  return readRoute(makeRequest(`/api/medicines/${id}`, { cookie }), withParams({ id: String(id) }));
}

function updateMedicine(id, body, cookie, origin) {
  return updateRoute(
    makeRequest(`/api/medicines/${id}`, { method: 'PATCH', body, cookie, origin }),
    withParams({ id: String(id) }),
  );
}

function deleteMedicine(id, cookie, origin) {
  return deleteRoute(
    makeRequest(`/api/medicines/${id}`, { method: 'DELETE', cookie, origin }),
    withParams({ id: String(id) }),
  );
}

function textRequest(path, method) {
  return new NextRequest(new URL(path, process.env.APP_ORIGIN), {
    method,
    headers: { origin: process.env.APP_ORIGIN, 'content-type': 'text/plain' },
    body: 'name=Paracetamol',
  });
}

async function loggedInPatient() {
  const patient = await createPatient();
  const cookie = await loginAs(patient.email, patient.password);
  return { ...patient, cookie };
}

function storedMedicine(medicineId) {
  return prisma.medicine.findUnique({ where: { medicineId } });
}

// The patient's medicines with their dose times and reminders, oldest first
function savedMedicines(userId) {
  return prisma.medicine.findMany({
    where: { userId },
    orderBy: { medicineId: 'asc' },
    include: { schedules: { include: { reminders: true } } },
  });
}

function dateText(date) {
  return date.toISOString().slice(0, 10);
}

test('UC3 adding a medicine saves it, then its first dose time and its next reminder', async () => {
  const { user, cookie } = await loggedInPatient();

  const before = new Date();
  const response = await addMedicine(
    { name: '  Paracetamol  ', dosage: ' 500 mg ', notes: '  After food  ', ...FIRST_DOSE },
    cookie,
  );
  const after = new Date();
  expect(response.status).toBe(201);
  expect(await response.text()).toBe('');

  const [medicine, ...others] = await savedMedicines(user.userId);
  expect(others).toEqual([]);
  expect(medicine).toMatchObject({ name: 'Paracetamol', dosage: '500 mg', notes: 'After food' });

  // Figure 5 "Medicine 1 has 1..* Schedule": one dose time from today in Cairo, with no end
  const [schedule, ...otherSchedules] = medicine.schedules;
  expect(otherSchedules).toEqual([]);
  expect(schedule).toMatchObject({
    medicineId: medicine.medicineId,
    time: timeValue('08:00'),
    frequency: 'DAILY',
    endDate: null,
  });
  expect([todayIn(CAIRO, before), todayIn(CAIRO, after)]).toContain(dateText(schedule.startDate));
  expect(schedule.updatedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
  expect(schedule.updatedAt.getTime()).toBeLessThanOrEqual(after.getTime());

  // Figure 5 "Schedule 1 generates 1..* Reminder": the next dose after the save is waiting
  const rule = { ...schedule, time: timeText(schedule.time) };
  expect(schedule.reminders).toEqual([
    expect.objectContaining({
      reminderTime: nextOccurrenceAfter(rule, CAIRO, schedule.updatedAt),
      status: 'PENDING',
      snoozedUntil: null,
    }),
  ]);
});

test('a medicine on chosen days keeps the days in order and waits for a chosen day', async () => {
  const { user, cookie } = await loggedInPatient();

  const response = await addMedicine(
    { name: 'Ibuprofen', dosage: '200 mg', frequency: '3,1', time: '21:30' },
    cookie,
  );
  expect(response.status).toBe(201);

  const [medicine] = await savedMedicines(user.userId);
  const [schedule] = medicine.schedules;
  expect(schedule).toMatchObject({ frequency: '1,3', time: timeValue('21:30') });
  const [reminder] = schedule.reminders;
  // Monday is 1 and Wednesday is 3; 21:30 in Cairo is the same date in UTC
  expect([1, 3]).toContain(reminder.reminderTime.getUTCDay());
  expect(reminder.reminderTime.getTime()).toBeGreaterThan(schedule.updatedAt.getTime());
});

test('blank or missing notes are saved as null', async () => {
  const { user, cookie } = await loggedInPatient();

  const blank = await addMedicine(
    { name: 'Paracetamol', dosage: '500 mg', notes: '   ', ...FIRST_DOSE },
    cookie,
  );
  expect(blank.status).toBe(201);
  const missing = await addMedicine({ name: 'Ibuprofen', dosage: '200 mg', ...FIRST_DOSE }, cookie);
  expect(missing.status).toBe(201);

  const medicines = await savedMedicines(user.userId);
  expect(medicines.map((medicine) => medicine.notes)).toEqual([null, null]);
});

test('UIR2 a medicine without How often or Time gets 400 and nothing is saved', async () => {
  const { user, cookie } = await loggedInPatient();
  const details = { name: 'Paracetamol', dosage: '500 mg' };

  const noFrequency = await addMedicine({ ...details, time: '08:00' }, cookie);
  expect(noFrequency.status).toBe(400);
  expect(await noFrequency.json()).toEqual({
    error: { code: 'VALIDATION', message: 'Please choose how often.' },
  });

  const noDays = await addMedicine({ ...details, frequency: '', time: '08:00' }, cookie);
  expect(noDays.status).toBe(400);
  expect(await noDays.json()).toEqual({
    error: { code: 'VALIDATION', message: 'Please choose at least one day.' },
  });

  const noTime = await addMedicine({ ...details, frequency: 'DAILY' }, cookie);
  expect(noTime.status).toBe(400);
  expect(await noTime.json()).toEqual({
    error: { code: 'VALIDATION', message: 'Please choose a time.' },
  });

  expect(await prisma.medicine.count({ where: { userId: user.userId } })).toBe(0);
});

test('the list holds only my medicines, the newest first', async () => {
  const patientA = await loggedInPatient();
  const patientB = await createPatient();
  const older = await createMedicine(patientA.user.userId, { name: 'Morning Tablet' });
  const newer = await createMedicine(patientA.user.userId, {
    name: 'Evening Tablet',
    notes: 'With water',
  });
  await createMedicine(patientB.user.userId, { name: 'Other Tablet' });

  const response = await listMedicines(patientA.cookie);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([
    { medicineId: newer.medicineId, name: 'Evening Tablet', dosage: '500 mg', notes: 'With water' },
    { medicineId: older.medicineId, name: 'Morning Tablet', dosage: '500 mg', notes: null },
  ]);
});

test('a patient with no medicines gets an empty list', async () => {
  const { cookie } = await loggedInPatient();

  const response = await listMedicines(cookie);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([]);
});

test('a patient reads, edits and deletes their own medicine', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId, { notes: 'With water' });

  const read = await readMedicine(medicine.medicineId, cookie);
  expect(read.status).toBe(200);
  expect(await read.json()).toEqual({
    medicineId: medicine.medicineId,
    name: 'Test Medicine',
    dosage: '500 mg',
    notes: 'With water',
    hasPhoto: false,
  });

  const updated = await updateMedicine(
    medicine.medicineId,
    { name: ' Amoxicillin ', dosage: '250 mg', notes: 'After breakfast' },
    cookie,
  );
  expect(updated.status).toBe(204);
  expect(await updated.text()).toBe('');
  expect(await storedMedicine(medicine.medicineId)).toEqual({
    medicineId: medicine.medicineId,
    userId: user.userId,
    name: 'Amoxicillin',
    dosage: '250 mg',
    notes: 'After breakfast',
  });

  const deleted = await deleteMedicine(medicine.medicineId, cookie);
  expect(deleted.status).toBe(204);
  expect(await deleted.text()).toBe('');
  expect(await storedMedicine(medicine.medicineId)).toBeNull();

  const readAgain = await readMedicine(medicine.medicineId, cookie);
  expect(readAgain.status).toBe(404);
  expect(await readAgain.json()).toEqual(MEDICINE_NOT_FOUND);

  const deleteAgain = await deleteMedicine(medicine.medicineId, cookie);
  expect(deleteAgain.status).toBe(404);
  expect(await deleteAgain.json()).toEqual(MEDICINE_NOT_FOUND);
});

test('an edit without notes keeps them and blank notes clear them', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId, { notes: 'With water' });

  const kept = await updateMedicine(
    medicine.medicineId,
    { name: 'Test Medicine', dosage: '1 g' },
    cookie,
  );
  expect(kept.status).toBe(204);
  expect(await storedMedicine(medicine.medicineId)).toMatchObject({
    dosage: '1 g',
    notes: 'With water',
  });

  const cleared = await updateMedicine(
    medicine.medicineId,
    { name: 'Test Medicine', dosage: '1 g', notes: '' },
    cookie,
  );
  expect(cleared.status).toBe(204);
  expect((await storedMedicine(medicine.medicineId)).notes).toBeNull();
});

test('an edit changes only the name, dose and notes, never the dose times', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);
  const schedule = await createSchedule(medicine.medicineId);

  const response = await updateMedicine(
    medicine.medicineId,
    { name: 'Changed', dosage: '1 g', frequency: '1', time: '21:00' },
    cookie,
  );
  expect(response.status).toBe(204);
  expect(await prisma.schedule.findMany({ where: { medicineId: medicine.medicineId } })).toEqual([
    schedule,
  ]);
});

test('deleting a medicine also removes its schedules, reminders and dose logs', async () => {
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

  const response = await deleteMedicine(medicine.medicineId, cookie);
  expect(response.status).toBe(204);
  expect(await prisma.schedule.count({ where: { scheduleId: schedule.scheduleId } })).toBe(0);
  expect(await prisma.reminder.count({ where: { reminderId: reminder.reminderId } })).toBe(0);
  expect(await prisma.doseLog.count({ where: { reminderId: reminder.reminderId } })).toBe(0);
});

test('another patient gets 404 on my medicine and it stays the same', async () => {
  const patientA = await createPatient();
  const patientB = await loggedInPatient();
  const medicine = await createMedicine(patientA.user.userId, { notes: 'With water' });

  const responses = [
    await readMedicine(medicine.medicineId, patientB.cookie),
    await updateMedicine(
      medicine.medicineId,
      { name: 'Changed', dosage: '1 g', notes: 'Changed' },
      patientB.cookie,
    ),
    await deleteMedicine(medicine.medicineId, patientB.cookie),
  ];
  for (const response of responses) {
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual(MEDICINE_NOT_FOUND);
  }
  expect(await storedMedicine(medicine.medicineId)).toEqual(medicine);

  const listB = await listMedicines(patientB.cookie);
  expect(await listB.json()).toEqual([]);
});

test('an id that is not a number or is too large gets 404', async () => {
  const { cookie } = await loggedInPatient();

  for (const id of ['abc', '1.5', '2147483648']) {
    const responses = [
      await readMedicine(id, cookie),
      await updateMedicine(id, { name: 'Paracetamol', dosage: '500 mg' }, cookie),
      await deleteMedicine(id, cookie),
    ];
    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual(BAD_ID);
    }
  }
});

test('every medicine route needs a session', async () => {
  const { user } = await createPatient();
  const medicine = await createMedicine(user.userId);

  const responses = [
    await listMedicines(),
    await addMedicine({ name: 'Paracetamol', dosage: '500 mg', ...FIRST_DOSE }),
    await readMedicine(medicine.medicineId),
    await updateMedicine(medicine.medicineId, { name: 'Changed', dosage: '1 g' }),
    await deleteMedicine(medicine.medicineId),
  ];
  for (const response of responses) {
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual(UNAUTHORIZED);
  }
  expect(await storedMedicine(medicine.medicineId)).toEqual(medicine);
});

test('the admin gets 403 on every medicine route', async () => {
  const adminCookie = await loginAs(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);
  const { user } = await createPatient();
  const medicine = await createMedicine(user.userId);

  const responses = [
    await listMedicines(adminCookie),
    await addMedicine({ name: 'Paracetamol', dosage: '500 mg', ...FIRST_DOSE }, adminCookie),
    await readMedicine(medicine.medicineId, adminCookie),
    await updateMedicine(medicine.medicineId, { name: 'Changed', dosage: '1 g' }, adminCookie),
    await deleteMedicine(medicine.medicineId, adminCookie),
  ];
  for (const response of responses) {
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(FORBIDDEN);
  }
  expect(await storedMedicine(medicine.medicineId)).toEqual(medicine);

  const admin = await prisma.user.findUnique({
    where: { email: process.env.SEED_ADMIN_EMAIL.toLowerCase() },
    select: { userId: true },
  });
  expect(await prisma.medicine.count({ where: { userId: admin.userId } })).toBe(0);
});

test('a missing name or dose gets 400 with a plain message', async () => {
  const { user, cookie } = await loggedInPatient();

  const noName = await addMedicine({ dosage: '500 mg', ...FIRST_DOSE }, cookie);
  expect(noName.status).toBe(400);
  expect(await noName.json()).toEqual({
    error: { code: 'VALIDATION', message: 'Please enter the medicine name.' },
  });

  const blankDose = await addMedicine(
    { name: 'Paracetamol', dosage: '   ', ...FIRST_DOSE },
    cookie,
  );
  expect(blankDose.status).toBe(400);
  expect(await blankDose.json()).toEqual({
    error: { code: 'VALIDATION', message: 'Please enter the dose, for example 500 mg.' },
  });
  expect(await prisma.medicine.count({ where: { userId: user.userId } })).toBe(0);

  const medicine = await createMedicine(user.userId);
  const badEdit = await updateMedicine(medicine.medicineId, { name: '', dosage: '1 g' }, cookie);
  expect(badEdit.status).toBe(400);
  expect(await badEdit.json()).toEqual({
    error: { code: 'VALIDATION', message: 'Please enter the medicine name.' },
  });
  expect(await storedMedicine(medicine.medicineId)).toEqual(medicine);
});

test('a user id or medicine id in the body is ignored', async () => {
  const patientA = await loggedInPatient();
  const patientB = await createPatient();

  const response = await addMedicine(
    {
      name: 'Paracetamol',
      dosage: '500 mg',
      ...FIRST_DOSE,
      medicineId: 999999,
      userId: patientB.user.userId,
    },
    patientA.cookie,
  );
  expect(response.status).toBe(201);
  const [medicine] = await savedMedicines(patientA.user.userId);
  expect(medicine.medicineId).not.toBe(999999);
  expect(await prisma.medicine.count({ where: { userId: patientB.user.userId } })).toBe(0);

  const edited = await updateMedicine(
    medicine.medicineId,
    { name: 'Paracetamol', dosage: '1 g', userId: patientB.user.userId },
    patientA.cookie,
  );
  expect(edited.status).toBe(204);
  expect(await storedMedicine(medicine.medicineId)).toMatchObject({
    userId: patientA.user.userId,
    dosage: '1 g',
  });
  expect(await prisma.medicine.count({ where: { userId: patientB.user.userId } })).toBe(0);
});

test('a scanned medicine without the confirm step gets 400 and nothing is saved', async () => {
  const { user, cookie } = await loggedInPatient();

  const added = await addMedicine(
    {
      name: 'Paracetamol',
      dosage: '500 mg',
      ...FIRST_DOSE,
      scan: { extractedText: 'PARACETAMOL 500 mg', photo: '/9j/AAAA' },
    },
    cookie,
  );
  expect(added.status).toBe(400);
  expect(await added.json()).toEqual({
    error: { code: 'VALIDATION', message: 'Please confirm the scanned details before saving.' },
  });
  expect(await prisma.medicine.count({ where: { userId: user.userId } })).toBe(0);
  expect(await prisma.oCRScan.count({ where: { userId: user.userId } })).toBe(0);
});

test('a medicine change from another origin gets 403 and changes nothing', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);

  const responses = [
    await addMedicine(
      { name: 'Paracetamol', dosage: '500 mg', ...FIRST_DOSE },
      cookie,
      OTHER_ORIGIN,
    ),
    await updateMedicine(
      medicine.medicineId,
      { name: 'Changed', dosage: '1 g' },
      cookie,
      OTHER_ORIGIN,
    ),
    await deleteMedicine(medicine.medicineId, cookie, OTHER_ORIGIN),
  ];
  for (const response of responses) {
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(BAD_ORIGIN);
  }
  expect(await storedMedicine(medicine.medicineId)).toEqual(medicine);
  expect(await prisma.medicine.count({ where: { userId: user.userId } })).toBe(1);
});

test('a medicine add or edit that is not JSON gets 415', async () => {
  const responses = [
    await createRoute(textRequest('/api/medicines', 'POST')),
    await updateRoute(textRequest('/api/medicines/1', 'PATCH'), withParams({ id: '1' })),
  ];
  for (const response of responses) {
    expect(response.status).toBe(415);
    expect(await response.json()).toEqual({ error: { code: 'JSON_ONLY', message: 'Send JSON.' } });
  }
});
