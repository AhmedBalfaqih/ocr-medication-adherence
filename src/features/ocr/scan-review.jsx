'use client';

import { Button } from '@/components/ui/button';
import { MedicineForm } from '@/features/medicines/medicine-form';

// FR8 UIR5 The color photo beside the medicine form, so the patient can compare before saving
export function ScanReview({
  photo,
  defaultValues,
  manual,
  saved,
  onSave,
  onScanAgain,
  onTypeInstead,
}) {
  return (
    <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
      {photo && (
        <figure className="flex w-40 shrink-0 flex-col gap-2">
          {/* The same copy that Confirm and save sends, shown from memory */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`data:image/jpeg;base64,${photo}`}
            alt="Your photo of the label"
            className="h-auto w-full rounded-xl border border-border"
          />
          <figcaption className="text-base">Your photo</figcaption>
        </figure>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        {/* One form for both modes, so switching to typing keeps what is in the fields */}
        <MedicineForm
          withDoseTime
          defaultValues={defaultValues}
          submitLabel={manual ? 'Save medicine' : 'Confirm and save'}
          onSubmit={onSave}
          disabled={saved}
          checkDetails={!manual}
        />
        <div className="flex flex-col gap-3">
          {photo && (
            <Button variant="outline" size="lg" onClick={onScanAgain} disabled={saved}>
              Scan again
            </Button>
          )}
          {onTypeInstead && (
            <Button variant="outline" size="lg" onClick={onTypeInstead} disabled={saved}>
              Type it myself
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
