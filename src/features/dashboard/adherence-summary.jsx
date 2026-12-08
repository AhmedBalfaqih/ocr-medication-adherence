'use client';

import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { ANSWERS } from '@/features/doses/dose-status';

// The words end the sentence about the rate
const PERIODS = [
  { name: 'daily', label: 'Daily', words: 'so far today' },
  { name: 'weekly', label: 'Weekly', words: 'in the last 7 days' },
  { name: 'monthly', label: 'Monthly', words: 'in the last 30 days' },
];

// FR12 UIR3 The three totals, then the rate, for the day, the week or the month
export function AdherenceSummary({ totals }) {
  const [period, setPeriod] = useState(PERIODS[0]);
  // The server sends all three periods, so a press needs no new load
  const { totalTaken, totalMissed, totalSkipped, adherenceRate } = totals[period.name];

  return (
    <section
      aria-labelledby="adherence-heading"
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4"
    >
      <h2 id="adherence-heading" className="font-heading text-xl font-medium">
        Your adherence
      </h2>
      <div role="group" aria-label="Days to count" className="grid grid-cols-3 gap-1">
        {PERIODS.map((choice) => (
          <Button
            key={choice.name}
            variant={choice.name === period.name ? 'default' : 'outline'}
            size="lg"
            className="px-1"
            aria-pressed={choice.name === period.name}
            onClick={() => setPeriod(choice)}
          >
            {choice.label}
          </Button>
        ))}
      </div>
      {/* The same icons as the dose buttons, so each status always looks the same */}
      <dl className="flex flex-col gap-3">
        <div
          className={`flex items-center justify-between gap-3 rounded-xl p-3 ${ANSWERS.TAKEN.colors}`}
        >
          <dt className="flex items-center gap-2 text-lg">
            <HugeiconsIcon icon={ANSWERS.TAKEN.icon} aria-hidden="true" className="shrink-0" />
            Taken
          </dt>
          <dd className="text-3xl font-bold">{totalTaken}</dd>
        </div>
        <div
          className={`flex items-center justify-between gap-3 rounded-xl p-3 ${ANSWERS.MISSED.colors}`}
        >
          <dt className="flex items-center gap-2 text-lg">
            <HugeiconsIcon icon={ANSWERS.MISSED.icon} aria-hidden="true" className="shrink-0" />
            Missed
          </dt>
          <dd className="text-3xl font-bold">{totalMissed}</dd>
        </div>
        <div
          className={`flex items-center justify-between gap-3 rounded-xl p-3 ${ANSWERS.SKIPPED.colors}`}
        >
          <dt className="flex items-center gap-2 text-lg">
            <HugeiconsIcon icon={ANSWERS.SKIPPED.icon} aria-hidden="true" className="shrink-0" />
            Skipped
          </dt>
          <dd className="text-3xl font-bold">{totalSkipped}</dd>
        </div>
      </dl>
      {adherenceRate === null && (
        <p className="text-2xl font-bold">No doses logged {period.words}.</p>
      )}
      {adherenceRate !== null && (
        <>
          <p className="text-3xl font-bold">
            You have taken {adherenceRate}% of your doses {period.words}.
          </p>
          <Progress value={adherenceRate} aria-label={`Doses taken ${period.words}`} />
        </>
      )}
    </section>
  );
}
