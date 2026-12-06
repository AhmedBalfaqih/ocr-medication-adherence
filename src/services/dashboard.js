import { prisma } from '@/lib/prisma';

function countLogs(userId, status) {
  return prisma.doseLog.count({
    where: { status, schedule: { medicine: { userId } } },
  });
}

// Figure 5 Dashboard.getStatistics() FR12: the three totals, from DoseLog only
export async function getStatistics(userId) {
  const totalTaken = await countLogs(userId, 'TAKEN');
  const totalMissed = await countLogs(userId, 'MISSED');
  const totalSkipped = await countLogs(userId, 'SKIPPED');
  return new Map([
    ['totalTaken', totalTaken],
    ['totalMissed', totalMissed],
    ['totalSkipped', totalSkipped],
  ]);
}

// Figure 5 Dashboard.getAdherenceRate() FR12: taken / (taken + missed + skipped)
export function getAdherenceRate(statistics) {
  const taken = statistics.get('totalTaken');
  const logged = taken + statistics.get('totalMissed') + statistics.get('totalSkipped');
  // No rate before the first dose is logged, so a new patient never sees 0%
  if (logged === 0) return null;
  // Rounded down, so 100% means all were taken; times 100 first so 29 of 100 gives 29
  return Math.floor((taken * 100) / logged);
}
