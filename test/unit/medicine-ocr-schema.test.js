import { expect, test } from 'vitest';
import {
  medicineCreateInput,
  medicineCreateSchema,
  scannedMedicineInput,
} from '@/lib/schemas/medicine';

const NOT_CONFIRMED = 'Please confirm the scanned details before saving.';
const NO_TEXT = 'We could not read any text on this label.';
const PHOTO_NOT_VALID = 'The label photo could not be used. Please scan the label again.';
// A JPEG starts with FF D8 FF, which is "/9j/" in base64
const PHOTO = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDA==';
const SCANNED = {
  name: 'Testamol',
  dosage: '500 mg',
  frequency: 'DAILY',
  time: '08:00',
  confirmed: true,
  scan: { extractedText: 'TESTAMOL 500 mg\nTake one tablet', photo: PHOTO },
};

function firstMessage(result) {
  return result.error.issues[0].message;
}

function scanned(fields) {
  return scannedMedicineInput.safeParse({ ...SCANNED, ...fields });
}

function scanWith(fields) {
  return scanned({ scan: { ...SCANNED.scan, ...fields } });
}

test('a confirmed scanned medicine is trimmed and unknown fields are left out', () => {
  const result = scanned({
    name: '  Testamol  ',
    dosage: ' 500 mg ',
    notes: '  After food  ',
    frequency: '4,2',
    userId: 7,
    imagePath: '7/label.jpg',
    ocrScanId: 3,
    scan: { extractedText: '  TESTAMOL 500 mg\nTake one tablet  ', photo: PHOTO, scanId: 9 },
  });
  expect(result.success).toBe(true);
  expect(result.data).toEqual({
    name: 'Testamol',
    dosage: '500 mg',
    notes: 'After food',
    frequency: '2,4',
    time: '08:00',
    confirmed: true,
    scan: { extractedText: 'TESTAMOL 500 mg\nTake one tablet', photo: PHOTO },
  });
});

test('CIR5 a scanned medicine without confirmed true is refused', () => {
  for (const confirmed of [undefined, false, 'true', 1, null]) {
    const result = scanned({ confirmed });
    expect(result.success).toBe(false);
    expect(firstMessage(result)).toBe(NOT_CONFIRMED);
  }
});

test('a scanned medicine without its scan is refused', () => {
  for (const scan of [null, 'TESTAMOL', []]) {
    const result = scanned({ scan });
    expect(result.success).toBe(false);
    expect(firstMessage(result)).toBe(NOT_CONFIRMED);
  }
});

test('the label text is 1 to 5000 characters after trimming', () => {
  for (const extractedText of [undefined, '', '   \n  ', 42, null]) {
    const result = scanWith({ extractedText });
    expect(result.success).toBe(false);
    expect(firstMessage(result)).toBe(NO_TEXT);
  }

  const longest = scanWith({ extractedText: ` ${'a'.repeat(5000)} ` });
  expect(longest.success).toBe(true);
  expect(longest.data.scan.extractedText).toBe('a'.repeat(5000));

  const tooLong = scanWith({ extractedText: 'a'.repeat(5001) });
  expect(tooLong.success).toBe(false);
  expect(firstMessage(tooLong)).toBe(
    'This label has too much text. Please type the details instead.',
  );
});

test('§3.10.4 the photo must be a JPEG in base64, with no data: prefix, up to 1 MB', () => {
  const notPhotos = [
    undefined,
    '',
    'not a photo',
    // A PNG starts with "iVBOR" in base64
    'iVBORw0KGgo=',
    `data:image/jpeg;base64,${PHOTO}`,
    42,
  ];
  for (const photo of notPhotos) {
    const result = scanWith({ photo });
    expect(result.success).toBe(false);
    expect(firstMessage(result)).toBe(PHOTO_NOT_VALID);
  }

  // 1 MB of bytes is 1,398,104 characters of base64 at most
  const largest = `/9j/${'A'.repeat(1398100)}`;
  expect(scanWith({ photo: largest }).success).toBe(true);
  const tooLarge = scanWith({ photo: `/9j/${'A'.repeat(1398104)}` });
  expect(tooLarge.success).toBe(false);
  expect(firstMessage(tooLarge)).toBe(PHOTO_NOT_VALID);
});

test('a scanned medicine keeps the same name, dose, how often and time rules', () => {
  const noName = scanned({ name: '   ' });
  expect(noName.success).toBe(false);
  expect(firstMessage(noName)).toBe('Please enter the medicine name.');

  const longDose = scanned({ dosage: 'a'.repeat(61) });
  expect(longDose.success).toBe(false);
  expect(firstMessage(longDose)).toBe('Please use 60 characters or fewer for the dose.');

  const noFrequency = scanned({ frequency: undefined });
  expect(firstMessage(noFrequency)).toBe('Please choose how often.');

  const noTime = scanned({ time: '' });
  expect(firstMessage(noTime)).toBe('Please choose a time.');
});

test('only a body that carries a scan gets the scanned checks', () => {
  expect(medicineCreateSchema({ scan: {} })).toBe(scannedMedicineInput);
  expect(medicineCreateSchema({ scan: null })).toBe(scannedMedicineInput);
  expect(medicineCreateSchema(SCANNED)).toBe(scannedMedicineInput);
  for (const body of [{}, { confirmed: true }, { source: 'OCR' }, null, undefined, 'scan']) {
    expect(medicineCreateSchema(body)).toBe(medicineCreateInput);
  }
});
