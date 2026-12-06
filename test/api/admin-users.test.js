import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { GET as listRoute } from '@/app/api/admin/users/route';
import { DELETE as deleteRoute, PATCH as updateRoute } from '@/app/api/admin/users/[id]/route';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as me } from '@/app/api/auth/me/route';
import { GET as listMedicinesRoute } from '@/app/api/medicines/route';
import { prisma } from '@/lib/prisma';
import {
  createDoseLog,
  createMedicine,
  createOcrScan,
  createPatient,
  createReminder,
  createSchedule,
  loginAs,
  makeRequest,
  withParams,
} from '../helpers';

// No photo leaves the test; removing photos succeeds unless a test says otherwise
const { removeLabelPhotos } = vi.hoisted(() => ({ removeLabelPhotos: vi.fn() }));
vi.mock('@/lib/storage', () => ({
  uploadLabelPhoto: vi.fn(),
  readLabelPhoto: vi.fn(),
  removeLabelPhotos,
}));

const OTHER_ORIGIN = 'https://other-site.example';
const ACCOUNT_SELECT = {
  userId: true,
  name: true,
  email: true,
  role: true,
  status: true,
};
const ACCOUNT_KEYS = ['email', 'name', 'role', 'status', 'userId'];
const ONE_OF_EACH = {
  patients: 1,
  medicines: 1,
  schedules: 1,
  reminders: 1,
  doseLogs: 1,
  ocrScans: 1,
  pushSubscriptions: 1,
};
const NONE_LEFT = {
  patients: 0,
  medicines: 0,
  schedules: 0,
  reminders: 0,
  doseLogs: 0,
  ocrScans: 0,
  pushSubscriptions: 0,
};

const ACCOUNT_NOT_FOUND = {
  error: { code: 'NOT_FOUND', message: 'We could not find this account.' },
};
const NOT_A_PATIENT = {
  error: { code: 'FORBIDDEN', message: 'Only patient accounts can be changed.' },
};
const BAD_ID = { error: { code: 'NOT_FOUND', message: 'Not found.' } };
const BAD_STATUS = { error: { code: 'VALIDATION', message: 'Please choose Active or Suspended.' } };
const UNAUTHORIZED = { error: { code: 'UNAUTHORIZED', message: 'Please log in.' } };
const FORBIDDEN = { error: { code: 'FORBIDDEN', message: 'You cannot do that.' } };
const BAD_ORIGIN = { error: { code: 'BAD_ORIGIN', message: 'Request origin not allowed.' } };
const LOGIN_FAILED = {
  error: { code: 'LOGIN_FAILED', message: 'Email or password is incorrect.' },
};

beforeEach(() => {
  removeLabelPhotos.mockReset();
  removeLabelPhotos.mockResolvedValue(undefined);
});

afterAll(async () => {
  await prisma.$disconnect();
});

function listAccounts(cookie) {
  return listRoute(makeRequest('/api/admin/users', { cookie }));
}

function changeStatus(id, body, cookie, origin) {
  return updateRoute(
    makeRequest(`/api/admin/users/${id}`, { method: 'PATCH', body, cookie, origin }),
    withParams({ id: String(id) }),
  );
}

function removeAccount(id, cookie, origin) {
  return deleteRoute(
    makeRequest(`/api/admin/users/${id}`, { method: 'DELETE', cookie, origin }),
    withParams({ id: String(id) }),
  );
}

function checkSession(cookie) {
  return me(makeRequest('/api/auth/me', { cookie }));
}

function logIn(email, password) {
  return login(makeRequest('/api/auth/login', { method: 'POST', body: { email, password } }));
}

function adminCookie() {
  return loginAs(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);
}

async function loggedInPatient() {
  const patient = await createPatient();
  const cookie = await loginAs(patient.email, patient.password);
  return { ...patient, cookie };
}

function storedAccount(userId) {
  return prisma.user.findUnique({ where: { userId }, select: ACCOUNT_SELECT });
}

function latestEvent(type) {
  return prisma.systemEvent.findFirst({ where: { type }, orderBy: { eventId: 'desc' } });
}

// One of each kind of medical record, written straight to the database, with a stored photo
async function addMedicalData(userId) {
  const medicine = await createMedicine(userId);
  const schedule = await createSchedule(medicine.medicineId);
  const reminder = await createReminder(schedule.scheduleId, { status: 'RESOLVED' });
  const doseLog = await createDoseLog(reminder, 'TAKEN', '2026-03-10');
  const ocrScan = await createOcrScan(userId, {
    medicineId: medicine.medicineId,
    imagePath: `${userId}/${randomUUID()}.jpg`,
  });
  const pushSubscription = await prisma.pushSubscription.create({
    data: {
      userId,
      endpoint: `https://push.example.com/send/${randomUUID()}`,
      p256dh: 'test-p256dh-key',
      auth: 'test-auth-key',
    },
  });
  return { userId, medicine, schedule, reminder, doseLog, ocrScan, pushSubscription };
}

// Counts each record by its own key, so a row left behind shows up
async function countRows(data) {
  return {
    patients: await prisma.patient.count({ where: { userId: data.userId } }),
    medicines: await prisma.medicine.count({ where: { medicineId: data.medicine.medicineId } }),
    schedules: await prisma.schedule.count({ where: { scheduleId: data.schedule.scheduleId } }),
    reminders: await prisma.reminder.count({ where: { reminderId: data.reminder.reminderId } }),
    doseLogs: await prisma.doseLog.count({ where: { logId: data.doseLog.logId } }),
    ocrScans: await prisma.oCRScan.count({ where: { scanId: data.ocrScan.scanId } }),
    pushSubscriptions: await prisma.pushSubscription.count({
      where: { subscriptionId: data.pushSubscription.subscriptionId },
    }),
  };
}

test('the list holds every account, the highest key first, with only five account fields', async () => {
  const cookie = await adminCookie();
  const first = await createPatient();
  await addMedicalData(first.user.userId);
  const second = await createPatient();

  const response = await listAccounts(cookie);
  expect(response.status).toBe(200);
  const text = await response.text();
  expect(text).not.toContain('passwordHash');
  expect(text).not.toContain('$2b$');
  expect(text).not.toContain('Test Medicine');
  expect(text).not.toContain('TESTAMOL');
  expect(text).not.toContain('push.example.com');
  expect(text).not.toContain('.jpg');

  const accounts = JSON.parse(text);
  for (const account of accounts) {
    // No joined date, medicines, counts or other relations, only the account itself
    expect(Object.keys(account).toSorted()).toEqual(ACCOUNT_KEYS);
  }

  const admin = await prisma.user.findUnique({
    where: { email: process.env.SEED_ADMIN_EMAIL },
    select: ACCOUNT_SELECT,
  });
  expect(accounts).toContainEqual(await storedAccount(first.user.userId));
  expect(accounts).toContainEqual(await storedAccount(second.user.userId));
  expect(accounts).toContainEqual(admin);

  const keys = accounts.map((account) => account.userId);
  expect(keys).toEqual(keys.toSorted((a, b) => b - a));
  expect(keys.indexOf(second.user.userId)).toBeLessThan(keys.indexOf(first.user.userId));
  // The seed runs before any test file, so the admin has a lower key than both
  expect(keys.indexOf(first.user.userId)).toBeLessThan(keys.indexOf(admin.userId));
});

test('suspending a patient writes ACCOUNT_SUSPENDED and ends their session at once', async () => {
  const cookie = await adminCookie();
  const patient = await loggedInPatient();
  expect((await checkSession(patient.cookie)).status).toBe(200);

  const response = await changeStatus(patient.user.userId, { status: 'SUSPENDED' }, cookie);
  expect(response.status).toBe(200);
  const stored = await storedAccount(patient.user.userId);
  expect(stored.status).toBe('SUSPENDED');
  expect(await response.json()).toEqual(stored);
  expect(await latestEvent('ACCOUNT_SUSPENDED')).toMatchObject({
    message: 'An account was suspended.',
    userId: patient.user.userId,
  });

  // The cookie from before the suspension stops working on the next request
  const meResponse = await checkSession(patient.cookie);
  expect(meResponse.status).toBe(401);
  expect(await meResponse.json()).toEqual(UNAUTHORIZED);
  const medicines = await listMedicinesRoute(
    makeRequest('/api/medicines', { cookie: patient.cookie }),
  );
  expect(medicines.status).toBe(401);
  expect(await medicines.json()).toEqual(UNAUTHORIZED);

  const loginResponse = await logIn(patient.email, patient.password);
  expect(loginResponse.status).toBe(401);
  expect(await loginResponse.json()).toEqual(LOGIN_FAILED);
  expect(loginResponse.cookies.get('session')).toBeUndefined();
});

test('activating a suspended patient writes ACCOUNT_ACTIVATED and lets them back in', async () => {
  const cookie = await adminCookie();
  const patient = await loggedInPatient();
  await changeStatus(patient.user.userId, { status: 'SUSPENDED' }, cookie);
  expect((await checkSession(patient.cookie)).status).toBe(401);

  const response = await changeStatus(patient.user.userId, { status: 'ACTIVE' }, cookie);
  expect(response.status).toBe(200);
  const stored = await storedAccount(patient.user.userId);
  expect(stored.status).toBe('ACTIVE');
  expect(await response.json()).toEqual(stored);
  expect(await latestEvent('ACCOUNT_ACTIVATED')).toMatchObject({
    message: 'An account was activated.',
    userId: patient.user.userId,
  });

  expect((await checkSession(patient.cookie)).status).toBe(200);
  const loginResponse = await logIn(patient.email, patient.password);
  expect(loginResponse.status).toBe(200);
});

test('setting the status an account already has still returns 200', async () => {
  const cookie = await adminCookie();
  const { user } = await createPatient();

  const active = await changeStatus(user.userId, { status: 'ACTIVE' }, cookie);
  expect(active.status).toBe(200);
  expect((await active.json()).status).toBe('ACTIVE');

  await changeStatus(user.userId, { status: 'SUSPENDED' }, cookie);
  const again = await changeStatus(user.userId, { status: 'SUSPENDED' }, cookie);
  expect(again.status).toBe(200);
  expect((await again.json()).status).toBe('SUSPENDED');
  expect((await storedAccount(user.userId)).status).toBe('SUSPENDED');
});

test('the admin cannot suspend or remove their own account or another admin', async () => {
  const cookie = await adminCookie();
  const admin = await prisma.user.findUnique({
    where: { email: process.env.SEED_ADMIN_EMAIL },
    select: ACCOUNT_SELECT,
  });
  // Never logs in, so the hash is only a placeholder
  const otherAdmin = await prisma.user.create({
    data: {
      name: 'Second Admin',
      email: `admin-${randomUUID()}@example.com`,
      passwordHash: 'not-a-real-hash',
      role: 'ADMIN',
      administrator: { create: { accessLevel: 'full' } },
    },
    select: ACCOUNT_SELECT,
  });

  for (const account of [admin, otherAdmin]) {
    for (const status of ['SUSPENDED', 'ACTIVE']) {
      const changed = await changeStatus(account.userId, { status }, cookie);
      expect(changed.status).toBe(403);
      expect(await changed.json()).toEqual(NOT_A_PATIENT);
    }
    const removed = await removeAccount(account.userId, cookie);
    expect(removed.status).toBe(403);
    expect(await removed.json()).toEqual(NOT_A_PATIENT);
    expect(await storedAccount(account.userId)).toEqual(account);
  }
  expect(removeLabelPhotos).not.toHaveBeenCalled();

  expect((await checkSession(cookie)).status).toBe(200);
  await prisma.user.delete({ where: { userId: otherAdmin.userId } });
});

test('DR5 removing a patient deletes their photos first, then all their data', async () => {
  const cookie = await adminCookie();
  const patient = await loggedInPatient();
  const data = await addMedicalData(patient.user.userId);
  // A scan that lost its photo has nothing to remove
  await createOcrScan(patient.user.userId, { imagePath: null });
  const event = await prisma.systemEvent.create({
    data: { type: 'LOGIN_FAILED', message: 'A login failed.', userId: patient.user.userId },
  });
  const other = await createPatient();
  const otherData = await addMedicalData(other.user.userId);
  expect(await countRows(data)).toEqual(ONE_OF_EACH);

  // The account must still be there when the photos are removed
  let accountsWhenRemoved = null;
  removeLabelPhotos.mockImplementation(async () => {
    accountsWhenRemoved = await prisma.user.count({ where: { userId: patient.user.userId } });
  });

  const response = await removeAccount(patient.user.userId, cookie);
  expect(response.status).toBe(204);
  expect(await response.text()).toBe('');
  expect(removeLabelPhotos).toHaveBeenCalledTimes(1);
  expect(removeLabelPhotos).toHaveBeenCalledWith([data.ocrScan.imagePath]);
  expect(accountsWhenRemoved).toBe(1);

  expect(await prisma.user.count({ where: { userId: patient.user.userId } })).toBe(0);
  expect(await countRows(data)).toEqual(NONE_LEFT);
  // Older events stay, but no longer point at the removed account
  expect(await prisma.systemEvent.findUnique({ where: { eventId: event.eventId } })).toMatchObject({
    userId: null,
  });
  const removed = await latestEvent('ACCOUNT_REMOVED');
  expect(removed).toMatchObject({
    message: `Account ${patient.user.userId} was removed.`,
    userId: null,
  });
  expect(removed.message).not.toContain(patient.email);

  // Another patient keeps everything
  expect(await countRows(otherData)).toEqual(ONE_OF_EACH);
  expect(await storedAccount(other.user.userId)).not.toBeNull();

  expect((await checkSession(patient.cookie)).status).toBe(401);
  const again = await removeAccount(patient.user.userId, cookie);
  expect(again.status).toBe(404);
  expect(await again.json()).toEqual(ACCOUNT_NOT_FOUND);
});

test('DR5 a photo saved while the photos are being removed is removed after the account', async () => {
  const cookie = await adminCookie();
  const patient = await loggedInPatient();
  const data = await addMedicalData(patient.user.userId);

  // The patient confirms a scan while the first photos are being removed
  let lateScan = null;
  removeLabelPhotos.mockImplementationOnce(async () => {
    lateScan = await createOcrScan(patient.user.userId, {
      imagePath: `${patient.user.userId}/${randomUUID()}.jpg`,
    });
  });

  const response = await removeAccount(patient.user.userId, cookie);
  expect(response.status).toBe(204);
  expect(removeLabelPhotos.mock.calls).toEqual([
    [[data.ocrScan.imagePath]],
    [[lateScan.imagePath]],
  ]);
  expect(await prisma.oCRScan.count({ where: { scanId: lateScan.scanId } })).toBe(0);
  expect(await prisma.user.count({ where: { userId: patient.user.userId } })).toBe(0);
});

test('when the photos cannot be removed the account stays and the answer is 503', async () => {
  const cookie = await adminCookie();
  const patient = await loggedInPatient();
  const data = await addMedicalData(patient.user.userId);
  removeLabelPhotos.mockRejectedValue(new Error('The label photo removal failed with status 500.'));

  const response = await removeAccount(patient.user.userId, cookie);
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({
    error: {
      code: 'STORAGE_FAILED',
      message: 'We could not remove the label photos. Please try again.',
    },
  });
  expect(await countRows(data)).toEqual(ONE_OF_EACH);
  expect((await checkSession(patient.cookie)).status).toBe(200);
});

test('an unknown account gets 404, and a bad id gets 404 too', async () => {
  const cookie = await adminCookie();
  // The largest key a Postgres integer can hold; tests never get near it
  const unknownId = 2147483647;

  const unknown = [
    await changeStatus(unknownId, { status: 'SUSPENDED' }, cookie),
    await removeAccount(unknownId, cookie),
  ];
  for (const response of unknown) {
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual(ACCOUNT_NOT_FOUND);
  }

  for (const id of ['abc', '1.5', '0', '2147483648']) {
    const responses = [
      await changeStatus(id, { status: 'SUSPENDED' }, cookie),
      await removeAccount(id, cookie),
    ];
    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual(BAD_ID);
    }
  }
});

test('a status that is not Active or Suspended gets 400 and changes nothing', async () => {
  const cookie = await adminCookie();
  const { user } = await createPatient();

  for (const body of [{}, { status: 'DELETED' }, { status: 'active' }, { status: null }]) {
    const response = await changeStatus(user.userId, body, cookie);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(BAD_STATUS);
  }
  expect((await storedAccount(user.userId)).status).toBe('ACTIVE');
});

test('a role in the body is ignored, so the role never changes', async () => {
  const cookie = await adminCookie();
  const { user } = await createPatient();

  const withStatus = await changeStatus(
    user.userId,
    { status: 'ACTIVE', role: 'ADMIN', name: 'Changed Name' },
    cookie,
  );
  expect(withStatus.status).toBe(200);
  expect(await withStatus.json()).toMatchObject({ role: 'PATIENT', name: 'Test Patient' });

  const roleOnly = await changeStatus(user.userId, { role: 'ADMIN' }, cookie);
  expect(roleOnly.status).toBe(400);
  expect(await roleOnly.json()).toEqual(BAD_STATUS);

  expect(await storedAccount(user.userId)).toMatchObject({
    role: 'PATIENT',
    name: 'Test Patient',
    status: 'ACTIVE',
  });
});

test('a patient gets 403 and no cookie gets 401 on every account route', async () => {
  const patient = await loggedInPatient();
  const target = await createPatient();

  const asPatient = [
    await listAccounts(patient.cookie),
    await changeStatus(target.user.userId, { status: 'SUSPENDED' }, patient.cookie),
    await removeAccount(target.user.userId, patient.cookie),
    await changeStatus(patient.user.userId, { status: 'SUSPENDED' }, patient.cookie),
    await removeAccount(patient.user.userId, patient.cookie),
  ];
  for (const response of asPatient) {
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(FORBIDDEN);
  }

  const noCookie = [
    await listAccounts(),
    await changeStatus(target.user.userId, { status: 'SUSPENDED' }),
    await removeAccount(target.user.userId),
  ];
  for (const response of noCookie) {
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual(UNAUTHORIZED);
  }

  expect((await storedAccount(target.user.userId)).status).toBe('ACTIVE');
  expect((await storedAccount(patient.user.userId)).status).toBe('ACTIVE');
});

test('a PATCH or DELETE from another origin gets 403 and changes nothing', async () => {
  const cookie = await adminCookie();
  const { user } = await createPatient();

  const responses = [
    await changeStatus(user.userId, { status: 'SUSPENDED' }, cookie, OTHER_ORIGIN),
    await removeAccount(user.userId, cookie, OTHER_ORIGIN),
  ];
  for (const response of responses) {
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(BAD_ORIGIN);
  }
  expect((await storedAccount(user.userId)).status).toBe('ACTIVE');
});
