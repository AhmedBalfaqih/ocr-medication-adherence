import { z } from 'zod';
import { frequency, time } from '@/lib/schemas/schedule';

const NOT_CONFIRMED = 'Please confirm the scanned details before saving.';
const NO_TEXT = 'We could not read any text on this label.';
const PHOTO_NOT_VALID = 'The label photo could not be used. Please scan the label again.';
// The bucket takes files up to 1 MB, which is 1,398,104 characters of base64
const PHOTO_MAX_LENGTH = 1398104;

const name = z
  .string('Please enter the medicine name.')
  .trim()
  .min(1, 'Please enter the medicine name.')
  .max(120, 'Please use 120 characters or fewer for the medicine name.');

const dosage = z
  .string('Please enter the dose, for example 500 mg.')
  .trim()
  .min(1, 'Please enter the dose, for example 500 mg.')
  .max(60, 'Please use 60 characters or fewer for the dose.');

// An empty string means the patient left the notes blank
const notes = z
  .string('Please enter your notes as text.')
  .trim()
  .max(500, 'Please use 500 characters or fewer for your notes.')
  .optional();

export const extractedText = z
  .string(NO_TEXT)
  .trim()
  .min(1, NO_TEXT)
  .max(5000, 'This label has too much text. Please type the details instead.');

// A JPEG always starts with the bytes FF D8 FF, which is "/9j/" in base64
const photo = z
  .base64(PHOTO_NOT_VALID)
  .max(PHOTO_MAX_LENGTH, PHOTO_NOT_VALID)
  .refine((value) => value.startsWith('/9j/'), PHOTO_NOT_VALID);

// FR4 DR7 Edit a medicine's own details; its dose times are changed one by one (UC5)
export const medicineInput = z.object({ name, dosage, notes });

// FR5 UIR2 Add a medicine with its first dose time, as the form asks for both
export const medicineCreateInput = z.object({ name, dosage, notes, frequency, time });

// FR8 CIR5 §3.10.4 A scanned medicine, sent only after the patient pressed Confirm and save
export const scannedMedicineInput = medicineCreateInput.extend({
  confirmed: z.literal(true, NOT_CONFIRMED),
  scan: z.object({ extractedText, photo }, NOT_CONFIRMED),
});

// CIR5 a body that carries a scan gets the scanned checks; anything else is checked as typed
export function medicineCreateSchema(body) {
  if (body?.scan !== undefined) return scannedMedicineInput;
  return medicineCreateInput;
}
