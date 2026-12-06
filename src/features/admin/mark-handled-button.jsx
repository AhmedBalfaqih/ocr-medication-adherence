'use client';

import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

// FR15 Figure 5 Administrator.handleIssues(): the admin marks one event as handled
export function MarkHandledButton({ eventId, onHandled }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleMark() {
    setSaving(true);
    setError('');
    try {
      await api(`/admin/events/${eventId}`, { method: 'PATCH', body: { handled: true } });
    } catch (markError) {
      setSaving(false);
      setError(markError.message);
      return;
    }
    onHandled(eventId);
  }

  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="secondary"
        size="lg"
        className="sm:self-start"
        onClick={handleMark}
        disabled={saving}
      >
        <HugeiconsIcon icon={Tick02Icon} aria-hidden="true" data-icon="inline-start" />
        Mark as handled
      </Button>
      {error && (
        <p role="alert" className="flex items-center gap-2 text-base">
          <HugeiconsIcon icon={Alert02Icon} aria-hidden="true" className="shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}
