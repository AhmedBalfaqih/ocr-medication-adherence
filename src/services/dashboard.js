import { prisma } from '@/lib/prisma';

// Figure 5 Dashboard.getStatistics() FR12: the three totals between two dates, from DoseLog only
export async function getStatistics(userId, firstDate, lastDate) {
  const logs = await prisma.doseLog.findMany({
    where: {
      schedule: { medicine: { userId } },
      date: { gte: new Date(firstDate), lte: new Date(lastDate) },
    },
    select: { status: true },
  });
  return new Map([
    ['totalTaken', logs.filter((log) => log.status === 'TAKEN').length],
    ['totalMissed', logs.filter((log) => log.status === 'MISSED').length],
    ['totalSkipped', logs.filter((log) => log.status === 'SKIPPED').length],
  ]);
}

// Figure 5 Dashboard.getAdherenceRate() FR12: taken / (taken + missed + skipped)
export function getAdherenceRate(statistics) {
  const taken = statistics.get('totalTaken');
  const logged = taken + statistics.get('totalMissed') + statistics.get('totalSkipped');
  // No rate without a logged dose, so a new patient or an empty day never shows 0%
  if (logged === 0) return null;
  // Rounded down, so 100% means all were taken; times 100 first so 29 of 100 gives 29
  return Math.floor((taken * 100) / logged);
}
