import { Alert02Icon, Tick02Icon } from '@hugeicons/core-free-icons';

export const ALL_TAKEN = { word: 'All taken', icon: Tick02Icon, color: 'text-green-800' };
export const NOT_ALL_TAKEN = { word: 'Not all taken', icon: Alert02Icon, color: 'text-red-800' };

// FR12 UIR3 How a past day went, or null when there is nothing to say yet
export function dayMark(day, today) {
  if (day.date >= today || day.doses.length === 0) return null;
  const statuses = day.doses.map((dose) => dose.status);
  if (statuses.includes('MISSED') || statuses.includes('SKIPPED')) return NOT_ALL_TAKEN;
  // A dose still waiting for its answer can be taken late
  if (statuses.includes('DUE')) return null;
  return ALL_TAKEN;
}
