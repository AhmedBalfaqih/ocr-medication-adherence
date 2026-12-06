'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

const UserContext = createContext(null);

export function useUser() {
  return useContext(UserContext);
}

// Convenience only; every route handler checks the session again
export function RequireUser({ role, children }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState(null);
  const [checkFailed, setCheckFailed] = useState(false);

  // Runs again on each screen change, so a saved name or a suspension shows at once
  useEffect(() => {
    async function load() {
      try {
        const me = await api('/auth/me');
        if (me.role === role) {
          setCheckFailed(false);
          setUser(me);
          return;
        }
        // The account is on the other role's screens, so it goes to its own home
        if (me.role === 'ADMIN') {
          router.replace('/admin');
          return;
        }
        router.replace('/dashboard');
      } catch (error) {
        // FR13 Only a 401 means logged out; a server or network fault must not log out
        if (error.status === 401) {
          router.replace('/login');
          return;
        }
        setCheckFailed(true);
      }
    }
    load();
  }, [role, router, pathname]);

  // FR13 After logout, Back can show a saved copy of this page, so it loads again
  useEffect(() => {
    function handlePageShow(event) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  function handleTryAgain() {
    window.location.reload();
  }

  if (checkFailed) {
    return (
      <div className="flex flex-col gap-3 p-6">
        <p role="alert" className="flex items-center gap-2">
          <HugeiconsIcon icon={Alert02Icon} aria-hidden="true" className="shrink-0" />
          We could not check your login. Please try again.
        </p>
        <Button size="lg" className="sm:self-start" onClick={handleTryAgain}>
          Try again
        </Button>
      </div>
    );
  }
  if (!user) return <p className="p-6">Loading…</p>;
  return <UserContext value={user}>{children}</UserContext>;
}
