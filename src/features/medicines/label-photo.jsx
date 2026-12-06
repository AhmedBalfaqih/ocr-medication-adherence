'use client';

import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ImageNotFound01Icon } from '@hugeicons/core-free-icons';

// §3.10.4 The stored label photo, which the API sends to its own patient only
export function LabelPhoto({ medicineId }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <p className="flex items-center gap-2 text-base">
        <HugeiconsIcon icon={ImageNotFound01Icon} aria-hidden="true" className="shrink-0" />
        We could not show the photo of the label.
      </p>
    );
  }

  return (
    <figure className="flex w-40 flex-col gap-2">
      {/* A plain img, as next/image is outside the plain subset of Next.js the app uses */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/medicines/${medicineId}/photo`}
        alt="Your photo of the label"
        onError={() => setFailed(true)}
        className="h-auto w-full rounded-xl border border-border"
      />
      <figcaption className="text-base">Photo of the label</figcaption>
    </figure>
  );
}
