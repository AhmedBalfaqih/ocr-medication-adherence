'use client';

import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { EventList } from '@/features/admin/event-list';
import { api } from '@/lib/api';

// FR15 Monitor system activity: the newest system events, each one handled or not
export default function AdminEventsPage() {
  const [events, setEvents] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadCount, setLoadCount] = useState(0);

  // Loads again each time Try again adds one to loadCount
  useEffect(() => {
    async function load() {
      try {
        const data = await api('/admin/events');
        setEvents(data);
        setLoadFailed(false);
      } catch {
        setLoadFailed(true);
      }
    }
    load();
  }, [loadCount]);

  function handleTryAgain() {
    setLoadFailed(false);
    setLoadCount((count) => count + 1);
  }

  // The API answers 204, so only this event changes on screen
  function handleHandled(eventId) {
    setEvents((current) =>
      current.map((event) => (event.eventId === eventId ? { ...event, handled: true } : event)),
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-medium">System events</h1>
        <p>This list shows the 50 newest events.</p>
      </div>
      {loadFailed && (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <p role="alert" className="flex items-center gap-2">
            <HugeiconsIcon icon={Alert02Icon} aria-hidden="true" className="shrink-0" />
            We could not load the events. Please try again.
          </p>
          <Button variant="secondary" size="lg" className="sm:self-start" onClick={handleTryAgain}>
            Try again
          </Button>
        </div>
      )}
      {!events && !loadFailed && <p>Loading the events…</p>}
      {events && events.length === 0 && <p>No events yet.</p>}
      {events && events.length > 0 && <EventList events={events} onHandled={handleHandled} />}
    </div>
  );
}
