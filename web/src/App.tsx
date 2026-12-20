import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import type { Session as AuthSession } from '@supabase/supabase-js';
import { supabase, isConfigured } from './lib/supabase';
import { makeLiveApi, myMemberships, myAccess, myName, updateMyName, amPlatformAdmin } from './lib/api';
import { makeDemoApi } from './lib/demo';
import type { Access, MyMembership } from './lib/types';
import { dashboardRole } from './lib/roles';
import { SessionCtx, type Session } from './session';
import { canOpen, type TabKey } from './theme';
import { friendly } from './lib/validate';
import { Onboarding } from './pages/Onboarding';
import { ManagementLogin } from './portal/ManagementLogin';
import { ResidentLogin } from './portal/ResidentLogin';
import { NoAccess } from './portal/NoAccess';
import { AcceptInvite } from './portal/AcceptInvite';
import { ResidentApp } from './portal/resident/ResidentApp';
import { RegisterLanding, MyApplications, PolicyPage } from './portal/register/Register';
import { RegisterWizard } from './portal/register/RegisterWizard';
import { PlatformList, PlatformDetail, NotPlatform } from './portal/platform/Platform';
import { Overview } from './pages/Overview';
import { Setup } from './pages/Setup';
import { NotConnected } from './portal/NotConnected';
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
        <div className="banner" role="note">Development preview: sample data on this computer only. The public site never shows it.</div>
      )}
      <Routes>
        <Route path="/" element={<Overview />} />
        <Route path="/setup" element={session.role === 'admin' ? <Setup /> : <Navigate to="/" replace />} />
        {(Object.keys(PAGES) as TabKey[]).map((k) => {
          const Page = PAGES[k];
          return <Route key={k} path={'/' + k} element={canOpen(k, session.role) ? <Page /> : <Navigate to="/" replace />} />;
        })}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </SessionCtx.Provider>
  );
}

function Live() {
  const [auth, setAuth] = useState<AuthSession | null | undefined>(undefined);
  const [members, setMembers] = useState<MyMembership[] | null>(null);
  const [access, setAccess] = useState<Access[] | null>(null);
  const [platform, setPlatform] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase!.auth.getSession().then(({ data }) => setAuth(data.session));
    const { data } = supabase!.auth.onAuthStateChange((_e, s) => setAuth(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // The server decides which portals this person may open. The routes below only follow that answer;
  // every query is checked again by row-level security, so editing the address or app state gains nothing.
  const refresh = useCallback(async () => {
    setError('');
    try {
      const [a, m, p, n] = await Promise.all([myAccess(), myMemberships(), amPlatformAdmin(), myName()]);
      setAccess(a); setMembers(m); setPlatform(p); setName(n);
    } catch (e) { setError(friendly(e)); }
  }, []);
  useEffect(() => { if (auth) { setAccess(null); refresh(); } else { setAccess(null); setMembers(null); setPlatform(false); } }, [auth?.user.id, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const signOut = useCallback(() => { supabase!.auth.signOut(); }, []);
  const email = auth?.user.email || (auth?.user.phone ? '+' + auth.user.phone.replace(/^\+/, '') : '');
  const mgmt = access?.find((a) => a.portal === 'management' && a.status === 'active');
  const home = access?.find((a) => a.portal === 'resident' && a.status === 'active');
  const residentApi = useMemo(() => (home ? makeLiveApi(home.association_id) : null), [home?.association_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const session = useMemo<Session | null>(() => (auth && mgmt ? {
    mode: 'live', api: makeLiveApi(mgmt.association_id), role: dashboardRole(mgmt.role), userId: auth.user.id, email,
    associationId: mgmt.association_id, associationName: mgmt.apartment_name, flatIds: [], signOut,
    apartmentCode: mgmt.apartment_code, setupCompletedAt: mgmt.setup_completed_at, refresh,
  } : null), [auth, mgmt, email, signOut, refresh]);

  if (auth === undefined || (auth && !access && !error)) return <div className="card-page" aria-busy="true"><p>Loading…</p></div>;
  if (error) return <div className="card-page"><div className="card"><p className="err" role="alert">{error}</p><button className="ghost" type="button" onClick={refresh}>Try again</button></div></div>;
  const list = access ?? [];
  const onb = <Onboarding memberships={members ?? []} email={email} onDone={refresh} signOut={signOut} />;
  const saveName = async (n: string) => { await updateMyName(n); setName(n); };

  return (
    <Routes>
      <Route path="/register" element={!auth ? <RegisterLanding /> : <MyApplications signOut={signOut} />} />
      <Route path="/register/:id" element={!auth ? <RegisterLanding /> : <RegisterWizard authEmail={auth.user.email ?? ''} authPhone={auth.user.phone ?? ''} signOut={signOut} />} />
      <Route path="/privacy" element={<PolicyPage kind="privacy" />} />
      <Route path="/terms" element={<PolicyPage kind="terms" />} />
      <Route path="/platform" element={!auth ? <Navigate to="/management/login" replace /> : platform ? <PlatformList signOut={signOut} /> : <NotPlatform signOut={signOut} />} />
      <Route path="/platform/:id" element={!auth ? <Navigate to="/management/login" replace /> : platform ? <PlatformDetail signOut={signOut} /> : <NotPlatform signOut={signOut} />} />
      <Route path="/management/login" element={!auth ? <ManagementLogin /> : mgmt ? <Navigate to="/" replace /> : platform ? <Navigate to="/platform" replace /> : <NoAccess portal="management" access={list} email={email} signOut={signOut} />} />
      <Route path="/resident/login" element={!auth ? <ResidentLogin /> : home ? <Navigate to="/resident" replace /> : <NoAccess portal="resident" access={list} email={email} signOut={signOut} />} />
      <Route path="/resident/request" element={!auth ? <ResidentLogin note="Sign in first. Then tell us your apartment and flat, and your management will approve it." /> : onb} />
      <Route path="/join/:code" element={!auth ? <ResidentLogin note="Sign in first to request access to your apartment." /> : onb} />
      <Route path="/invite/:token" element={<AcceptInvite signedIn={!!auth} email={email} onAccepted={refresh} signOut={signOut} />} />
      <Route path="/resident/*" element={!auth ? <Navigate to="/resident/login" replace /> : home && residentApi
        ? <ResidentApp api={residentApi} home={home} name={name} contact={email} hasManagement={!!mgmt} signOut={signOut} saveName={saveName} />
        : members?.some((m) => m.portal === 'resident' && m.status === 'pending') ? onb
        : <NoAccess portal="resident" access={list} email={email} signOut={signOut} />} />
      {/* Everything else is the management portal. */}
      <Route path="/*" element={<ManagementGate auth={!!auth} session={session} hasResident={!!home} platform={platform} pending={!!members?.some((m) => m.status === 'pending')} onb={onb}
        noAccess={<NoAccess portal="management" access={list} email={email} signOut={signOut} />} />} />
    </Routes>
  );
}

function ManagementGate({ auth, session, hasResident, platform, pending, onb, noAccess }: { auth: boolean; session: Session | null; hasResident: boolean; platform: boolean; pending: boolean; onb: ReactElement; noAccess: ReactElement }) {
  const { pathname } = useLocation();
  if (!auth) return <Navigate to={pathname === '/' ? '/register' : '/management/login'} replace />;
  // first login: an administrator sets the apartment up before seeing an empty dashboard
  if (session?.role === 'admin' && !session.setupCompletedAt && pathname === '/') return <Navigate to="/setup" replace />;
  if (session) return <Shell session={session} />;
  if (hasResident) return <Navigate to="/resident" replace />;
  if (platform) return <Navigate to="/platform" replace />;
  if (pending) return onb;
  return noAccess;
}

const DEMO_HOME: Access = { association_id: 'demo', apartment_name: 'Sunrise Residency (demo)', apartment_code: 'NKT-DEMO0001', portal: 'resident', role: 'owner',
  status: 'active', flat_id: 'f1', block: 'A', number: '302', setup_step: null, setup_completed_at: null };

/** Sample data only on a developer's own machine, never on the public site. */
function Demo() {
  const session = useMemo<Session>(() => ({
    mode: 'demo', api: makeDemoApi(), role: 'admin', userId: 'demo-user', email: 'demo@niket', associationId: 'demo',
    associationName: 'Sunrise Residency (demo)', flatIds: [], signOut: () => {},
  }), []);
  return (
    <Routes>
      <Route path="/management/login" element={<ManagementLogin />} />
      <Route path="/resident/login" element={<ResidentLogin />} />
      <Route path="/register" element={<RegisterLanding />} />
      <Route path="/privacy" element={<PolicyPage kind="privacy" />} />
      <Route path="/terms" element={<PolicyPage kind="terms" />} />
      <Route path="/resident/*" element={<ResidentApp api={session.api} home={DEMO_HOME} name="Priya Nair" contact="priya@example.com" hasManagement signOut={() => {}} saveName={async () => {}} />} />
      <Route path="/*" element={<Shell session={session} />} />
    </Routes>
  );
}

export default function App() {
  return <HashRouter>{isConfigured ? <Live /> : import.meta.env.DEV ? <Demo /> : <NotConnected />}</HashRouter>;
}
