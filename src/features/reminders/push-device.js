import { api } from '@/lib/api';

// FR10 NIR1 The browser side of reminders: is push possible here, and turning it on or off

// iOS gives push only to the app opened from the Home Screen (TC-FR10-03)
function isIosOutsideHomeScreen() {
  const userAgent = navigator.userAgent;
  const isIPhone = userAgent.includes('iPhone') || userAgent.includes('iPod');
  // A newer iPad names itself a Mac, but a Mac has no touch screen
  const isIPad =
    userAgent.includes('iPad') || (userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const isHomeScreenApp =
    navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

  if (!isIPhone && !isIPad) return false;
  return !isHomeScreenApp;
}

// One of home-screen, unsupported, blocked, off or on, for the reminders part of Profile
export async function readPushState() {
  if (isIosOutsideHomeScreen()) return 'home-screen';
  const canPush =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!canPush) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return 'off';
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return 'off';
  return 'on';
}

// subscribe() wants bytes; base64url writes + and / as minus and underscore, with no = padding
function keyToBytes(base64Url) {
  let base64 = base64Url.replaceAll('-', '+').replaceAll('_', '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const text = window.atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) {
    bytes[index] = text.charCodeAt(index);
  }
  return bytes;
}

// Call only after the patient allowed notifications
export async function subscribeThisDevice() {
  // register() fails when sw.js cannot load, where ready would only wait
  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyToBytes(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY),
  });
  await api('/push/subscriptions', { method: 'POST', body: subscription.toJSON() });
}

// A 404 means the server had already dropped this device, which is what turning off wants
async function forgetSubscription(endpoint) {
  try {
    // The endpoint is a full address, so it is encoded to fit in the query string
    await api(`/push/subscriptions?endpoint=${encodeURIComponent(endpoint)}`, {
      method: 'DELETE',
    });
  } catch (error) {
    if (error.status !== 404) throw error;
  }
}

// The server forgets the device first, so no reminder reaches it after this
export async function unsubscribeThisDevice() {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  await forgetSubscription(subscription.endpoint);
  await subscription.unsubscribe();
}
