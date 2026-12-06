import { prisma } from '@/lib/prisma';
import { HttpError } from '@/lib/http';
import { sendPush } from '@/lib/push';
import { TIME_ZONE, localDateTime, nextOccurrenceAfter, occurrencesBetween } from '@/lib/time';
import { recordDose } from '@/services/dose-log';
import { recordEvent } from '@/services/events';
import { scheduleRule } from '@/services/schedule';

// Doses from missed ticks are caught up for one day back
const LOOKBACK_MS = 24 * 60 * 60 * 1000;
const SNOOZE_MINUTES = 10;

const DOSE_NOT_FOUND = 'Dose not found.';

// The columns time.js reads, plus the moment of the last save
const SCHEDULE_RULE_FIELDS = {
  scheduleId: true,
  time: true,
  frequency: true,
  startDate: true,
  endDate: true,
  updatedAt: true,
};

// Figure 5 Reminder.trigger() FR10 UC6: one run of the reminder engine; each step is safe twice
export async function trigger(now) {
  try {
    await generateReminders(now);
  } catch (error) {
    await tickFailed('creating reminders', error);
  }
  try {
    await sendDueReminders(now);
  } catch (error) {
    await tickFailed('sending reminders', error);
  }
  try {
    await markMissedDoses(now);
  } catch (error) {
    await tickFailed('marking missed doses', error);
  }
}

// Figure 5 Reminder.snooze() FR10 DR2: remind again in 10 minutes; the dose time never changes
export async function snooze(userId, reminderId, now) {
  const reminder = await prisma.reminder.findFirst({
    where: { reminderId, schedule: { medicine: { userId } } },
    select: { reminderTime: true, status: true },
  });
  if (!reminder) throw new HttpError(404, 'NOT_FOUND', DOSE_NOT_FOUND);
  if (reminder.reminderTime > now) {
    throw new HttpError(409, 'NOT_DUE', 'This dose is not due yet.');
  }
  if (reminder.status === 'RESOLVED') {
    throw new HttpError(409, 'ALREADY_RECORDED', 'This dose is already recorded.');
  }

  // The tick sends it again once snoozedUntil has passed
  const snoozedUntil = new Date(now.getTime() + SNOOZE_MINUTES * 60 * 1000);
  await prisma.reminder.update({
    where: { reminderId },
    data: { status: 'PENDING', snoozedUntil },
  });
}

// NIR2 The reminder always names the medicine and its local time
export function pushPayload(reminder, medicine) {
  const { time } = localDateTime(reminder.reminderTime, TIME_ZONE);
  return {
    reminderId: reminder.reminderId,
    title: medicine.name,
    body: `${medicine.dosage} due at ${time}`,
    url: `/doses/${reminder.reminderId}`,
  };
}

// UC6 Missed once the next dose is due; after a last dose, once the next would have been due
export function isMissed(schedule, reminderTime, now) {
  // Without the end date, even the last dose has a next dose time
  const noEnd = { ...schedule, endDate: null };
  const next = nextOccurrenceAfter(noEnd, TIME_ZONE, reminderTime);
  if (next === null) return true;
  return next <= now;
}

// FR10 Doses count only after the last save, so a time already past today starts tomorrow
export function windowStart(schedule, now) {
  const dayAgo = new Date(now.getTime() - LOOKBACK_MS);
  if (schedule.updatedAt > dayAgo) return schedule.updatedAt;
  return dayAgo;
}

// Every dose due since the last save, at most 24 hours back, and the next one still to come
export function reminderTimes(schedule, now) {
  const times = occurrencesBetween(schedule, TIME_ZONE, windowStart(schedule, now), now);

  // Figure 5 "Schedule 1 generates 1..* Reminder": one waiting reminder, never before the save
  let after = now;
  if (schedule.updatedAt > now) after = schedule.updatedAt;
  const next = nextOccurrenceAfter(schedule, TIME_ZONE, after);
  if (next) times.push(next);
  return times;
}

// A reminder made after the last save must still be at one of the schedule's dose times
export function isOutdated(schedule, reminderTime) {
  // A reminder from before the save stays, so it can still be answered or missed
  if (reminderTime <= schedule.updatedAt) return false;
  // Dose times are whole minutes, so the next dose after a minute before must be this one
  const minuteBefore = new Date(reminderTime.getTime() - 60 * 1000);
  const dose = nextOccurrenceAfter(schedule, TIME_ZONE, minuteBefore);
  if (dose === null) return true;
  return dose.getTime() !== reminderTime.getTime();
}

// Only the error kind goes in the message, never patient data (DR5)
function tickFailed(step, error) {
  let kind = error.name;
  if (error.code) kind = `${error.name} ${error.code}`;
  return recordEvent('TICK_FAILED', `The tick stopped while ${step} (${kind}).`);
}

// Step 1: a reminder row for each dose due or next to come, also for a schedule that starts later
async function generateReminders(now) {
  const schedules = await prisma.schedule.findMany({
    where: { medicine: { user: { status: 'ACTIVE' } } },
    select: SCHEDULE_RULE_FIELDS,
  });

  const rows = [];
  for (const schedule of schedules) {
    for (const reminderTime of reminderTimes(scheduleRule(schedule), now)) {
      rows.push({ scheduleId: schedule.scheduleId, reminderTime });
    }
  }
  await addReminders(rows);
}

// The unique schedule and time pair means a second run adds nothing
export async function addReminders(rows) {
  for (const row of rows) {
    try {
      await prisma.reminder.createMany({ data: [row], skipDuplicates: true });
    } catch (error) {
      // P2003: the schedule was deleted after the tick read it, so the others carry on
      if (error.code !== 'P2003') throw error;
    }
  }
}

// Step 2: send each due reminder once
async function sendDueReminders(now) {
  const dayAgo = new Date(now.getTime() - LOOKBACK_MS);
  const reminders = await prisma.reminder.findMany({
    where: {
      status: 'PENDING',
      reminderTime: { lte: now },
      // Not snoozed and at most a day late, or snoozed and the snooze is over
      OR: [{ snoozedUntil: null, reminderTime: { gt: dayAgo } }, { snoozedUntil: { lte: now } }],
      schedule: { medicine: { user: { status: 'ACTIVE' } } },
    },
    orderBy: { reminderId: 'asc' },
    select: {
      reminderId: true,
      reminderTime: true,
      schedule: {
        select: {
          scheduleId: true,
          time: true,
          frequency: true,
          startDate: true,
          endDate: true,
          updatedAt: true,
          medicine: { select: { name: true, dosage: true, userId: true } },
        },
      },
    },
  });

  for (const reminder of reminders) {
    // A tick that read the old dose time just before the patient changed it made this one
    if (isOutdated(scheduleRule(reminder.schedule), reminder.reminderTime)) {
      await prisma.reminder.deleteMany({
        where: { reminderId: reminder.reminderId, status: 'PENDING' },
      });
      continue;
    }

    // Only the tick that changes PENDING to SENT pushes it, so two ticks never send twice
    const { count } = await prisma.reminder.updateMany({
      where: { reminderId: reminder.reminderId, status: 'PENDING' },
      data: { status: 'SENT' },
    });
    if (count === 0) continue;
    await pushToDevices(reminder);
  }
}

// Every device of the patient gets the reminder, even when one of them fails
async function pushToDevices(reminder) {
  const medicine = reminder.schedule.medicine;
  const payload = pushPayload(reminder, medicine);
  const devices = await prisma.pushSubscription.findMany({
    where: { userId: medicine.userId },
    select: { endpoint: true, p256dh: true, auth: true },
  });

  for (const device of devices) {
    const result = await sendPush(device, payload);
    // sendPush already removed a device that is gone
    if (result.ok || result.gone) continue;
    await recordEvent(
      'PUSH_FAILED',
      'A reminder could not be sent to one device.',
      medicine.userId,
    );
  }
}

// Step 3 UC6: a dose still unanswered when the next one is due is logged as missed
async function markMissedDoses(now) {
  const reminders = await prisma.reminder.findMany({
    where: {
      status: { in: ['PENDING', 'SENT'] },
      reminderTime: { lte: now },
      doseLog: { is: null },
    },
    orderBy: { reminderId: 'asc' },
    select: {
      reminderId: true,
      scheduleId: true,
      reminderTime: true,
      schedule: { select: SCHEDULE_RULE_FIELDS },
    },
  });

  for (const reminder of reminders) {
    if (!isMissed(scheduleRule(reminder.schedule), reminder.reminderTime, now)) continue;
    await logMissed(reminder);
  }
}

// UC6 The tick writes the log through DoseLog.recordDose(), as a patient's answer does
async function logMissed(reminder) {
  try {
    await recordDose(reminder, 'MISSED');
  } catch (error) {
    // The patient answered this dose first
    if (error.code === 'ALREADY_RECORDED') return;
    throw error;
  }
}

// FR10 FR11 Due list: the patient's unanswered doses that are due now, newest first
export async function listDueDoses(userId, now) {
  const reminders = await prisma.reminder.findMany({
    where: {
      schedule: { medicine: { userId } },
      status: { in: ['PENDING', 'SENT'] },
      // A waiting reminder for a later dose is never shown
      reminderTime: { lte: now },
      // A snoozed dose comes back once its 10 minutes are up
      OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }],
    },
    orderBy: [{ reminderTime: 'desc' }, { reminderId: 'desc' }],
    select: {
      reminderId: true,
      reminderTime: true,
      schedule: { select: { medicine: { select: { name: true, dosage: true } } } },
    },
  });

  return reminders.map((reminder) => {
    // The date and time the patient sees are in Cairo
    const { date, time } = localDateTime(reminder.reminderTime, TIME_ZONE);
    return {
      reminderId: reminder.reminderId,
      medicineName: reminder.schedule.medicine.name,
      dosage: reminder.schedule.medicine.dosage,
      date,
      time,
    };
  });
}

// FR11 One due dose for the dose page, with the answer once there is one
export async function findDueDose(userId, reminderId, now) {
  const reminder = await prisma.reminder.findFirst({
    // A dose not due yet is not found, so a waiting reminder is never shown
    where: { reminderId, schedule: { medicine: { userId } }, reminderTime: { lte: now } },
    select: {
      reminderId: true,
      reminderTime: true,
      status: true,
      doseLog: { select: { status: true } },
      schedule: { select: { medicine: { select: { name: true, dosage: true } } } },
    },
  });
  if (!reminder) throw new HttpError(404, 'NOT_FOUND', DOSE_NOT_FOUND);

  const { date, time } = localDateTime(reminder.reminderTime, TIME_ZONE);
  let answer = null;
  if (reminder.doseLog) answer = reminder.doseLog.status;
  return {
    reminderId: reminder.reminderId,
    medicineName: reminder.schedule.medicine.name,
    dosage: reminder.schedule.medicine.dosage,
    date,
    time,
    status: reminder.status,
    answer,
  };
}
