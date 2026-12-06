import { prisma } from '@/lib/prisma';
import { HttpError } from '@/lib/http';
import { removeLabelPhotos } from '@/lib/storage';
import { TIME_ZONE, todayIn } from '@/lib/time';
import { scheduleRow } from '@/services/schedule';

const MEDICINE_NOT_FOUND = 'Medicine not found.';

// Only what the screens need; userId stays on the server
const MEDICINE_FIELDS = {
  medicineId: true,
  name: true,
  dosage: true,
  notes: true,
};

// Figure 5 Medicine.addMedicine() FR5 §3.10.2: the medicine first, then its first dose time
// db is prisma, or the transaction when a scan is saved with the medicine
export async function addMedicine(db, userId, details, firstDose, scanId) {
  const now = new Date();
  // Figure 5 "Medicine 1 has 1..* Schedule": the first dose time starts today, with no end
  const firstTime = {
    time: firstDose.time,
    frequency: firstDose.frequency,
    startDate: todayIn(TIME_ZONE, now),
    endDate: null,
  };
  const schedule = scheduleRow(firstTime, now);
  const data = {
    userId,
    name: details.name,
    dosage: details.dosage,
    notes: details.notes || null,
    schedules: { create: [schedule] },
  };
  // Figure 5 "Medicine 0..1 creates 0..* OCRScan": a scanned medicine is linked to its scan
  if (scanId) data.ocrScans = { connect: [{ scanId }] };
  await db.medicine.create({ data });
}

// Figure 5 Medicine.editMedicine() FR4 DR7: name, dose and notes; dose times change one by one
export async function editMedicine(userId, medicineId, input) {
  const data = { name: input.name, dosage: input.dosage };
  // Blank notes clear the value; notes that were not sent stay as they are
  if (input.notes !== undefined) {
    data.notes = input.notes || null;
  }
  const { count } = await prisma.medicine.updateMany({ where: { medicineId, userId }, data });
  if (count === 0) throw new HttpError(404, 'NOT_FOUND', MEDICINE_NOT_FOUND);
}

// Figure 5 Medicine.deleteMedicine() FR4 DR5 DR7: its photos go first, then the medicine
export async function deleteMedicine(userId, medicineId) {
  const medicine = await prisma.medicine.findFirst({
    where: { medicineId, userId },
    // Only scans that still have a photo in the bucket
    select: { ocrScans: { where: { imagePath: { not: null } }, select: { imagePath: true } } },
  });
  if (!medicine) throw new HttpError(404, 'NOT_FOUND', MEDICINE_NOT_FOUND);

  try {
    await removeLabelPhotos(medicine.ocrScans.map((scan) => scan.imagePath));
  } catch {
    // Nothing is deleted, so no photo is left without its record
    throw new HttpError(
      503,
      'STORAGE_FAILED',
      'We could not remove the label photo. Please try again.',
    );
  }

  // The scans stay with their text, so they lose the photo's place and the link
  await prisma.$transaction([
    prisma.oCRScan.updateMany({ where: { medicineId, userId }, data: { imagePath: null } }),
    prisma.medicine.delete({ where: { medicineId } }),
  ]);
}

// FR4 The patient's medicines, the highest key first, so the newest is on top
export function listMedicines(userId) {
  return prisma.medicine.findMany({
    where: { userId },
    orderBy: { medicineId: 'desc' },
    select: MEDICINE_FIELDS,
  });
}

// FR4 One of the patient's medicines, and whether one of its scans has a stored photo
export async function findMedicine(userId, medicineId) {
  const medicine = await prisma.medicine.findFirst({
    where: { medicineId, userId },
    select: {
      medicineId: true,
      name: true,
      dosage: true,
      notes: true,
      ocrScans: { where: { imagePath: { not: null } }, select: { scanId: true }, take: 1 },
    },
  });
  if (!medicine) throw new HttpError(404, 'NOT_FOUND', MEDICINE_NOT_FOUND);
  return {
    medicineId: medicine.medicineId,
    name: medicine.name,
    dosage: medicine.dosage,
    notes: medicine.notes,
    hasPhoto: medicine.ocrScans.length > 0,
  };
}

// FR12 UC7 The dashboard counts medicines with or without dose times
export function countMedicines(userId) {
  return prisma.medicine.count({ where: { userId } });
}

// §3.10.4 The place of the newest stored photo of the patient's own medicine
export async function findLabelPhotoPath(userId, medicineId) {
  const scan = await prisma.oCRScan.findFirst({
    where: { userId, medicineId, medicine: { userId }, imagePath: { not: null } },
    orderBy: { scanId: 'desc' },
    select: { imagePath: true },
  });
  if (!scan) throw new HttpError(404, 'NOT_FOUND', 'Photo not found.');
  return scan.imagePath;
}
