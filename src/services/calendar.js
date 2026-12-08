import { prisma } from '@/lib/prisma';
import {
  TIME_ZONE,
  addDays,
  localDateTime,
  occurrencesBetween,
  startOfDay,
  todayIn,
} from '@/lib/time';
import { getHistory } from '@/services/dose-log';
import { scheduleRule } from '@/services/schedule';

const DAYS_SHOWN = 7;
const DAYS_BEFORE_TODAY = 3;

// FR12 DIR5 Seven days with every dose on its day: answered, due now or still to come
export async function getCalendar(userId, start, now) {
  const today = todayIn(TIME_ZONE, now);
  // With no start, today sits in the middle of the seven days
  const firstDate = start ?? addDays(today, -DAYS_BEFORE_TODAY);
  const later = addDays(firstDate, DAYS_SHOWN);
  const weekStart = momentBefore(firstDate);
  const weekEnd = momentBefore(later);

  // A dose up to now has a reminder; a dose after now is worked out from its schedule
  const dueUntil = now < weekEnd ? now : weekEnd;
  const upcomingFrom = now > weekStart ? now : weekStart;
  const answered = await getHistory(userId, firstDate, addDays(later, -1));
  const due = await listUnansweredDoses(userId, weekStart, dueUntil);
  const upcoming = await listUpcomingDoses(userId, upcomingFrom, weekEnd);
  const doses = [...answered, ...due, ...upcoming];
  doses.sort(byTimeThenName);

  const days = [];
  for (let index = 0; index < DAYS_SHOWN; index += 1) {
    const date = addDays(firstDate, index);
    days.push({ date, doses: doses.filter((dose) => dose.date === date) });
  }
  return { today, earlier: addDays(firstDate, -DAYS_SHOWN), later, days };
}

// Just before the day starts, as occurrencesBetween leaves out its first moment and keeps its last
function momentBefore(date) {
  return new Date(startOfDay(date, TIME_ZONE).getTime() - 1);
}

// "HH:mm" sorts as text; the name keeps two doses at one time in the same order
function byTimeThenName(first, second) {
  if (first.time !== second.time) return first.time < second.time ? -1 : 1;
  return first.medicineName.localeCompare(second.medicineName);
}

function calendarDose(schedule, instant, status) {
  const { date, time } = localDateTime(instant, TIME_ZONE);
  return {
    scheduleId: schedule.scheduleId,
    medicineName: schedule.medicine.name,
    dosage: schedule.medicine.dosage,
    date,
    time,
    status,
  };
}

// FR11 Doses that are due and have no answer yet, snoozed ones too
async function listUnansweredDoses(userId, from, to) {
  const reminders = await prisma.reminder.findMany({
    where: {
      schedule: { medicine: { userId } },
      reminderTime: { gt: from, lte: to },
      doseLog: { is: null },
    },
    select: {
      reminderTime: true,
      schedule: {
        select: { scheduleId: true, medicine: { select: { name: true, dosage: true } } },
      },
    },
  });
  return reminders.map((reminder) => calendarDose(reminder.schedule, reminder.reminderTime, 'DUE'));
}

// FR9 Only the next dose of a schedule is stored, so the coming ones are worked out here
async function listUpcomingDoses(userId, from, to) {
  const schedules = await prisma.schedule.findMany({
    where: { medicine: { userId } },
    select: {
      scheduleId: true,
      time: true,
      frequency: true,
      startDate: true,
      endDate: true,
      updatedAt: true,
      medicine: { select: { name: true, dosage: true } },
    },
  });

  const doses = [];
  for (const schedule of schedules) {
    for (const instant of occurrencesBetween(scheduleRule(schedule), TIME_ZONE, from, to)) {
      doses.push(calendarDose(schedule, instant, 'UPCOMING'));
    }
  }
  return doses;
}
