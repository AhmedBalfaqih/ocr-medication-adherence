import { prisma } from '@/lib/prisma';
import { HttpError } from '@/lib/http';
import { TIME_ZONE, localDateTime, timeText, timeValue } from '@/lib/time';

const ALREADY_RECORDED = 'This dose is already recorded.';

// Figure 5 DoseLog.recordDose() FR11 DR7: one log per dose; a MISSED log may become TAKEN once
export async function recordDose(reminder, status) {
  if (reminder.doseLog) {
    await replaceMissedWithTaken(reminder, status);
    return;
  }
  await saveLog(reminder, status);
}

// DR7 A missed dose may still be marked taken; no column says who wrote the missed log
async function replaceMissedWithTaken(reminder, status) {
  if (reminder.doseLog.status !== 'MISSED' || status !== 'TAKEN') {
    throw new HttpError(409, 'ALREADY_RECORDED', ALREADY_RECORDED);
  }
  await prisma.doseLog.update({
    where: { reminderId: reminder.reminderId },
    data: { status: 'TAKEN' },
  });
}

// Figure 5 "Reminder 1 produces 1 DoseLog": the log keeps the dose's own local date and time
async function saveLog(reminder, status) {
  const { date, time } = localDateTime(reminder.reminderTime, TIME_ZONE);
  try {
    await prisma.$transaction([
      prisma.doseLog.create({
        data: {
          scheduleId: reminder.scheduleId,
          reminderId: reminder.reminderId,
          status,
          date: new Date(date),
          time: timeValue(time),
        },
      }),
      prisma.reminder.update({
        where: { reminderId: reminder.reminderId },
        data: { status: 'RESOLVED' },
      }),
    ]);
  } catch (error) {
    // P2002: the unique reminderId already has a log, so this answer came second
    if (error.code === 'P2002') throw new HttpError(409, 'ALREADY_RECORDED', ALREADY_RECORDED);
    throw error;
  }
}

// Figure 5 DoseLog.getHistory() FR12 DIR5: the patient's logs from one date to another
export async function getHistory(userId, firstDate, lastDate) {
  const logs = await prisma.doseLog.findMany({
    where: {
      schedule: { medicine: { userId } },
      date: { gte: new Date(firstDate), lte: new Date(lastDate) },
    },
    orderBy: [{ date: 'asc' }, { time: 'asc' }, { logId: 'asc' }],
    select: {
      scheduleId: true,
      status: true,
      date: true,
      time: true,
      schedule: { select: { medicine: { select: { name: true, dosage: true } } } },
    },
  });

  return logs.map((log) => ({
    scheduleId: log.scheduleId,
    medicineName: log.schedule.medicine.name,
    dosage: log.schedule.medicine.dosage,
    // A @db.Date comes back as UTC midnight, so this is the patient's local date
    date: log.date.toISOString().slice(0, 10),
    time: timeText(log.time),
    status: log.status,
  }));
}

// FR11 Whether the patient's dose already has a log, so an answer can say 201 or 204
export async function hasDoseLog(userId, reminderId) {
  const count = await prisma.doseLog.count({
    where: { reminderId, schedule: { medicine: { userId } } },
  });
  return count > 0;
}
