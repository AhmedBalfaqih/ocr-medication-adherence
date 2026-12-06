'use client';

import { Controller } from 'react-hook-form';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  CHOSEN_DAYS,
  DAY_NAMES,
  EVERY_DAY,
  daysFromFrequency,
  frequencyChoice,
  frequencyFromDays,
} from '@/features/schedules/frequency';

// FR9 UIR2 DR2 How often, shared by the medicine form and the dose time form
export function FrequencyField({ control }) {
  return (
    <Controller
      name="frequency"
      control={control}
      render={({ field, fieldState }) => {
        const choice = frequencyChoice(field.value);
        const days = daysFromFrequency(field.value);
        // Nothing picked marks the two choices; no day ticked marks the days
        const choiceMissing = fieldState.invalid && choice !== CHOSEN_DAYS;
        const daysMissing = fieldState.invalid && choice === CHOSEN_DAYS;

        // On chosen days starts with no day ticked, so the patient picks each one
        function handleChoiceChange(nextChoice) {
          field.onChange(nextChoice === EVERY_DAY ? EVERY_DAY : '');
        }

        function handleDayChange(day, checked) {
          if (checked) {
            field.onChange(frequencyFromDays([...days, day]));
            return;
          }
          field.onChange(frequencyFromDays(days.filter((chosen) => chosen !== day)));
        }

        return (
          <>
            <FieldSet>
              <FieldLegend id="frequency-legend">How often</FieldLegend>
              <RadioGroup
                name={field.name}
                value={choice}
                onValueChange={handleChoiceChange}
                aria-labelledby="frequency-legend"
              >
                <FieldLabel htmlFor="frequency-every-day">
                  <Field orientation="horizontal" data-invalid={choiceMissing}>
                    <RadioGroupItem
                      value={EVERY_DAY}
                      id="frequency-every-day"
                      aria-invalid={choiceMissing}
                    />
                    Every day
                  </Field>
                </FieldLabel>
                <FieldLabel htmlFor="frequency-chosen-days">
                  <Field orientation="horizontal" data-invalid={choiceMissing}>
                    <RadioGroupItem
                      value={CHOSEN_DAYS}
                      id="frequency-chosen-days"
                      aria-invalid={choiceMissing}
                    />
                    On chosen days
                  </Field>
                </FieldLabel>
              </RadioGroup>
              {choiceMissing && <FieldError errors={[fieldState.error]} />}
            </FieldSet>
            {choice === CHOSEN_DAYS && (
              <FieldSet>
                <FieldLegend>Which days</FieldLegend>
                <FieldGroup data-slot="checkbox-group">
                  {DAY_NAMES.map((dayName, day) => (
                    <FieldLabel key={dayName} htmlFor={`frequency-day-${day}`}>
                      <Field orientation="horizontal" data-invalid={daysMissing}>
                        <Checkbox
                          id={`frequency-day-${day}`}
                          checked={days.includes(day)}
                          onCheckedChange={(checked) => handleDayChange(day, checked)}
                          aria-invalid={daysMissing}
                        />
                        {dayName}
                      </Field>
                    </FieldLabel>
                  ))}
                </FieldGroup>
                {daysMissing && <FieldError errors={[fieldState.error]} />}
              </FieldSet>
            )}
          </>
        );
      }}
    />
  );
}
