import { prisma } from '@/lib/prisma';
import { HttpError } from '@/lib/http';
import { removeLabelPhotos } from '@/lib/storage';
import { recordEvent } from '@/services/events';

const EVENT_LIMIT = 50;
const ACCOUNT_NOT_FOUND = 'We could not find this account.';

// Account fields only; the admin never sees medical data or the password hash (DR8)
const ACCOUNT_FIELDS = {
  userId: true,
  name: true,
  email: true,
  role: true,
  status: true,
};

// Figure 5 Administrator.manageAccounts() FR14: every account, the highest key first
export function manageAccounts() {
  return prisma.user.findMany({ select: ACCOUNT_FIELDS, orderBy: { userId: 'desc' } });
}

// Only patients can be changed, so the admin can never suspend or remove an admin
async function findPatientAccount(userId) {
  const account = await prisma.user.findUnique({ where: { userId }, select: ACCOUNT_FIELDS });
  if (!account) throw new HttpError(404, 'NOT_FOUND', ACCOUNT_NOT_FOUND);
  if (account.role !== 'PATIENT') {
    throw new HttpError(403, 'FORBIDDEN', 'Only patient accounts can be changed.');
  }
  return account;
}

// Part of Figure 5 Administrator.manageAccounts() FR14: suspend or activate a patient
export async function changeAccountStatus(userId, status) {
  const account = await findPatientAccount(userId);
  await prisma.user.update({ where: { userId }, data: { status } });

  if (status === 'SUSPENDED') {
    await recordEvent('ACCOUNT_SUSPENDED', 'An account was suspended.', userId);
  } else {
    await recordEvent('ACCOUNT_ACTIVATED', 'An account was activated.', userId);
  }
  account.status = status;
  return account;
}

// The paths of the patient's stored label photos
async function photoPaths(userId) {
  const scans = await prisma.oCRScan.findMany({
    where: { userId, imagePath: { not: null } },
    select: { imagePath: true },
  });
  return scans.map((scan) => scan.imagePath);
}

// Part of Figure 5 Administrator.manageAccounts() FR14 DR5: the label photos go first
export async function removeAccount(userId) {
  await findPatientAccount(userId);
  const removed = await photoPaths(userId);
  try {
    await removeLabelPhotos(removed);
  } catch {
    // Nothing is deleted, so no photo is left without its account
    throw new HttpError(
      503,
      'STORAGE_FAILED',
      'We could not remove the label photos. Please try again.',
    );
  }

  // A scan the patient saved while the photos were being removed has a new photo
  const paths = await photoPaths(userId);
  const savedSince = paths.filter((path) => !removed.includes(path));

  // The cascades remove the patient's medical data with the account
  await prisma.user.delete({ where: { userId } });
  if (savedSince.length > 0) {
    try {
      await removeLabelPhotos(savedSince);
    } catch {
      // The account is already gone, so this last removal is best effort
    }
  }
  // The key only, never the email, since the account is gone
  await recordEvent('ACCOUNT_REMOVED', `Account ${userId} was removed.`);
}

// Figure 5 Administrator.monitorSystem() FR15: the newest events, each with the email or null
export async function monitorSystem() {
  const events = await prisma.systemEvent.findMany({
    select: {
      eventId: true,
      type: true,
      message: true,
      createdAt: true,
      handled: true,
      user: { select: { email: true } },
    },
    orderBy: [{ createdAt: 'desc' }, { eventId: 'desc' }],
    take: EVENT_LIMIT,
  });
  return events.map((event) => ({
    eventId: event.eventId,
    type: event.type,
    message: event.message,
    createdAt: event.createdAt,
    email: event.user?.email ?? null,
    handled: event.handled,
  }));
}

// Figure 5 Administrator.handleIssues() FR15: mark one event as handled
export async function handleIssues(eventId) {
  const { count } = await prisma.systemEvent.updateMany({
    where: { eventId },
    data: { handled: true },
  });
  if (count === 0) throw new HttpError(404, 'NOT_FOUND', 'We could not find this event.');
}
