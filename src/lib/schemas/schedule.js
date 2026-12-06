import { z } from 'zod';

const MEDICINE_MISSING = 'Please choose a medicine.';
const TIME_MISSING = 'Please choose a time.';
const FREQUENCY_MISSING = 'Please choose how often.';
const DAYS_MISSING = 'Please choose at least one day.';
const FREQUENCY_NOT_VALID = 'Please choose every day, or days from Sunday to Saturday.';
const START_MISSING = 'Please choose a start date.';
const END_NOT_VALID = 'Please choose an end date, or leave it empty.';
const END_BEFORE_START = 'The end date cannot be before the start date.';

// "HH:mm" on the 24 hour clock, 00:00 to 23:59
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
// Day numbers from 0 (Sunday) to 6 (Saturday), separated by commas
const DAYS_PATTERN = /^[0-6](,[0-6])*$/;

// A Set keeps each value once, so a shorter Set means a value was repeated
function isUnique(values) {
  return new Set(values).size === values.length;
}

// "DAILY", or each chosen day once
function isFrequency(value) {
  if (value === 'DAILY') return true;
  return DAYS_PATTERN.test(value) && isUnique(value.split(','));
}

// Days are kept in order, so "3,1" and "1,3" are the same rule
function sortDays(value) {
  if (value === 'DAILY') return value;
  // Each day is one digit, so sorting them as text puts them in order
  const days = value.split(',');
  days.sort();
  return days.join(',');
}

// A positive Postgres integer id, so a huge number never reaches the database
const medicineId = z.int32(MEDICINE_MISSING).positive(MEDICINE_MISSING);

export const time = z.string(TIME_MISSING).regex(TIME_PATTERN, TIME_MISSING);

// Figure 5 Schedule.frequency: "DAILY", or the chosen days such as "1,3" (Sunday is 0)
export const frequency = z
  .string(FREQUENCY_MISSING)
  .min(1, DAYS_MISSING)
  .refine(isFrequency, FREQUENCY_NOT_VALID)
  .transform(sortDays);

// "Twice a day" is two times, and each time becomes its own schedule row
const times = z
  .array(time, TIME_MISSING)
  .min(1, TIME_MISSING)
  .max(6, 'Please choose 6 times or fewer.')
  .refine(isUnique, 'Please choose each time only once.');

const startDate = z.iso.date(START_MISSING);

// An empty string means the schedule has no end date
const endDate = z.union([z.literal(''), z.iso.date(END_NOT_VALID)], END_NOT_VALID).optional();

// ISO dates sort as text, so a plain comparison is enough
function endsOnOrAfterStart(schedule) {
  return !schedule.endDate || schedule.endDate >= schedule.startDate;
}

// FR9 UC5 Create schedules for one medicine, one row per time
export const scheduleCreateInput = z
  .object({ medicineId, times, frequency, startDate, endDate })
  .refine(endsOnOrAfterStart, { error: END_BEFORE_START, path: ['endDate'] });

// FR9 Edit one schedule; it stays with its medicine
export const scheduleUpdateInput = z
  .object({ time, frequency, startDate, endDate })
  .refine(endsOnOrAfterStart, { error: END_BEFORE_START, path: ['endDate'] });
