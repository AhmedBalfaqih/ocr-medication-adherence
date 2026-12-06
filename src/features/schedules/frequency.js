// FR9 UIR2 Figure 5 Schedule.frequency is "DAILY", or the chosen days such as "1,3"

// 0 is Sunday, as in the database
export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

// The two answers to How often; nothing is picked until the patient picks one (DR2)
export const EVERY_DAY = 'DAILY';
export const CHOSEN_DAYS = 'DAYS';

// null is no choice yet; an empty string is On chosen days before a day is ticked
export function frequencyChoice(frequency) {
  if (frequency === null || frequency === undefined) return '';
  if (frequency === EVERY_DAY) return EVERY_DAY;
  return CHOSEN_DAYS;
}

// "1,3" gives [1, 3]; "DAILY", an empty string and null give no days
export function daysFromFrequency(frequency) {
  if (!frequency || frequency === EVERY_DAY) return [];
  const days = [];
  for (const part of frequency.split(',')) {
    days.push(Number(part));
  }
  return days;
}

// The days in order from Sunday, as the server keeps them
export function frequencyFromDays(days) {
  const daysInOrder = [];
  for (let day = 0; day < DAY_NAMES.length; day += 1) {
    if (days.includes(day)) daysInOrder.push(day);
  }
  return daysInOrder.join(',');
}

// DR4 How often in plain words, such as "On Monday and Wednesday"
export function describeFrequency(frequency) {
  if (frequency === EVERY_DAY) return 'Every day';
  const names = [];
  for (const day of daysFromFrequency(frequency)) {
    names.push(DAY_NAMES[day]);
  }

  // A comma between the days, and "and" before the last one
  let words = '';
  for (let index = 0; index < names.length; index += 1) {
    const isFirst = index === 0;
    const isLast = index === names.length - 1;
    if (!isFirst && isLast) words += ' and ';
    if (!isFirst && !isLast) words += ', ';
    words += names[index];
  }
  return `On ${words}`;
}
