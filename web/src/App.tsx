import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import type { Session as AuthSession } from '@supabase/supabase-js';
import { supabase, isConfigured } from './lib/supabase';
import { makeLiveApi, myMemberships } from './lib/api';
import { makeDemoApi } from './lib/demo';
import type { MyMembership } from './lib/types';
import { SessionCtx, type Session } from './session';
import { canOpen, type TabKey } from './theme';
import { friendly } from './lib/validate';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
import { Onboarding } from './pages/Onboarding';
import { Complaints } from './pages/Complaints';
import { Maintenance } from './pages/Maintenance';
import { Vendors } from './pages/Vendors';
import { Finance } from './pages/Finance';
import { Notices } from './pages/Notices';
import { Meetings } from './pages/Meetings';
import { Documents } from './pages/Documents';
import { Residents } from './pages/Residents';
import { Settings } from './pages/Settings';

const PAGES: Record<TabKey, () => ReactElement> = {
  complaints: Complaints, maintenance: Maintenance, vendors: Vendors, finance: Finance, notices: Notices,
  meetings: Meetings, documents: Documents, residents: Residents, settings: Settings,
};

function Shell({ session }: { session: Session }) {
  return (
    <SessionCtx.Provider value={session}>
      {session.mode === 'demo' && (
        <div className="banner" role="note">Demo mode: sample data, kept only in this browser tab. Connect Supabase to go live.</div>
      )}
      <Routes>
        <Route path="/" element={<Landing />} />
        {(Object.keys(PAGES) as TabKey[]).map((k) => {
          const Page = PAGES[k];
          return <Route key={k} path={'/' + k} element={canOpen(k, session.role) ? <Page /> : <Navigate to="/" replace />} />;
        })}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </SessionCtx.Provider>
  );
}

function Demo() {
  const session = useMemo<Session>(() => ({
    mode: 'demo', api: makeDemoApi(), role: 'admin', userId: 'demo-user', email: 'demo@niket', associationId: 'demo',
    associationName: 'Sunrise Residency (demo)', flatIds: [], signOut: () => {},
  }), []);
  return <Shell session={session} />;
}

function Live() {
  const [auth, setAuth] = useState<AuthSession | null | undefined>(undefined);
  const [members, setMembers] = useState<MyMembership[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase!.auth.getSession().then(({ data }) => setAuth(data.session));
    const { data } = supabase!.auth.onAuthStateChange((_e, s) => setAuth(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const refresh = useCallback(() => {
    setMembers(null);
    myMemberships().then(setMembers, (e) => setError(friendly(e)));
  }, []);
  useEffect(() => { if (auth) refresh(); else setMembers(null); }, [auth?.user.id, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const signOut = useCallback(() => { supabase!.auth.signOut(); }, []);
  const active = members?.find((m) => m.status === 'active');

  const session = useMemo<Session | null>(() => (auth && active ? {
    mode: 'live', api: makeLiveApi(active.association_id), role: active.role, userId: auth.user.id, email: auth.user.email ?? '',
    associationId: active.association_id, associationName: active.association?.name ?? 'Your association',
    flatIds: members!.filter((m) => m.status === 'active' && m.association_id === active.association_id && m.flat_id).map((m) => m.flat_id!), signOut,
  } : null), [auth, active, members, signOut]);

  if (auth === undefined || (auth && !members && !error)) return <div className="card-page" aria-busy="true"><p>Loading…</p></div>;
  if (error) return <div className="card-page"><div className="card"><p className="err" role="alert">{error}</p><button className="ghost" type="button" onClick={refresh}>Try again</button></div></div>;
  if (!auth) return <Routes><Route path="*" element={<Login />} /></Routes>;
  if (!session) {
    const onb = <Onboarding memberships={members!} email={auth.user.email ?? ''} onDone={refresh} signOut={signOut} />;
    return <Routes><Route path="/join/:code" element={onb} /><Route path="*" element={onb} /></Routes>;
  }
  return <Shell session={session} />;
}

export default function App() {
  return <HashRouter>{isConfigured ? <Live /> : <Demo />}</HashRouter>;
}
