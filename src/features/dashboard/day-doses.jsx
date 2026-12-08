import { HugeiconsIcon } from '@hugeicons/react';
import { DOSE_STATUSES, dayAndDate } from '@/features/doses/dose-status';

// FR12 DR4 Every dose of the chosen day with its time, medicine, dose and status
export function DayDoses({ day, today }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      {/* Read out when another day is chosen */}
      <h3 aria-live="polite" className="font-heading text-lg font-medium">
        {day.date === today && 'Today, '}
        {dayAndDate(day.date)}
      </h3>
      {day.doses.length === 0 && <p>No doses on this day.</p>}
      {day.doses.length > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          {day.doses.map((dose) => {
            const status = DOSE_STATUSES[dose.status];
            return (
              <li key={`${dose.scheduleId} ${dose.time}`} className="flex gap-2 py-3 sm:gap-4">
                <p className="shrink-0 text-lg font-bold">{dose.time}</p>
                <div className="flex min-w-0 flex-col gap-1">
                  {/* This size keeps a long name such as Hydrochlorothiazide whole on a phone */}
                  <p className="text-lg font-bold wrap-break-word">{dose.medicineName}</p>
                  <p className="wrap-break-word">{dose.dosage}</p>
                  {/* Status as an icon plus a word, never color alone */}
                  <p
                    className={`flex items-center gap-2 self-start rounded-lg px-2 ${status.colors}`}
                  >
                    <HugeiconsIcon icon={status.icon} aria-hidden="true" className="shrink-0" />
                    <span className="first-letter:uppercase">{status.word}</span>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
