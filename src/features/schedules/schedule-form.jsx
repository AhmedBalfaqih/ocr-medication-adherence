'use client';

import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { FrequencyField } from '@/features/schedules/frequency-field';
import { TimesField } from '@/features/schedules/times-field';
import { scheduleCreateInput, scheduleUpdateInput } from '@/lib/schemas/schedule';

// FR9 UC5 DR2 Dose times for one medicine, saved exactly as the patient chose them
export function ScheduleForm({
  defaultValues,
  submitLabel,
  onSubmit,
  disabled = false,
  singleTime = false,
}) {
  const [error, setError] = useState('');
  const form = useForm({
    // Adding takes a list of times; changing takes one time, as the API does
    resolver: zodResolver(singleTime ? scheduleUpdateInput : scheduleCreateInput),
    defaultValues,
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
    // Only a press on the button saves, so Enter never saves a half chosen time
    <form onSubmit={(event) => event.preventDefault()} noValidate>
      <FieldGroup>
        {singleTime && (
          <Controller
            name="time"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="schedule-time">Time</FieldLabel>
                <Input
                  {...field}
                  id="schedule-time"
                  type="time"
                  aria-invalid={fieldState.invalid}
                />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
        )}
        {!singleTime && <TimesField control={form.control} />}
        <FrequencyField control={form.control} />
        <Controller
          name="startDate"
          control={form.control}
          // A new start date can fix or break the end date check, so it runs again
          rules={{ deps: ['endDate'] }}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="schedule-start-date">Start date</FieldLabel>
              <Input
                {...field}
                id="schedule-start-date"
                type="date"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="endDate"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="schedule-end-date">End date (optional)</FieldLabel>
              <Input
                {...field}
                id="schedule-end-date"
                type="date"
                aria-describedby="schedule-end-date-hint"
                aria-invalid={fieldState.invalid}
              />
              <FieldDescription id="schedule-end-date-hint">
                Leave this empty if there is no end date.
              </FieldDescription>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        {error && (
          <p role="alert" className="flex items-center gap-2 text-base">
            <HugeiconsIcon icon={Alert02Icon} aria-hidden="true" className="shrink-0" />
            {error}
          </p>
        )}
        <Button
          type="button"
          size="lg"
          onClick={form.handleSubmit(handleSave)}
          disabled={form.formState.isSubmitting || disabled}
        >
          {submitLabel}
        </Button>
      </FieldGroup>
    </form>
  );
}
