import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Notification03Icon,
  SkipForwardIcon,
} from '@hugeicons/core-free-icons';

// Each answer has a word and an icon, so the status never shows by color alone
export const ANSWERS = {
  TAKEN: { word: 'taken', icon: CheckmarkCircle02Icon, colors: 'bg-green-50 text-green-800' },
  SKIPPED: { word: 'skipped', icon: SkipForwardIcon, colors: 'bg-amber-50 text-amber-800' },
  MISSED: { word: 'missed', icon: CancelCircleIcon, colors: 'bg-red-50 text-red-800' },
};

// The calendar also shows doses with no answer yet
export const DOSE_STATUSES = {
  ...ANSWERS,
  DUE: {
    word: 'not answered yet',
    icon: Notification03Icon,
    colors: 'bg-primary text-primary-foreground',
  },
  UPCOMING: {
    word: 'upcoming',
    icon: Clock01Icon,
    colors: 'bg-secondary text-secondary-foreground',
  },
};

// The API sends a plain "YYYY-MM-DD" date; read in UTC so the day never moves
function formatDate(date, options) {
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(date));
}

// "Tuesday 8 December"
export function dayAndDate(date) {
  return formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
}

// "Tue"
export function shortWeekday(date) {
  return formatDate(date, { weekday: 'short' });
}

// DR4 An older dose shows its day, so it is never mistaken for today's
export function describeDoseDay(date, today) {
  if (date === today) return 'Today';
  return dayAndDate(date);
}
