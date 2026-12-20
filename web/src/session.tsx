import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { Api } from './lib/api';
import type { Role } from './theme';
import { friendly } from './lib/validate';

export interface Session {
  mode: 'live' | 'demo';
  api: Api;
  role: Role;
  userId: string;
  email: string;
  associationId: string;
  associationName: string;
  flatIds: string[];
  signOut: () => void;
  /** Apartment ID shown to people (e.g. NKT-1A2B3C4D). */
  apartmentCode?: string;
  /** When the first-time setup wizard was finished; null while it is still to do. */
  setupCompletedAt?: string | null;
  /** Ask the server again what this person may open (after setup or role changes). */
  refresh?: () => Promise<void>;
  /** The person's role in this apartment's management (e.g. treasurer). */
  memberRole?: import('./lib/roles').MemberRole;
  name?: string | null;
  /** Whether this person also has resident access to the same apartment. */
  hasResident?: boolean;
}

export const SessionCtx = createContext<Session | null>(null);
export function useSession(): Session {
  const s = useContext(SessionCtx);
  if (!s) throw new Error('No session');
  return s;
}

/** Load data, with loading, error and reload. Errors are shown in plain language. */
export function useLoad<R>(load: () => Promise<R>, deps: unknown[] = []) {
  const [data, setData] = useState<R | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    let live = true;
    load().then((d) => { if (live) { setData(d); setError(''); } }, (e) => { if (live) setError(friendly(e)); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps]);
  return { data, error, reload, setData };
}

/** Run an action, keep it from double-firing, and surface a friendly error. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useCallback(async (fn: () => Promise<unknown>, after?: () => void) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await fn(); after?.(); } catch (e) { setError(friendly(e)); } finally { setBusy(false); }
  }, [busy]);
  return { busy, error, setError, run };
}
