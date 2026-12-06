import { z } from 'zod';

const STATUS_MISSING = 'Please choose Active or Suspended.';

// FR14 The only account change the admin can make; a role in the body is dropped
export const accountStatusInput = z.object(
  { status: z.enum(['ACTIVE', 'SUSPENDED'], STATUS_MISSING) },
  STATUS_MISSING,
);

// FR15 handleIssues(): an event can only be marked handled
export const eventHandledInput = z.object(
  { handled: z.literal(true, 'Please mark the event as handled.') },
  'Please mark the event as handled.',
);
