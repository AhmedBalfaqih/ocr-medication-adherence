'use client';

import { useSearchParams } from 'next/navigation';
import { HugeiconsIcon } from '@hugeicons/react';
import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';

// FR1 UC1 The login screen says the new account is ready, after registering sent the patient here
export function RegisteredNotice() {
  const searchParams = useSearchParams();
  if (searchParams.get('registered') !== '1') return null;

  return (
    <p role="status" className="mb-6 flex items-center gap-2 text-base">
      <HugeiconsIcon icon={CheckmarkCircle02Icon} aria-hidden="true" className="shrink-0" />
      Your account is ready. Please log in.
    </p>
  );
}
