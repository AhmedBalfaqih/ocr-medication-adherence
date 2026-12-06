import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { HttpError } from '@/lib/http';
import { removeLabelPhotos, uploadLabelPhoto } from '@/lib/storage';
import { recordDose } from '@/services/dose-log';
import * as Medicine from '@/services/medicine';
import { confirmText } from '@/services/ocr-scan';

// The name, dose and notes the form sends
function medicineDetails(input) {
  return { name: input.name, dosage: input.dosage, notes: input.notes };
}

// UIR2 How often and Time from the same form become the first dose time
function firstDose(input) {
  return { time: input.time, frequency: input.frequency };
}

// Figure 5 Patient.addMedicine() FR5 UIR2 UC3: the medicine and its first dose time together
export async function addMedicine(userId, input) {
  // One create saves the medicine with its first dose time, so no transaction is needed
  await Medicine.addMedicine(prisma, userId, medicineDetails(input), firstDose(input));
}

// Figure 5 Patient.logDose() FR11 NIR3: the patient's own dose, once it is due
export async function logDose(userId, reminderId, status) {
  const reminder = await prisma.reminder.findFirst({
    where: { reminderId, schedule: { medicine: { userId } } },
    select: {
      reminderId: true,
      scheduleId: true,
      reminderTime: true,
      doseLog: { select: { status: true } },
    },
  });
  if (!reminder) throw new HttpError(404, 'NOT_FOUND', 'Dose not found.');
  // A waiting reminder is never shown, so it cannot be answered before its time
  if (reminder.reminderTime.getTime() > Date.now()) {
    throw new HttpError(409, 'NOT_DUE', 'This dose is not due yet.');
  }
  await recordDose(reminder, status);
}

// Figure 5 Patient.scanLabel() FR8 CIR5 DR3 §3.10.4: saved only after Confirm and save
export async function scanLabel(userId, input) {
  const imagePath = `${userId}/${randomUUID()}.jpg`;
  await uploadPhoto(imagePath, input.scan.photo);

  try {
    await prisma.$transaction(async (tx) => {
      const scan = await tx.oCRScan.create({
        data: { userId, imagePath, extractedText: input.scan.extractedText },
        select: { scanId: true },
      });
      await Medicine.addMedicine(tx, userId, medicineDetails(input), firstDose(input), scan.scanId);
      await confirmText(tx, scan.scanId, confirmedText(input));
    });
  } catch (error) {
    // Nothing was saved, so the photo must not stay behind (DR5)
    await removePhotoIfThere(imagePath);
    throw error;
  }
}

// §3.10.4 The photo goes first; if storage fails, nothing is saved
async function uploadPhoto(imagePath, photo) {
  try {
    await uploadLabelPhoto(imagePath, Buffer.from(photo, 'base64'));
  } catch {
    // An upload that timed out may still have stored the photo (DR5)
    await removePhotoIfThere(imagePath);
    throw new HttpError(
      503,
      'STORAGE_FAILED',
      'We could not save the label photo. Please try again.',
    );
  }
}

// Best effort: the patient already gets an error, so a failure here is not reported
async function removePhotoIfThere(imagePath) {
  try {
    await removeLabelPhotos([imagePath]);
  } catch {
    // Nothing more can be done here
  }
}

// The details the patient confirmed, kept beside the text the scan read
function confirmedText(input) {
  const lines = [`Name: ${input.name}`, `Dose: ${input.dosage}`];
  if (input.notes) lines.push(`Notes: ${input.notes}`);
  return lines.join('\n');
}

// Figure 5 Patient.viewDashboard() FR12: "Patient 1 views 1 Dashboard"
export async function viewDashboard(userId) {
  const patient = await prisma.patient.findUnique({
    where: { userId },
    select: { patientId: true },
  });
  if (!patient) throw new HttpError(404, 'NOT_FOUND', 'We could not find your patient details.');
}
