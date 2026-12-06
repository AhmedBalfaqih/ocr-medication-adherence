import { expect, test } from 'vitest';
import { frequency, scheduleCreateInput, scheduleUpdateInput, time } from '@/lib/schemas/schedule';

const TIME_MISSING = 'Please choose a time.';
const FREQUENCY_MISSING = 'Please choose how often.';
const DAYS_MISSING = 'Please choose at least one day.';
const FREQUENCY_NOT_VALID = 'Please choose every day, or days from Sunday to Saturday.';
const START_MISSING = 'Please choose a start date.';
const END_NOT_VALID = 'Please choose an end date, or leave it empty.';
const END_BEFORE_START = 'The end date cannot be before the start date.';

const NEW_SCHEDULE = {
  medicineId: 3,
  times: ['08:00'],
  frequency: 'DAILY',
  startDate: '2026-11-01',
};
const EDITED_SCHEDULE = { time: '08:00', frequency: 'DAILY', startDate: '2026-11-01' };

function firstIssue(result) {
  const issue = result.error.issues[0];
  return { path: issue.path.join('.'), message: issue.message };
}

function createMessage(fields) {
  const result = scheduleCreateInput.safeParse({ ...NEW_SCHEDULE, ...fields });
  expect(result.success).toBe(false);
  return firstIssue(result).message;
}

function updateMessage(fields) {
  const result = scheduleUpdateInput.safeParse({ ...EDITED_SCHEDULE, ...fields });
  expect(result.success).toBe(false);
  return firstIssue(result).message;
}

test('a new daily schedule keeps DAILY and unknown fields are left out', () => {
  const result = scheduleCreateInput.safeParse({
    ...NEW_SCHEDULE,
    times: ['08:00', '20:00'],
    endDate: '2026-11-30',
    daysOfWeek: [1, 3],
    userId: 9,
    scheduleId: 5,
  });
  expect(result.success).toBe(true);
  expect(result.data).toEqual({
    medicineId: 3,
    times: ['08:00', '20:00'],
    frequency: 'DAILY',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
  });
});

test('Figure 5 chosen days are kept as day numbers in order, so "3,1" and "1,3" are one rule', () => {
  const cases = [
    ['3,1', '1,3'],
    ['1,3', '1,3'],
    ['6,0,3', '0,3,6'],
    ['0', '0'],
    ['6,5,4,3,2,1,0', '0,1,2,3,4,5,6'],
  ];
  for (const [given, stored] of cases) {
    const result = scheduleCreateInput.safeParse({ ...NEW_SCHEDULE, frequency: given });
    expect(result.success).toBe(true);
    expect(result.data.frequency).toBe(stored);
  }
});

test('UC5 a missing or badly formed time asks for a time', () => {
  for (const times of [undefined, [], ['8:00'], ['24:00'], ['08:60'], ['8am'], [800], '08:00']) {
    expect(createMessage({ times })).toBe(TIME_MISSING);
  }
});

test('times run from 00:00 to 23:59, up to 6 of them, each once', () => {
  const edges = scheduleCreateInput.safeParse({ ...NEW_SCHEDULE, times: ['00:00', '23:59'] });
  expect(edges.success).toBe(true);

  const six = ['06:00', '09:00', '12:00', '15:00', '18:00', '21:00'];
  expect(scheduleCreateInput.safeParse({ ...NEW_SCHEDULE, times: six }).success).toBe(true);
  expect(createMessage({ times: [...six, '23:00'] })).toBe('Please choose 6 times or fewer.');

  expect(createMessage({ times: ['08:00', '08:00'] })).toBe('Please choose each time only once.');
});

test('UC5 a missing frequency asks how often', () => {
  for (const value of [undefined, null, 5, ['DAILY']]) {
    expect(createMessage({ frequency: value })).toBe(FREQUENCY_MISSING);
  }
});

test('UC5 on chosen days with no day chosen asks for at least one day', () => {
  expect(createMessage({ frequency: '' })).toBe(DAYS_MISSING);
  expect(updateMessage({ frequency: '' })).toBe(DAYS_MISSING);
});

test('an unknown frequency, or a day outside Sunday (0) to Saturday (6), is refused', () => {
  const values = [
    'WEEKLY',
    'daily',
    'SPECIFIC_DAYS',
    '7',
    '-1',
    '1.5',
    '1,1',
    '1,,3',
    ' 1',
    '1,',
    '1 3',
  ];
  for (const value of values) {
    expect(createMessage({ frequency: value })).toBe(FREQUENCY_NOT_VALID);
  }
});

test('UC5 a missing time and frequency asks for the time first', () => {
  const result = scheduleCreateInput.safeParse({ medicineId: 3, startDate: '2026-11-01' });
  expect(result.success).toBe(false);
  expect(result.error.issues.map((issue) => issue.message)).toEqual([
    TIME_MISSING,
    FREQUENCY_MISSING,
  ]);
});

test('the medicine must be a whole positive number that fits the database', () => {
  for (const medicineId of [undefined, null, 0, -1, 1.5, '3', 2147483648]) {
    expect(createMessage({ medicineId })).toBe('Please choose a medicine.');
  }
  expect(scheduleCreateInput.safeParse({ ...NEW_SCHEDULE, medicineId: 2147483647 }).success).toBe(
    true,
  );
});

test('the start date must be a real calendar date', () => {
  for (const startDate of [undefined, '', '01/11/2026', '2026-02-30', '2026-13-01']) {
    expect(createMessage({ startDate })).toBe(START_MISSING);
  }
  const leapDay = scheduleCreateInput.safeParse({ ...NEW_SCHEDULE, startDate: '2028-02-29' });
  expect(leapDay.success).toBe(true);
});

test('the end date may be empty or missing, but not null or a bad date', () => {
  const empty = scheduleCreateInput.safeParse({ ...NEW_SCHEDULE, endDate: '' });
  expect(empty.success).toBe(true);
  expect(empty.data.endDate).toBe('');

  const missing = scheduleCreateInput.safeParse(NEW_SCHEDULE);
  expect(missing.success).toBe(true);
  expect(missing.data.endDate).toBeUndefined();

  for (const endDate of [null, '2026-13-01', '30/11/2026']) {
    expect(createMessage({ endDate })).toBe(END_NOT_VALID);
  }
});

test('UC5 the end date cannot be before the start date', () => {
  const result = scheduleCreateInput.safeParse({ ...NEW_SCHEDULE, endDate: '2026-10-31' });
  expect(result.success).toBe(false);
  expect(firstIssue(result)).toEqual({ path: 'endDate', message: END_BEFORE_START });

  const sameDay = scheduleCreateInput.safeParse({ ...NEW_SCHEDULE, endDate: '2026-11-01' });
  expect(sameDay.success).toBe(true);
});

test('an edited schedule has one time and no medicine', () => {
  const result = scheduleUpdateInput.safeParse({
    ...EDITED_SCHEDULE,
    frequency: '2',
    endDate: '',
    medicineId: 4,
    times: ['09:00'],
  });
  expect(result.success).toBe(true);
  expect(result.data).toEqual({
    time: '08:00',
    frequency: '2',
    startDate: '2026-11-01',
    endDate: '',
  });
});

test('UC5 an edit keeps the same plain messages', () => {
  for (const value of [undefined, '', '8:00', '24:00']) {
    expect(updateMessage({ time: value })).toBe(TIME_MISSING);
  }
  expect(updateMessage({ frequency: undefined })).toBe(FREQUENCY_MISSING);
  expect(updateMessage({ frequency: '7' })).toBe(FREQUENCY_NOT_VALID);
  expect(updateMessage({ startDate: '2026-02-29' })).toBe(START_MISSING);
  expect(updateMessage({ endDate: null })).toBe(END_NOT_VALID);
  expect(updateMessage({ endDate: '2026-10-31' })).toBe(END_BEFORE_START);
});

test('an empty body asks for the medicine first, then the time', () => {
  const created = scheduleCreateInput.safeParse({});
  expect(created.success).toBe(false);
  expect(firstIssue(created).message).toBe('Please choose a medicine.');

  const edited = scheduleUpdateInput.safeParse({});
  expect(edited.success).toBe(false);
  expect(firstIssue(edited).message).toBe(TIME_MISSING);
});

test('the shared time and frequency fields work on their own for the medicine form', () => {
  expect(time.safeParse('07:45').data).toBe('07:45');
  expect(time.safeParse('7:45').success).toBe(false);
  expect(frequency.safeParse('DAILY').data).toBe('DAILY');
  expect(frequency.safeParse('5,1').data).toBe('1,5');
  expect(frequency.safeParse('8').success).toBe(false);
});
