'use client';

import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, CheckmarkCircle02Icon, SentIcon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { api } from '@/lib/api';
import { PROBLEMS, problemReportInput } from '@/lib/schemas/problem';

// FR15 §3.2.2 A patient reports a problem by picking one fixed choice; nothing is typed
export function ReportProblem() {
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const form = useForm({
    resolver: zodResolver(problemReportInput),
    // Nothing is picked until the patient picks it
    defaultValues: { problem: null },
  });

  async function handleSend(values) {
    setError('');
    try {
      await api('/problem-reports', { method: 'POST', body: values });
    } catch (sendError) {
      setError(sendError.message);
      return;
    }
    setSent(true);
  }

  return (
    <section aria-labelledby="report-problem-heading" className="flex flex-col gap-4">
      <h2 id="report-problem-heading" className="font-heading text-xl font-medium">
        Report a problem
      </h2>
      {sent && (
        <p role="status" className="flex items-center gap-2">
          <HugeiconsIcon icon={CheckmarkCircle02Icon} aria-hidden="true" className="shrink-0" />
          Thank you. Your report was sent.
        </p>
      )}
      {!sent && (
        // Only a press on the button sends the report
        <form onSubmit={(event) => event.preventDefault()} noValidate>
          <FieldGroup>
            <Controller
              name="problem"
              control={form.control}
              render={({ field, fieldState }) => (
                <FieldSet>
                  <FieldLegend id="problem-legend">What is the problem?</FieldLegend>
                  <RadioGroup
                    name={field.name}
                    value={field.value ?? ''}
                    onValueChange={field.onChange}
                    aria-labelledby="problem-legend"
                  >
                    {Object.entries(PROBLEMS).map(([problem, words]) => (
                      <FieldLabel key={problem} htmlFor={`problem-${problem}`}>
                        <Field orientation="horizontal" data-invalid={fieldState.invalid}>
                          <RadioGroupItem
                            value={problem}
                            id={`problem-${problem}`}
                            aria-invalid={fieldState.invalid}
                          />
                          {words}
                        </Field>
                      </FieldLabel>
                    ))}
                  </RadioGroup>
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </FieldSet>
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
              variant="outline"
              size="lg"
              className="sm:self-start"
              onClick={form.handleSubmit(handleSend)}
              disabled={form.formState.isSubmitting}
            >
              <HugeiconsIcon icon={SentIcon} aria-hidden="true" data-icon="inline-start" />
              Send report
            </Button>
          </FieldGroup>
        </form>
      )}
    </section>
  );
}
