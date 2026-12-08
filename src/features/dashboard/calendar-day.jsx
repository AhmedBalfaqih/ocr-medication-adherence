import { HugeiconsIcon } from '@hugeicons/react';
import { dayMark } from '@/features/dashboard/day-mark';
import { dayAndDate, shortWeekday } from '@/features/doses/dose-status';

// FR12 One day of the calendar: the weekday, the number and how a past day went
export function CalendarDay({ day, today, chosen, onChoose }) {
  const mark = dayMark(day, today);
  const isToday = day.date === today;

  // The full day in words, as a screen reader would read "Tue 8" badly
  let label = dayAndDate(day.date);
  if (isToday) label = `Today, ${label}`;
  if (mark) label = `${label}, ${mark.word}`;

  let circle = 'border-border bg-card';
  if (isToday) circle = 'border-primary bg-card';
  if (chosen) circle = 'border-primary bg-primary text-primary-foreground';

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={chosen}
      onClick={onChoose}
      className={`flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring ${chosen ? 'font-bold' : ''}`}
    >
      <span className="text-sm">{shortWeekday(day.date)}</span>
      <span
        className={`flex aspect-square w-full max-w-14 items-center justify-center rounded-full border-2 text-lg ${circle}`}
      >
        {/* "2026-12-08" gives 8 */}
        {Number(day.date.slice(8))}
      </span>
      {/* The same height with or without a sign, so the days stay level */}
      <span className="flex h-5 items-center">
        {mark && (
          <HugeiconsIcon icon={mark.icon} aria-hidden="true" className={`size-5 ${mark.color}`} />
        )}
      </span>
    </button>
  );
}
