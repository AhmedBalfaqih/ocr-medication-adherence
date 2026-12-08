import { expect, test } from 'vitest';
import { ALL_TAKEN, NOT_ALL_TAKEN, dayMark } from '@/features/dashboard/day-mark';

// FR12 UIR3 The small sign under a past day of the calendar
const TODAY = '2026-12-08';

function dayWith(date, ...statuses) {
  return { date, doses: statuses.map((status) => ({ status })) };
}

test('a past day with every dose taken gets the check', () => {
  expect(dayMark(dayWith('2026-12-07', 'TAKEN'), TODAY)).toBe(ALL_TAKEN);
  expect(dayMark(dayWith('2026-11-30', 'TAKEN', 'TAKEN'), TODAY)).toBe(ALL_TAKEN);
});

test('a past day with a missed or skipped dose gets the warning sign', () => {
  expect(dayMark(dayWith('2026-12-07', 'TAKEN', 'MISSED'), TODAY)).toBe(NOT_ALL_TAKEN);
  expect(dayMark(dayWith('2026-12-07', 'SKIPPED', 'TAKEN'), TODAY)).toBe(NOT_ALL_TAKEN);
  expect(dayMark(dayWith('2026-12-07', 'MISSED', 'DUE'), TODAY)).toBe(NOT_ALL_TAKEN);
});

test('a past day that can still become all taken has no sign yet', () => {
  expect(dayMark(dayWith('2026-12-05', 'TAKEN', 'DUE'), TODAY)).toBeNull();
});

test('a day with no doses, today and the days ahead have no sign', () => {
  expect(dayMark(dayWith('2026-12-06'), TODAY)).toBeNull();
  expect(dayMark(dayWith('2026-12-08', 'TAKEN'), TODAY)).toBeNull();
  expect(dayMark(dayWith('2026-12-08', 'MISSED'), TODAY)).toBeNull();
  expect(dayMark(dayWith('2026-12-09', 'UPCOMING'), TODAY)).toBeNull();
});
