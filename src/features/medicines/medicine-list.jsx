import Link from 'next/link';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowRight01Icon, Medicine02Icon } from '@hugeicons/core-free-icons';

// FR4 DR4 Each medicine shows its name and dose in large, clear type
export function MedicineList({ medicines }) {
  return (
    <ul className="flex flex-col gap-3">
      {medicines.map((medicine) => (
        <li key={medicine.medicineId}>
          <Link
            href={`/medicines/${medicine.medicineId}`}
            className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-card p-4 text-xl outline-hidden hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {/* The icon shows only from sm up, so a long name keeps its width on a phone */}
            <span className="hidden size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground sm:flex">
              <HugeiconsIcon icon={Medicine02Icon} aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="min-w-0 font-bold wrap-break-word">{medicine.name}</span>
              <span className="min-w-0 wrap-break-word">{medicine.dosage}</span>
            </span>
            <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden="true" className="shrink-0" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
