import { HugeiconsIcon } from '@hugeicons/react';
import { Medicine02Icon } from '@hugeicons/core-free-icons';

// The app's icon and name, shown at the top of every screen
export function AppTitle() {
  return (
    <p className="flex items-center gap-3 font-heading text-lg font-medium">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <HugeiconsIcon icon={Medicine02Icon} aria-hidden="true" />
      </span>
      OCR Medication Adherence
    </p>
  );
}
