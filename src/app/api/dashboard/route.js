import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { route } from '@/lib/http';
import { getAdherenceRate, getStatistics } from '@/services/dashboard';
import { getHistory } from '@/services/dose-log';
import { countMedicines } from '@/services/medicine';
import { viewDashboard } from '@/services/patient';

// FR12 DIR5 UC7 View adherence dashboard: totals, rate, recent history and the medicine count
export const GET = route(async (request) => {
  const user = await requireRole(request, 'PATIENT');
  await viewDashboard(user.userId);
  const statistics = await getStatistics(user.userId);
  const totals = {
    totalTaken: statistics.get('totalTaken'),
    totalMissed: statistics.get('totalMissed'),
    totalSkipped: statistics.get('totalSkipped'),
    adherenceRate: getAdherenceRate(statistics),
  };
  const history = await getHistory(user.userId);
  const medicineCount = await countMedicines(user.userId);
  return NextResponse.json({ totals, history, medicineCount });
});
