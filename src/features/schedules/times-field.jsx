'use client';

import { Controller } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

// The same limit as the schema
const MAX_TIMES = 6;

// FR9 UC5 DR2 One or more dose times, each picked by the patient
export function TimesField({ control }) {
  return (
    <Controller
      name="times"
      control={control}
      render={({ field, fieldState }) => {
        const times = field.value;
        const isFull = times.length >= MAX_TIMES;

        function changeTime(index, newTime) {
          const newTimes = [...times];
          newTimes[index] = newTime;
          field.onChange(newTimes);
        }

        function removeTime(index) {
          const newTimes = times.filter((time, position) => position !== index);
          field.onChange(newTimes);
        }

        function addTime() {
          field.onChange([...times, '']);
        }

        return (
          <FieldGroup>
            {times.map((time, index) => {
              // A wrong time has its own error; a problem with the whole list does not
              const timeError = fieldState.error?.[index];
              const label = times.length === 1 ? 'Time' : `Time ${index + 1}`;
              return (
                <Field key={index} data-invalid={Boolean(timeError)}>
                  <FieldLabel htmlFor={`schedule-time-${index}`}>{label}</FieldLabel>
                  <div className="flex items-center gap-2">
                    <Input
                      ref={index === 0 ? field.ref : undefined}
                      id={`schedule-time-${index}`}
                      type="time"
                      value={time}
                      onChange={(event) => changeTime(index, event.target.value)}
                      onBlur={field.onBlur}
                      aria-invalid={Boolean(timeError)}
                    />
                    {index > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        aria-label={`Remove time ${index + 1}`}
                        onClick={() => removeTime(index)}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                  {timeError && <FieldError errors={[timeError]} />}
                </Field>
              );
            })}
            {fieldState.error?.message && <FieldError errors={[fieldState.error]} />}
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="self-start"
              onClick={addTime}
              disabled={isFull}
            >
              Add another time
            </Button>
            {isFull && <p>You can add up to {MAX_TIMES} times at once.</p>}
          </FieldGroup>
        );
      }}
    />
  );
}
