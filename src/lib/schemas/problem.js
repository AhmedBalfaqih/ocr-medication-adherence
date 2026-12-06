import { z } from 'zod';

// FR15 §3.2.2 The fixed choices a patient can report; nothing is typed
export const PROBLEMS = {
  REMINDERS: 'Reminders are not arriving',
  SCREEN: 'A screen does not work',
  OTHER: 'Something else',
};

export const problemReportInput = z.object(
  { problem: z.enum(Object.keys(PROBLEMS), 'Please choose a problem.') },
  'Please choose a problem.',
);
