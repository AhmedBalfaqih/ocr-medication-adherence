import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { POST as createRoute } from '@/app/api/medicines/route';
import { DELETE as deleteRoute, GET as readRoute } from '@/app/api/medicines/[id]/route';
import { GET as photoRoute } from '@/app/api/medicines/[id]/photo/route';
import { prisma } from '@/lib/prisma';
import { timeValue } from '@/lib/time';
import {
  createMedicine,
  createOcrScan,
  createPatient,
  loginAs,
  makeRequest,
  withParams,
} from '../helpers';

// No photo leaves the test; each storage call succeeds unless a test says otherwise
const { uploadLabelPhoto, readLabelPhoto, removeLabelPhotos } = vi.hoisted(() => ({
  uploadLabelPhoto: vi.fn(),
  readLabelPhoto: vi.fn(),
  removeLabelPhotos: vi.fn(),
}));
vi.mock('@/lib/storage', () => ({ uploadLabelPhoto, readLabelPhoto, removeLabelPhotos }));

// confirmText() fails once when a test asks, to show the photo is removed after a failed save
const { confirmFails } = vi.hoisted(() => ({ confirmFails: { next: false } }));
vi.mock('@/services/ocr-scan', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    confirmText: async (...args) => {
      if (confirmFails.next) {
        confirmFails.next = false;
        throw new Error('Connection lost');
      }
      return actual.confirmText(...args);
    },
  };
});

// A JPEG starts with FF D8 FF, which is "/9j/" in base64
const PHOTO = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDA==';
const PHOTO_BYTES = Buffer.from(PHOTO, 'base64');
const LABEL_TEXT = 'TESTAMOL 500 mg\nTake one tablet twice a day';
// "<userId>/<random UUID>.jpg" inside the label-images bucket
const PHOTO_PATH = /^\d+\/[0-9a-f-]{36}\.jpg$/;

const NOT_CONFIRMED = {
  error: { code: 'VALIDATION', message: 'Please confirm the scanned details before saving.' },
};
const NO_TEXT = {
  error: { code: 'VALIDATION', message: 'We could not read any text on this label.' },
};
const PHOTO_NOT_VALID = {
  error: {
    code: 'VALIDATION',
    message: 'The label photo could not be used. Please scan the label again.',
  },
};
const STORAGE_FAILED = {
  error: {
    code: 'STORAGE_FAILED',
    message: 'We could not save the label photo. Please try again.',
  },
};
const PHOTO_NOT_FOUND = { error: { code: 'NOT_FOUND', message: 'Photo not found.' } };
const BAD_ID = { error: { code: 'NOT_FOUND', message: 'Not found.' } };
const UNAUTHORIZED = { error: { code: 'UNAUTHORIZED', message: 'Please log in.' } };
const FORBIDDEN = { error: { code: 'FORBIDDEN', message: 'You cannot do that.' } };
const BAD_ORIGIN = { error: { code: 'BAD_ORIGIN', message: 'Request origin not allowed.' } };

beforeEach(() => {
  uploadLabelPhoto.mockReset();
  uploadLabelPhoto.mockResolvedValue(undefined);
  readLabelPhoto.mockReset();
  readLabelPhoto.mockResolvedValue(PHOTO_BYTES);
  removeLabelPhotos.mockReset();
  removeLabelPhotos.mockResolvedValue(undefined);
  confirmFails.next = false;
});

afterAll(async () => {
  await prisma.$disconnect();
});

function addMedicine(body, cookie, origin) {
  return createRoute(makeRequest('/api/medicines', { method: 'POST', body, cookie, origin }));
}

function readMedicine(id, cookie) {
  return readRoute(makeRequest(`/api/medicines/${id}`, { cookie }), withParams({ id: String(id) }));
}

function deleteMedicine(id, cookie) {
  return deleteRoute(
    makeRequest(`/api/medicines/${id}`, { method: 'DELETE', cookie }),
    withParams({ id: String(id) }),
  );
}

function readPhoto(id, cookie) {
  return photoRoute(
    makeRequest(`/api/medicines/${id}/photo`, { cookie }),
    withParams({ id: String(id) }),
  );
}

// What the review form sends after the patient presses Confirm and save
function confirmedBody(fields = {}) {
  return {
    name: 'Testamol',
    dosage: '500 mg',
    notes: 'Take one tablet twice a day',
    frequency: 'DAILY',
    time: '08:00',
    confirmed: true,
    scan: { extractedText: LABEL_TEXT, photo: PHOTO },
    ...fields,
  };
}

async function loggedInPatient() {
  const patient = await createPatient();
  const cookie = await loginAs(patient.email, patient.password);
  return { ...patient, cookie };
}

function scansOf(userId) {
  return prisma.oCRScan.findMany({ where: { userId }, orderBy: { scanId: 'asc' } });
}

function medicinesOf(userId) {
  return prisma.medicine.findMany({
    where: { userId },
    include: { schedules: { include: { reminders: true } } },
  });
}

// The place the upload was sent to
function uploadedPath() {
  return uploadLabelPhoto.mock.calls[0][0];
}

test('Confirm and save stores the scan with its photo, the medicine and its first dose time', async () => {
  const { user, cookie } = await loggedInPatient();

  // The patient corrected the name and the dose before confirming
  const response = await addMedicine(
    confirmedBody({ name: '  Testamol Plus  ', dosage: ' 250 mg ' }),
    cookie,
  );
  expect(response.status).toBe(201);
  expect(await response.text()).toBe('');

  // §3.10.4 the photo goes to the patient's own folder in the bucket
  expect(uploadLabelPhoto).toHaveBeenCalledTimes(1);
  const [path, bytes] = uploadLabelPhoto.mock.calls[0];
  expect(path).toMatch(PHOTO_PATH);
  expect(path.startsWith(`${user.userId}/`)).toBe(true);
  expect(Buffer.from(bytes).equals(PHOTO_BYTES)).toBe(true);
  expect(removeLabelPhotos).not.toHaveBeenCalled();

  const [medicine, ...others] = await medicinesOf(user.userId);
  expect(others).toEqual([]);
  expect(medicine).toMatchObject({
    name: 'Testamol Plus',
    dosage: '250 mg',
    notes: 'Take one tablet twice a day',
  });
  expect(medicine.schedules).toHaveLength(1);
  expect(medicine.schedules[0]).toMatchObject({
    time: timeValue('08:00'),
    frequency: 'DAILY',
    endDate: null,
  });
  expect(medicine.schedules[0].reminders).toHaveLength(1);

  // Figure 4 the scan is made only now, with the text read and the details confirmed
  expect(await scansOf(user.userId)).toEqual([
    {
      scanId: expect.any(Number),
      userId: user.userId,
      medicineId: medicine.medicineId,
      imagePath: path,
      extractedText: LABEL_TEXT,
      confirmedText: 'Name: Testamol Plus\nDose: 250 mg\nNotes: Take one tablet twice a day',
    },
  ]);
});

test('a confirmed scan with blank notes saves no notes', async () => {
  const { user, cookie } = await loggedInPatient();

  const response = await addMedicine(confirmedBody({ notes: '  ' }), cookie);
  expect(response.status).toBe(201);
  const [medicine] = await medicinesOf(user.userId);
  expect(medicine.notes).toBeNull();
  expect(await scansOf(user.userId)).toEqual([
    expect.objectContaining({
      medicineId: medicine.medicineId,
      confirmedText: 'Name: Testamol\nDose: 500 mg',
    }),
  ]);
});

test('a scanned medicine without confirmed true gets 400, and nothing is uploaded or saved', async () => {
  const { user, cookie } = await loggedInPatient();

  for (const confirmed of [undefined, false, 'true']) {
    const response = await addMedicine(confirmedBody({ confirmed }), cookie);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(NOT_CONFIRMED);
  }
  expect(uploadLabelPhoto).not.toHaveBeenCalled();
  expect(await medicinesOf(user.userId)).toEqual([]);
  expect(await scansOf(user.userId)).toEqual([]);
});

test('a scan with no label text or no usable photo gets 400 and nothing is saved', async () => {
  const { user, cookie } = await loggedInPatient();

  for (const extractedText of ['', '  \n  ']) {
    const response = await addMedicine(
      confirmedBody({ scan: { extractedText, photo: PHOTO } }),
      cookie,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(NO_TEXT);
  }

  // Missing, not base64, or not a JPEG
  for (const photo of [undefined, 'not a photo', 'iVBORw0KGgo=']) {
    const response = await addMedicine(
      confirmedBody({ scan: { extractedText: LABEL_TEXT, photo } }),
      cookie,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(PHOTO_NOT_VALID);
  }

  expect(uploadLabelPhoto).not.toHaveBeenCalled();
  expect(await medicinesOf(user.userId)).toEqual([]);
  expect(await scansOf(user.userId)).toEqual([]);
});

test('when the photo upload fails the answer is 503 and nothing is saved', async () => {
  const { user, cookie } = await loggedInPatient();
  uploadLabelPhoto.mockRejectedValue(new Error('The label photo upload failed with status 500.'));

  const response = await addMedicine(confirmedBody(), cookie);
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual(STORAGE_FAILED);
  expect(await medicinesOf(user.userId)).toEqual([]);
  expect(await scansOf(user.userId)).toEqual([]);
  // The upload may have stored the photo before it failed, so its path is removed too
  expect(removeLabelPhotos).toHaveBeenCalledWith([uploadedPath()]);
});

test('when the save fails after the upload, the photo is removed and nothing is saved', async () => {
  const { user, cookie } = await loggedInPatient();
  confirmFails.next = true;
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

  const response = await addMedicine(confirmedBody(), cookie);
  consoleError.mockRestore();
  expect(response.status).toBe(500);
  expect(uploadLabelPhoto).toHaveBeenCalledTimes(1);
  expect(removeLabelPhotos).toHaveBeenCalledWith([uploadedPath()]);
  // One transaction, so the scan, the medicine and its dose time are all gone
  expect(await medicinesOf(user.userId)).toEqual([]);
  expect(await scansOf(user.userId)).toEqual([]);
});

test('a scan id, image path or user id in the body is ignored', async () => {
  const patientA = await loggedInPatient();
  const patientB = await createPatient();

  const response = await addMedicine(
    confirmedBody({
      ocrScanId: 1,
      scanId: 1,
      imagePath: `${patientB.user.userId}/stolen.jpg`,
      userId: patientB.user.userId,
    }),
    patientA.cookie,
  );
  expect(response.status).toBe(201);
  expect(uploadedPath().startsWith(`${patientA.user.userId}/`)).toBe(true);
  const [scan] = await scansOf(patientA.user.userId);
  expect(scan.imagePath).toBe(uploadedPath());
  expect(await scansOf(patientB.user.userId)).toEqual([]);
  expect(await medicinesOf(patientB.user.userId)).toEqual([]);
});

test('a confirmed scan still needs a patient session and the app origin', async () => {
  const patient = await loggedInPatient();
  const adminCookie = await loginAs(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);

  const noSession = await addMedicine(confirmedBody());
  expect(noSession.status).toBe(401);
  expect(await noSession.json()).toEqual(UNAUTHORIZED);

  const admin = await addMedicine(confirmedBody(), adminCookie);
  expect(admin.status).toBe(403);
  expect(await admin.json()).toEqual(FORBIDDEN);

  const otherOrigin = await addMedicine(
    confirmedBody(),
    patient.cookie,
    'https://other-site.example',
  );
  expect(otherOrigin.status).toBe(403);
  expect(await otherOrigin.json()).toEqual(BAD_ORIGIN);

  expect(uploadLabelPhoto).not.toHaveBeenCalled();
  expect(await medicinesOf(patient.user.userId)).toEqual([]);
});

test('a scanned medicine says it has a photo, and its patient gets the newest one', async () => {
  const { user, cookie } = await loggedInPatient();
  const typed = await createMedicine(user.userId);
  const scanned = await createMedicine(user.userId);
  await createOcrScan(user.userId, { medicineId: scanned.medicineId, imagePath: 'old.jpg' });
  const newest = await createOcrScan(user.userId, {
    medicineId: scanned.medicineId,
    imagePath: `${user.userId}/newest.jpg`,
  });

  expect(await (await readMedicine(typed.medicineId, cookie)).json()).toMatchObject({
    hasPhoto: false,
  });
  expect(await (await readMedicine(scanned.medicineId, cookie)).json()).toMatchObject({
    hasPhoto: true,
  });

  const response = await readPhoto(scanned.medicineId, cookie);
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('image/jpeg');
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(Buffer.from(await response.arrayBuffer()).equals(PHOTO_BYTES)).toBe(true);
  expect(readLabelPhoto).toHaveBeenCalledWith(newest.imagePath);
});

test('the photo route answers 404 to another patient and for a medicine with no photo', async () => {
  const owner = await loggedInPatient();
  const stranger = await loggedInPatient();
  const scanned = await createMedicine(owner.user.userId);
  await createOcrScan(owner.user.userId, {
    medicineId: scanned.medicineId,
    imagePath: `${owner.user.userId}/label.jpg`,
  });
  const typed = await createMedicine(owner.user.userId);
  // A scan that lost its photo when its medicine was deleted has no place left
  const noPhoto = await createMedicine(owner.user.userId);
  await createOcrScan(owner.user.userId, { medicineId: noPhoto.medicineId, imagePath: null });

  const responses = [
    await readPhoto(scanned.medicineId, stranger.cookie),
    await readPhoto(typed.medicineId, owner.cookie),
    await readPhoto(noPhoto.medicineId, owner.cookie),
    await readPhoto(2147483647, owner.cookie),
  ];
  for (const response of responses) {
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual(PHOTO_NOT_FOUND);
  }
  expect(readLabelPhoto).not.toHaveBeenCalled();

  const badId = await readPhoto('abc', owner.cookie);
  expect(badId.status).toBe(404);
  expect(await badId.json()).toEqual(BAD_ID);
});

test('the photo route needs a patient session and answers 503 when storage fails', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);
  await createOcrScan(user.userId, {
    medicineId: medicine.medicineId,
    imagePath: `${user.userId}/label.jpg`,
  });
  const adminCookie = await loginAs(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);

  const noSession = await readPhoto(medicine.medicineId);
  expect(noSession.status).toBe(401);
  expect(await noSession.json()).toEqual(UNAUTHORIZED);

  const admin = await readPhoto(medicine.medicineId, adminCookie);
  expect(admin.status).toBe(403);
  expect(await admin.json()).toEqual(FORBIDDEN);

  readLabelPhoto.mockRejectedValue(new Error('The label photo download failed with status 500.'));
  const failed = await readPhoto(medicine.medicineId, cookie);
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual({
    error: { code: 'STORAGE_FAILED', message: 'We could not load the label photo.' },
  });
});

test('DR5 deleting a scanned medicine removes its photos and keeps the scan text', async () => {
  const { user, cookie } = await loggedInPatient();
  await addMedicine(confirmedBody(), cookie);
  const [medicine] = await medicinesOf(user.userId);
  const [scan] = await scansOf(user.userId);

  const response = await deleteMedicine(medicine.medicineId, cookie);
  expect(response.status).toBe(204);
  expect(removeLabelPhotos).toHaveBeenCalledWith([scan.imagePath]);
  expect(await medicinesOf(user.userId)).toEqual([]);
  // The scan keeps its text, but no longer points at a photo or a medicine
  expect(await scansOf(user.userId)).toEqual([{ ...scan, medicineId: null, imagePath: null }]);
});

test('when the photos cannot be removed the medicine is kept and the answer is 503', async () => {
  const { user, cookie } = await loggedInPatient();
  await addMedicine(confirmedBody(), cookie);
  const [medicine] = await medicinesOf(user.userId);
  const scansBefore = await scansOf(user.userId);
  removeLabelPhotos.mockRejectedValue(new Error('The label photo removal failed with status 500.'));

  const response = await deleteMedicine(medicine.medicineId, cookie);
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({
    error: {
      code: 'STORAGE_FAILED',
      message: 'We could not remove the label photo. Please try again.',
    },
  });
  expect(await medicinesOf(user.userId)).toEqual([medicine]);
  expect(await scansOf(user.userId)).toEqual(scansBefore);
});

test('deleting a typed medicine asks storage to remove nothing', async () => {
  const { user, cookie } = await loggedInPatient();
  const medicine = await createMedicine(user.userId);

  const response = await deleteMedicine(medicine.medicineId, cookie);
  expect(response.status).toBe(204);
  expect(removeLabelPhotos).toHaveBeenCalledWith([]);
});
