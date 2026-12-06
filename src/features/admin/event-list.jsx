import { HugeiconsIcon } from '@hugeicons/react';
import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  CustomerSupportIcon,
  InformationCircleIcon,
  LockPasswordIcon,
  NotificationOff01Icon,
  UserBlock01Icon,
  UserCheck01Icon,
  UserRemove01Icon,
} from '@hugeicons/core-free-icons';
import { MarkHandledButton } from '@/features/admin/mark-handled-button';

// Every account is in Cairo, the same zone the server uses
const TIME_ZONE = 'Africa/Cairo';

// Each event type shows in words with an icon, never as a code
const EVENT_TYPES = {
  LOGIN_FAILED: { words: 'Login failed', icon: LockPasswordIcon },
  TICK_FAILED: { words: 'Reminder check failed', icon: Alert02Icon },
  PUSH_FAILED: { words: 'Reminder not delivered', icon: NotificationOff01Icon },
  ACCOUNT_SUSPENDED: { words: 'Account suspended', icon: UserBlock01Icon },
  ACCOUNT_ACTIVATED: { words: 'Account activated', icon: UserCheck01Icon },
  ACCOUNT_REMOVED: { words: 'Account removed', icon: UserRemove01Icon },
  PROBLEM_REPORTED: { words: 'Problem reported', icon: CustomerSupportIcon },
};

// A type this list does not know still shows, as it is stored
function describeType(type) {
  return EVENT_TYPES[type] ?? { words: type, icon: InformationCircleIcon };
}

// The date and time of the event, in Cairo
function formatEventTime(createdAt) {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: TIME_ZONE,
  }).format(new Date(createdAt));
}

// FR15 Each system event with its type, message, account email, time and whether it is handled
export function EventList({ events, onHandled }) {
  return (
    <ul className="flex flex-col gap-3">
      {events.map((event) => {
        const type = describeType(event.type);
        return (
          <li
            key={event.eventId}
            className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4"
          >
            <div className="flex flex-col gap-1">
              <p className="flex items-center gap-2 text-xl font-bold">
                <HugeiconsIcon icon={type.icon} aria-hidden="true" className="shrink-0" />
                <span className="min-w-0 wrap-break-word">{type.words}</span>
              </p>
              <p className="wrap-break-word">{event.message}</p>
              {event.email && <p className="wrap-break-word">Account: {event.email}</p>}
              <p>
                <time dateTime={event.createdAt}>{formatEventTime(event.createdAt)}</time>
              </p>
            </div>
            {/* Handled shows as an icon and a word, never by color alone */}
            {event.handled && (
              <p className="flex items-center gap-2">
                <HugeiconsIcon
                  icon={CheckmarkCircle02Icon}
                  aria-hidden="true"
                  className="shrink-0"
                />
                Handled
              </p>
            )}
            {!event.handled && <MarkHandledButton eventId={event.eventId} onHandled={onHandled} />}
          </li>
        );
      })}
    </ul>
  );
}
