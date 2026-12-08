import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { route } from '@/lib/http';
import { TIME_ZONE, addDays, todayIn } from '@/lib/time';
import { getAdherenceRate, getStatistics } from '@/services/dashboard';
import { countMedicines } from '@/services/medicine';
import { viewDashboard } from '@/services/patient';

async function totalsBetween(userId, firstDate, lastDate) {
  const statistics = await getStatistics(userId, firstDate, lastDate);
  return {
    totalTaken: statistics.get('totalTaken'),
    totalMissed: statistics.get('totalMissed'),
    totalSkipped: statistics.get('totalSkipped'),
    adherenceRate: getAdherenceRate(statistics),
  };
}

// FR12 DIR5 UC7 View adherence dashboard: today's date, totals, rates and the medicine count
export const GET = route(async (request) => {
  const user = await requireRole(request, 'PATIENT');
  await viewDashboard(user.userId);
  const today = todayIn(TIME_ZONE);
  // Today is one of the 7 days and one of the 30 days
  const totals = {
    daily: await totalsBetween(user.userId, today, today),
    weekly: await totalsBetween(user.userId, addDays(today, -6), today),
    monthly: await totalsBetween(user.userId, addDays(today, -29), today),
  };
  const medicineCount = await countMedicines(user.userId);
  return NextResponse.json({ today, totals, medicineCount });
});
