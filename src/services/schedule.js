import { prisma } from '@/lib/prisma';
import { HttpError } from '@/lib/http';
import { TIME_ZONE, localDateTime, nextOccurrenceAfter, timeText, timeValue } from '@/lib/time';

const SCHEDULE_NOT_FOUND = 'Schedule not found.';
const MEDICINE_NOT_FOUND = 'Medicine not found.';

// Only what the screens need, plus the dates time.js reads
const SCHEDULE_FIELDS = {
  scheduleId: true,
  medicineId: true,
  time: true,
  frequency: true,
  startDate: true,
  endDate: true,
};

// The rule time.js reads, with the stored time back as "HH:mm"
export function scheduleRule(schedule) {
  return {
    time: timeText(schedule.time),
    frequency: schedule.frequency,
    startDate: schedule.startDate,
    endDate: schedule.endDate,
    updatedAt: schedule.updatedAt,
  };
}

// A @db.Date comes back as UTC midnight, so its first ten characters are the date
function dateText(date) {
  return date.toISOString().slice(0, 10);
}

// The columns of a saved dose time; updatedAt is the moment of the save (design change 46)
function scheduleFields(input, now) {
  return {
    time: timeValue(input.time),
    frequency: input.frequency,
    startDate: new Date(input.startDate),
    // An empty or missing end date means the schedule has no end
    endDate: input.endDate ? new Date(input.endDate) : null,
    updatedAt: now,
  };
}

// The first dose after the save, or null when the schedule has already ended
function nextReminderTime(input, now) {
  const rule = scheduleFields(input, now);
  // time.js reads the time as "HH:mm" text
  rule.time = input.time;
  return nextOccurrenceAfter(rule, TIME_ZONE, now);
}

// Figure 5 "Schedule 1 generates 1..* Reminder": a dose time is saved with its next reminder
export function scheduleRow(input, now) {
  const row = scheduleFields(input, now);
  const next = nextReminderTime(input, now);
  if (next) row.reminders = { create: [{ reminderTime: next }] };
  return row;
}

// Figure 5 Schedule.createSchedule() FR9 UC5
export async function createSchedule(tx, medicineId, input, now) {
  const data = scheduleRow(input, now);
  data.medicineId = medicineId;
  await tx.schedule.create({ data });
}

// FR9 UC5 One row per time for one of the patient's medicines, all saved or none
export async function addDoseTimes(userId, input, now) {
  await prisma.$transaction(async (tx) => {
    const medicine = await tx.medicine.findFirst({
      where: { medicineId: input.medicineId, userId },
      select: { medicineId: true },
    });
    if (!medicine) throw new HttpError(404, 'NOT_FOUND', MEDICINE_NOT_FOUND);

    // Earliest time first, so the new keys follow the order of the list
    const times = input.times.slice().sort();
    for (const time of times) {
      const doseTime = {
        time,
        frequency: input.frequency,
        startDate: input.startDate,
        endDate: input.endDate,
      };
      await createSchedule(tx, medicine.medicineId, doseTime, now);
    }
  });
}

// Figure 5 Schedule.updateSchedule() FR9 UC5 DR2: only the patient's own input changes a time
export async function updateSchedule(userId, scheduleId, input, now) {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.schedule.updateMany({
      where: { scheduleId, medicine: { userId } },
      data: scheduleFields(input, now),
    });
    if (count === 0) throw new HttpError(404, 'NOT_FOUND', SCHEDULE_NOT_FOUND);

    // The waiting reminder at the old time goes, and the next one at the new time takes its place
    await tx.reminder.deleteMany({
      where: { scheduleId, status: 'PENDING', reminderTime: { gt: now }, doseLog: { is: null } },
    });
    const next = nextReminderTime(input, now);
    if (!next) return;
    await tx.reminder.create({ data: { scheduleId, reminderTime: next } });
  });
}

// FR9 DR7 Delete one dose time with its reminders and logs; Figure 5 lists no operation for it
export async function deleteSchedule(userId, scheduleId) {
  const { count } = await prisma.schedule.deleteMany({
    where: { scheduleId, medicine: { userId } },
  });
  if (count === 0) throw new HttpError(404, 'NOT_FOUND', SCHEDULE_NOT_FOUND);
}

// The server works out the next dose in Cairo, so the screens never do
function scheduleView(schedule, now) {
  const rule = scheduleRule(schedule);
  const next = nextOccurrenceAfter(rule, TIME_ZONE, now);
  return {
    scheduleId: schedule.scheduleId,
    medicineId: schedule.medicineId,
    time: rule.time,
    frequency: schedule.frequency,
    startDate: dateText(schedule.startDate),
    endDate: schedule.endDate ? dateText(schedule.endDate) : null,
    next: next ? localDateTime(next, TIME_ZONE) : null,
  };
}

// FR9 The dose times of one of the patient's medicines, earliest time first
export async function listSchedules(userId, medicineId, now) {
  const medicine = await prisma.medicine.findFirst({
    where: { medicineId, userId },
    select: {
      // The key settles two rows with the same time
      schedules: { orderBy: [{ time: 'asc' }, { scheduleId: 'asc' }], select: SCHEDULE_FIELDS },
    },
  });
  if (!medicine) throw new HttpError(404, 'NOT_FOUND', MEDICINE_NOT_FOUND);
  return medicine.schedules.map((schedule) => scheduleView(schedule, now));
}

// FR9 One of the patient's dose times
export async function findSchedule(userId, scheduleId, now) {
  const schedule = await prisma.schedule.findFirst({
    where: { scheduleId, medicine: { userId } },
    select: SCHEDULE_FIELDS,
  });
  if (!schedule) throw new HttpError(404, 'NOT_FOUND', SCHEDULE_NOT_FOUND);
  return scheduleView(schedule, now);
}
