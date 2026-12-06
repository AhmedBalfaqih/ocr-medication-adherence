import { expect, test } from 'vitest';
import {
  CHOSEN_DAYS,
  EVERY_DAY,
  daysFromFrequency,
  describeFrequency,
  frequencyChoice,
  frequencyFromDays,
} from '@/features/schedules/frequency';
import { frequency } from '@/lib/schemas/schedule';

// FR9 UIR2 How often is held in the form as the same text the API takes

test('the choice shown follows the frequency text', () => {
  expect(frequencyChoice(null)).toBe('');
  expect(frequencyChoice(undefined)).toBe('');
  expect(frequencyChoice('DAILY')).toBe(EVERY_DAY);
  expect(frequencyChoice('1,3')).toBe(CHOSEN_DAYS);
  // On chosen days stays picked before the first day is ticked
  expect(frequencyChoice('')).toBe(CHOSEN_DAYS);
});

test('the ticked days come from the frequency text', () => {
  expect(daysFromFrequency('1,3')).toEqual([1, 3]);
  expect(daysFromFrequency('0,6')).toEqual([0, 6]);
  for (const value of ['DAILY', '', null]) {
    expect(daysFromFrequency(value)).toEqual([]);
  }
});

test('ticked days become the frequency text in order from Sunday', () => {
  expect(frequencyFromDays([3, 1])).toBe('1,3');
  expect(frequencyFromDays([6, 0, 2])).toBe('0,2,6');
  expect(frequencyFromDays([])).toBe('');
});

test('a ticked list keeps its order after a day is added or removed', () => {
  const days = daysFromFrequency('1,5');
  expect(frequencyFromDays([...days, 3])).toBe('1,3,5');
  expect(frequencyFromDays(days.filter((day) => day !== 1))).toBe('5');
});

test('the form text passes the schema, and the missing cases get their own message', () => {
  expect(frequency.parse('DAILY')).toBe('DAILY');
  expect(frequency.parse(frequencyFromDays([3, 1]))).toBe('1,3');
  expect(frequency.safeParse(null).error.issues[0].message).toBe('Please choose how often.');
  expect(frequency.safeParse('').error.issues[0].message).toBe('Please choose at least one day.');
});

test('DR4 how often reads in plain words', () => {
  expect(describeFrequency('DAILY')).toBe('Every day');
  expect(describeFrequency('3')).toBe('On Wednesday');
  expect(describeFrequency('1,3')).toBe('On Monday and Wednesday');
  expect(describeFrequency('0,2,6')).toBe('On Sunday, Tuesday and Saturday');
});
