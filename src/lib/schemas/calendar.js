import { z } from 'zod';

const DATE_NOT_VALID = 'Please choose a valid date.';

// ISO dates sort as text; years far away would be no use and could break the date columns
function isNearDate(date) {
  return date >= '2000-01-01' && date <= '2100-12-31';
}

// FR12 The first of the seven days to show; left out, the calendar shows this week
export const calendarInput = z.object({
  start: z.iso.date(DATE_NOT_VALID).refine(isNearDate, DATE_NOT_VALID).optional(),
});
