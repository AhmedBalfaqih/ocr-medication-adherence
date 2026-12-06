import { HugeiconsIcon } from '@hugeicons/react';
import { Progress } from '@/components/ui/progress';
import { ANSWERS } from '@/features/doses/dose-status';

// FR12 UIR3 The three totals, then the rate, all counted from the dose logs
export function AdherenceSummary({ totals }) {
  return (
    <section
      aria-labelledby="adherence-heading"
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4"
    >
      <h2 id="adherence-heading" className="font-heading text-xl font-medium">
        Your adherence
      </h2>
      {/* The same icons as the dose buttons, so each status always looks the same */}
      <dl className="flex flex-col gap-3">
        <div
          className={`flex items-center justify-between gap-3 rounded-xl p-3 ${ANSWERS.TAKEN.colors}`}
        >
          <dt className="flex items-center gap-2 text-lg">
            <HugeiconsIcon icon={ANSWERS.TAKEN.icon} aria-hidden="true" className="shrink-0" />
            Taken
          </dt>
          <dd className="text-3xl font-bold">{totals.totalTaken}</dd>
        </div>
        <div
          className={`flex items-center justify-between gap-3 rounded-xl p-3 ${ANSWERS.MISSED.colors}`}
        >
          <dt className="flex items-center gap-2 text-lg">
            <HugeiconsIcon icon={ANSWERS.MISSED.icon} aria-hidden="true" className="shrink-0" />
            Missed
          </dt>
          <dd className="text-3xl font-bold">{totals.totalMissed}</dd>
        </div>
        <div
          className={`flex items-center justify-between gap-3 rounded-xl p-3 ${ANSWERS.SKIPPED.colors}`}
        >
          <dt className="flex items-center gap-2 text-lg">
            <HugeiconsIcon icon={ANSWERS.SKIPPED.icon} aria-hidden="true" className="shrink-0" />
            Skipped
          </dt>
          <dd className="text-3xl font-bold">{totals.totalSkipped}</dd>
        </div>
      </dl>
      {totals.adherenceRate === null && <p className="text-2xl font-bold">No doses logged yet</p>}
      {totals.adherenceRate !== null && (
        <>
          <p className="text-3xl font-bold">
            You have taken {totals.adherenceRate}% of your doses so far.
          </p>
          <Progress value={totals.adherenceRate} aria-label="Doses taken so far" />
        </>
      )}
    </section>
  );
}
