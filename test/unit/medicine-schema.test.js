import { expect, test } from 'vitest';
import { medicineCreateInput, medicineInput } from '@/lib/schemas/medicine';

const NAME_MISSING = 'Please enter the medicine name.';
const DOSE_MISSING = 'Please enter the dose, for example 500 mg.';

function firstMessage(result) {
  return result.error.issues[0].message;
}

test('a medicine is trimmed and unknown fields are left out', () => {
  const result = medicineInput.safeParse({
    name: '  Paracetamol  ',
    dosage: ' 500 mg ',
    notes: '  After food  ',
    userId: 7,
    medicineId: 3,
    confirmed: true,
  });
  expect(result.success).toBe(true);
  expect(result.data).toEqual({ name: 'Paracetamol', dosage: '500 mg', notes: 'After food' });
});

test('open point B an edit keeps only the name, dose and notes, never a dose time or a scan', () => {
  const result = medicineInput.safeParse({
    name: 'Paracetamol',
    dosage: '500 mg',
    frequency: '1,3',
    time: '21:00',
    confirmed: true,
    scan: { extractedText: 'PARACETAMOL', photo: '/9j/AAAA' },
  });
  expect(result.success).toBe(true);
  expect(result.data).toEqual({ name: 'Paracetamol', dosage: '500 mg' });
});

test('UIR2 a new medicine also needs How often and Time, kept in their stored form', () => {
  const result = medicineCreateInput.safeParse({
    name: ' Paracetamol ',
    dosage: '500 mg',
    notes: '',
    frequency: '3,1',
    time: '08:00',
    userId: 7,
  });
  expect(result.success).toBe(true);
  expect(result.data).toEqual({
    name: 'Paracetamol',
    dosage: '500 mg',
    notes: '',
    frequency: '1,3',
    time: '08:00',
  });

  const daily = medicineCreateInput.safeParse({
    name: 'Paracetamol',
    dosage: '500 mg',
    frequency: 'DAILY',
    time: '23:59',
  });
  expect(daily.data).toMatchObject({ frequency: 'DAILY', time: '23:59' });
});

test('UIR2 the form order decides the first message: name, dose, how often, then time', () => {
  const messages = (body) => {
    const result = medicineCreateInput.safeParse(body);
    expect(result.success).toBe(false);
    return firstMessage(result);
  };
  expect(messages({})).toBe(NAME_MISSING);
  expect(messages({ name: 'Paracetamol' })).toBe(DOSE_MISSING);
  expect(messages({ name: 'Paracetamol', dosage: '500 mg' })).toBe('Please choose how often.');
  expect(messages({ name: 'Paracetamol', dosage: '500 mg', frequency: '' })).toBe(
    'Please choose at least one day.',
  );
  expect(messages({ name: 'Paracetamol', dosage: '500 mg', frequency: 'DAILY' })).toBe(
    'Please choose a time.',
  );
  expect(
    messages({ name: 'Paracetamol', dosage: '500 mg', frequency: 'DAILY', time: '8:00' }),
  ).toBe('Please choose a time.');
  expect(messages({ name: 'Paracetamol', dosage: '500 mg', frequency: '9', time: '08:00' })).toBe(
    'Please choose every day, or days from Sunday to Saturday.',
  );
});

test('notes are optional and may be blank', () => {
  const noNotes = medicineInput.safeParse({ name: 'Paracetamol', dosage: '500 mg' });
  expect(noNotes.success).toBe(true);
  expect('notes' in noNotes.data).toBe(false);

  const blankNotes = medicineInput.safeParse({ name: 'Paracetamol', dosage: '500 mg', notes: '' });
  expect(blankNotes.data).toEqual({ name: 'Paracetamol', dosage: '500 mg', notes: '' });
});

test('a name that is missing, blank or not text gets the plain message', () => {
  for (const name of [undefined, '', '   ', 42, null]) {
    const result = medicineInput.safeParse({ name, dosage: '500 mg' });
    expect(result.success).toBe(false);
    expect(firstMessage(result)).toBe(NAME_MISSING);
  }
});

test('a dose that is missing, blank or not text gets the plain message', () => {
  for (const dosage of [undefined, '', '   ', 500, null]) {
    const result = medicineInput.safeParse({ name: 'Paracetamol', dosage });
    expect(result.success).toBe(false);
    expect(firstMessage(result)).toBe(DOSE_MISSING);
  }
});

test('the name is 1 to 120 characters after trimming', () => {
  const longest = medicineInput.safeParse({ name: ` ${'a'.repeat(120)} `, dosage: '500 mg' });
  expect(longest.success).toBe(true);
  expect(longest.data.name).toBe('a'.repeat(120));

  const tooLong = medicineInput.safeParse({ name: 'a'.repeat(121), dosage: '500 mg' });
  expect(tooLong.success).toBe(false);
  expect(firstMessage(tooLong)).toBe('Please use 120 characters or fewer for the medicine name.');

  expect(medicineInput.safeParse({ name: 'a', dosage: '500 mg' }).success).toBe(true);
});

test('the dose is 1 to 60 characters after trimming', () => {
  const longest = medicineInput.safeParse({ name: 'Paracetamol', dosage: 'a'.repeat(60) });
  expect(longest.success).toBe(true);

  const tooLong = medicineInput.safeParse({ name: 'Paracetamol', dosage: 'a'.repeat(61) });
  expect(tooLong.success).toBe(false);
  expect(firstMessage(tooLong)).toBe('Please use 60 characters or fewer for the dose.');

  expect(medicineInput.safeParse({ name: 'Paracetamol', dosage: '1' }).success).toBe(true);
});

test('notes are up to 500 characters of text', () => {
  const base = { name: 'Paracetamol', dosage: '500 mg' };
  expect(medicineInput.safeParse({ ...base, notes: 'a'.repeat(500) }).success).toBe(true);

  const tooLong = medicineInput.safeParse({ ...base, notes: 'a'.repeat(501) });
  expect(tooLong.success).toBe(false);
  expect(firstMessage(tooLong)).toBe('Please use 500 characters or fewer for your notes.');

  const notText = medicineInput.safeParse({ ...base, notes: null });
  expect(notText.success).toBe(false);
  expect(firstMessage(notText)).toBe('Please enter your notes as text.');
});

test('an empty body asks for the name first', () => {
  const result = medicineInput.safeParse({});
  expect(result.success).toBe(false);
  expect(firstMessage(result)).toBe(NAME_MISSING);
});
