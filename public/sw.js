// NIR1 NIR2 Show the medicine name and time, with Taken and Skip where the browser has buttons
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      tag: `reminder-${data.reminderId}`,
      data,
      actions: [
        { action: 'taken', title: 'Taken' },
        { action: 'skipped', title: 'Skip' },
      ],
    }),
  );
});

function openDosePage(reminderId) {
  return self.clients.openWindow(`/doses/${reminderId}`);
}

// If the answer cannot be saved, the dose page opens so the patient can answer there
async function sendAnswer(reminderId, action) {
  try {
    const response = await fetch(`/api/doses/${reminderId}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: action.toUpperCase() }),
    });
    if (!response.ok) await openDosePage(reminderId);
  } catch {
    await openDosePage(reminderId);
  }
}

// NIR3 Taken and Skip log the dose; a body tap, the only path on Safari, opens the dose page
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { reminderId } = event.notification.data;
  if (event.action === 'taken' || event.action === 'skipped') {
    event.waitUntil(sendAnswer(reminderId, event.action));
    return;
  }
  event.waitUntil(openDosePage(reminderId));
});
