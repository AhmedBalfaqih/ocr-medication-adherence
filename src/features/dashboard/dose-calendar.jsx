'use client';

import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, ArrowLeft01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { CalendarDay } from '@/features/dashboard/calendar-day';
import { DayDoses } from '@/features/dashboard/day-doses';
import { ALL_TAKEN, NOT_ALL_TAKEN, dayMark } from '@/features/dashboard/day-mark';
import { api } from '@/lib/api';

// Today is the fourth of the seven days the server sends first
const TODAY_INDEX = 3;

// FR12 UIR3 DIR5 Seven days to choose from, and the doses of the chosen day
export function DoseCalendar({ loadCount }) {
  const [start, setStart] = useState('');
  const [calendar, setCalendar] = useState(null);
  const [chosenIndex, setChosenIndex] = useState(TODAY_INDEX);
  const [loadFailed, setLoadFailed] = useState(false);
  const [tryCount, setTryCount] = useState(0);

  // NIR4 Loads again after each answer and each return; ignore drops an older load that ends late
  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const data = await api(start ? `/calendar?start=${start}` : '/calendar');
        if (ignore) return;
        setCalendar(data);
        setLoadFailed(false);
      } catch {
        if (!ignore) setLoadFailed(true);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [start, loadCount, tryCount]);

  // The count makes it load even when the same week failed just before
  function showWeek(date) {
    setStart(date);
    setLoadFailed(false);
    setTryCount((count) => count + 1);
  }

  // An empty start asks the server for the week around today
  function showThisWeek() {
    showWeek('');
    setChosenIndex(TODAY_INDEX);
  }

  const days = calendar ? calendar.days : [];
  const hasMarks = days.some((day) => dayMark(day, calendar.today) !== null);

  return (
    <section aria-labelledby="calendar-heading" className="flex flex-col gap-4">
      <h2 id="calendar-heading" className="font-heading text-xl font-medium">
        Your doses
      </h2>
      {loadFailed && (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <p role="alert" className="flex items-center gap-2">
            <HugeiconsIcon icon={Alert02Icon} aria-hidden="true" className="shrink-0" />
            We could not load these days. Please try again.
          </p>
          <Button
            variant="secondary"
            size="lg"
            className="sm:self-start"
            onClick={() => showWeek(start)}
          >
            Try again
          </Button>
        </div>
      )}
      {!calendar && !loadFailed && <p>Loading your doses…</p>}
      {calendar && (
        <>
          <div className="grid grid-cols-7 gap-0.5">
            {days.map((day, index) => (
              <CalendarDay
                key={day.date}
                day={day}
                today={calendar.today}
                chosen={index === chosenIndex}
                onChoose={() => setChosenIndex(index)}
              />
            ))}
          </div>
          {hasMarks && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {[ALL_TAKEN, NOT_ALL_TAKEN].map((mark) => (
                <li key={mark.word} className="flex items-center gap-1 text-sm">
                  <HugeiconsIcon
                    icon={mark.icon}
                    aria-hidden="true"
                    className={`size-5 shrink-0 ${mark.color}`}
                  />
                  {mark.word}
                </li>
              ))}
            </ul>
          )}
          {/* Narrow enough for one row on a phone; a very narrow one gets two */}
          <div className="flex flex-wrap justify-between gap-1">
            <Button
              variant="outline"
              size="lg"
              className="px-3"
              onClick={() => showWeek(calendar.earlier)}
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} aria-hidden="true" data-icon="inline-start" />
              Earlier
            </Button>
            <Button variant="outline" size="lg" className="px-3" onClick={showThisWeek}>
              Today
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="px-3"
              onClick={() => showWeek(calendar.later)}
            >
              Later
              <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden="true" data-icon="inline-end" />
            </Button>
          </div>
          <DayDoses day={days[chosenIndex]} today={calendar.today} />
        </>
      )}
    </section>
  );
}
