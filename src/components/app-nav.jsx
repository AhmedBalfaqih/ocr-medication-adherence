'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Alert02Icon,
  DashboardSquare01Icon,
  Logout01Icon,
  Medicine02Icon,
  UserGroupIcon,
  UserIcon,
} from '@hugeicons/core-free-icons';
import { AppTitle } from '@/components/app-title';
import { useUser } from '@/components/require-user';
import { api } from '@/lib/api';

// Each link comes with its screen, so the menu never leads to a missing page
const PATIENT_LINKS = [
  { href: '/dashboard', label: 'Dashboard', icon: DashboardSquare01Icon },
  { href: '/medicines', label: 'Medicines', icon: Medicine02Icon },
  { href: '/profile', label: 'Profile', icon: UserIcon },
];

const ADMIN_LINKS = [
  { href: '/admin', label: 'Accounts', icon: UserGroupIcon },
  { href: '/admin/events', label: 'Events', icon: Alert02Icon },
];

// On phones each item is an icon above its word in the bottom bar; from md up, a row in the top bar
const ITEM =
  'flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-10 md:flex-row md:gap-2 md:rounded-lg md:px-3';
const CURRENT_ITEM = `${ITEM} bg-secondary text-secondary-foreground`;
const OTHER_ITEM = `${ITEM} hover:bg-muted disabled:opacity-50`;

// At most four items: the links for the role, then Log out
export function AppNav() {
  const user = useUser();
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');

  const links = user?.role === 'ADMIN' ? ADMIN_LINKS : PATIENT_LINKS;

  async function handleLogout() {
    setLoggingOut(true);
    setError('');
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      setLoggingOut(false);
      setError('We could not log you out. Please try again.');
      return;
    }
    // FR13 A full page load, so nothing from this session stays in memory
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/login');
  }

  // Three links and Log out fill four places; two links and Log out fill three
  const columns = links.length === 3 ? 'grid-cols-4' : 'grid-cols-3';

  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-3 p-3">
        <AppTitle />
        <nav
          aria-label="Main"
          className={`fixed inset-x-0 bottom-0 z-10 grid ${columns} border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:static md:ml-auto md:flex md:gap-1 md:border-0 md:pb-0`}
        >
          {links.map((link) => {
            const isCurrent = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isCurrent ? 'page' : undefined}
                className={isCurrent ? CURRENT_ITEM : OTHER_ITEM}
              >
                <HugeiconsIcon icon={link.icon} aria-hidden="true" />
                {link.label}
              </Link>
            );
          })}
          <button type="button" className={OTHER_ITEM} onClick={handleLogout} disabled={loggingOut}>
            <HugeiconsIcon icon={Logout01Icon} aria-hidden="true" />
            Log out
          </button>
        </nav>
      </div>
      {error && (
        <p role="alert" className="mx-auto flex w-full max-w-5xl items-center gap-2 px-3 pb-3">
          <HugeiconsIcon icon={Alert02Icon} aria-hidden="true" />
          {error}
        </p>
      )}
    </header>
  );
}
