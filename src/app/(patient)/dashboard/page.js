'use client';

import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { useUser } from '@/components/require-user';
import { AdherenceSummary } from '@/features/dashboard/adherence-summary';
import { DoseCalendar } from '@/features/dashboard/dose-calendar';
import { EmptyDashboard } from '@/features/dashboard/empty-dashboard';
import { DueList } from '@/features/doses/due-list';
import { DR6Notice } from '@/features/medicines/dr6-notice';
import { api } from '@/lib/api';

// FR10 FR11 FR12 UC7 The dashboard: doses due now, the calendar, adherence and the DR6 notice
export default function DashboardPage() {
  const user = useUser();
  const [dashboard, setDashboard] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadCount, setLoadCount] = useState(0);

  // Loads again after each answer (NIR4) and each return; ignore drops an older load that ends late
  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const data = await api('/dashboard');
        if (ignore) return;
        setDashboard(data);
        setLoadFailed(false);
      } catch {
        if (!ignore) setLoadFailed(true);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [loadCount]);

  // FR11 A dose can be answered on its reminder, so coming back to the app loads everything again
  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') setLoadCount((count) => count + 1);
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  function handleTryAgain() {
    setLoadFailed(false);
    setLoadCount((count) => count + 1);
  }

  // NIR4 An answer brings no totals, so the dashboard is read again at once
  function handleAnswered() {
    setLoadCount((count) => count + 1);
  }

  // The page can stay open past midnight, so the newest date wins
  const today = dashboard ? dashboard.today : user.today;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-medium">Welcome, {user.name}</h1>
      <DueList loadCount={loadCount} today={today} onAnswered={handleAnswered} />
      {loadFailed && (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <p role="alert" className="flex items-center gap-2">
            <HugeiconsIcon icon={Alert02Icon} aria-hidden="true" className="shrink-0" />
            We could not load your adherence. Please try again.
          </p>
          <Button variant="secondary" size="lg" className="sm:self-start" onClick={handleTryAgain}>
            Try again
          </Button>
        </div>
      )}
      {!dashboard && !loadFailed && <p>Loading your adherence…</p>}
      {dashboard && dashboard.medicineCount === 0 && <EmptyDashboard />}
      {dashboard && dashboard.medicineCount > 0 && (
        <>
          <DoseCalendar loadCount={loadCount} />
          <AdherenceSummary totals={dashboard.totals} />
        </>
      )}
      <DR6Notice />
    </div>
  );
}
