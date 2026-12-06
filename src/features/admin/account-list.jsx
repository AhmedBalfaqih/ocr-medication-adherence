import { HugeiconsIcon } from '@hugeicons/react';
import { CheckmarkCircle02Icon, UserBlock01Icon } from '@hugeicons/core-free-icons';
import { AccountActions } from '@/features/admin/account-actions';

const ROLE_WORDS = { PATIENT: 'Patient', ADMIN: 'Administrator' };

// Each status has a word and an icon, so it never shows by color alone
const STATUSES = {
  ACTIVE: { word: 'Active', icon: CheckmarkCircle02Icon },
  SUSPENDED: { word: 'Suspended', icon: UserBlock01Icon },
};

// FR14 Each account with its name, email, role and status, and never any medical data
export function AccountList({ accounts, onChanged, onRemoved }) {
  return (
    <ul className="flex flex-col gap-3">
      {accounts.map((account) => (
        <li key={account.userId}>
          <div
            role="group"
            aria-labelledby={`account-${account.userId}`}
            className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4"
          >
            <div className="flex flex-col gap-1">
              <p id={`account-${account.userId}`} className="text-xl font-bold wrap-break-word">
                {account.name}
              </p>
              <p className="wrap-break-word">{account.email}</p>
              <p>{ROLE_WORDS[account.role]}</p>
              <p className="flex items-center gap-2">
                <HugeiconsIcon
                  icon={STATUSES[account.status].icon}
                  aria-hidden="true"
                  className="shrink-0"
                />
                {STATUSES[account.status].word}
              </p>
            </div>
            {/* Admin accounts cannot be changed here, so they get no buttons */}
            {account.role === 'PATIENT' && (
              <AccountActions account={account} onChanged={onChanged} onRemoved={onRemoved} />
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
