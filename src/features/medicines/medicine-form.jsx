'use client';

import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, ViewIcon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { DR6Notice } from '@/features/medicines/dr6-notice';
import { FrequencyField } from '@/features/schedules/frequency-field';
import { medicineCreateInput, medicineInput } from '@/lib/schemas/medicine';

const EMPTY_MEDICINE = { name: '', dosage: '', notes: '' };
// DR2 How often and the time are never guessed; the patient picks both
const EMPTY_DOSE_TIME = { frequency: null, time: '' };

// FR5 FR8 UIR2 UIR5 One medicine form for typed details and for details read from a label
export function MedicineForm({
  defaultValues = EMPTY_MEDICINE,
  submitLabel,
  onSubmit,
  onCancel = null,
  disabled = false,
  withDoseTime = false,
  checkDetails = false,
}) {
  const [error, setError] = useState('');
  const form = useForm({
    // UIR2 a new medicine comes with its first dose time; an edit changes the details only
    resolver: zodResolver(withDoseTime ? medicineCreateInput : medicineInput),
    defaultValues: withDoseTime ? { ...EMPTY_DOSE_TIME, ...defaultValues } : defaultValues,
  });

  async function handleSave(values) {
    setError('');
    try {
      await onSubmit(values);
    } catch (saveError) {
      setError(saveError.message);
    }
  }

  return (
    // Only a press on the button saves; Enter in a field never does (CIR5)
    <form onSubmit={(event) => event.preventDefault()} noValidate>
      <FieldGroup>
        {/* CIR4 NFR10 OCR output is never assumed correct, so every detail read is checked */}
        {checkDetails && (
          <p className="flex items-start gap-2 text-base">
            <HugeiconsIcon icon={ViewIcon} aria-hidden="true" className="mt-0.5 shrink-0" />
            Check these details against the label before you save.
          </p>
        )}
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="medicine-name">Name</FieldLabel>
              <Input
                {...field}
                id="medicine-name"
                autoComplete="off"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="dosage"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="medicine-dosage">Dose</FieldLabel>
              <Input
                {...field}
                id="medicine-dosage"
                autoComplete="off"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        {withDoseTime && <FrequencyField control={form.control} />}
        {withDoseTime && (
          <Controller
            name="time"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="medicine-time">Time</FieldLabel>
                <Input
                  {...field}
                  id="medicine-time"
                  type="time"
                  aria-describedby="medicine-time-hint"
                  aria-invalid={fieldState.invalid}
                />
                <FieldDescription id="medicine-time-hint">
                  You can add more dose times later on the medicine&apos;s page.
                </FieldDescription>
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
        )}
        <Controller
          name="notes"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="medicine-notes">Notes (optional)</FieldLabel>
              <Textarea {...field} id="medicine-notes" aria-invalid={fieldState.invalid} />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <DR6Notice />
        {error && (
          <p role="alert" className="flex items-center gap-2 text-base">
            <HugeiconsIcon icon={Alert02Icon} aria-hidden="true" className="shrink-0" />
            {error}
          </p>
        )}
        <div className="flex flex-col gap-3">
          <Button
            type="button"
            size="lg"
            onClick={form.handleSubmit(handleSave)}
            disabled={form.formState.isSubmitting || disabled}
          >
            {submitLabel}
          </Button>
          {/* UIR4 Cancel leaves the details as they were */}
          {onCancel && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={onCancel}
              disabled={form.formState.isSubmitting}
            >
              Cancel
            </Button>
          )}
        </div>
      </FieldGroup>
    </form>
  );
}
