import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { HashRouter, MemoryRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { isConfigured } from './lib/supabase';
import { isDemo } from './lib/mode';
import { embedded } from './lib/nav';
import { currentUser, onAuthChange, signOut as authSignOut, type AuthUser } from './lib/auth';
import { makeApi, myMemberships, myAccess, myName, updateMyName, amPlatformAdmin } from './lib/api';
import type { Access, MyMembership } from './lib/types';
import { dashboardRole } from './lib/roles';
import { SessionCtx, type Session } from './session';
import { canOpen, type TabKey } from './theme';
import { friendly } from './lib/validate';
import { MgmtShell } from './components/MgmtShell';
import { ComingSoon } from './pages/ComingSoon';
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
import { DemoBar } from './portal/DemoBar';
import { PreviewHome } from './portal/PreviewHome';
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

/** The management portal: sidebar shell around the overview, setup wizard and modules. */
function Management({ session }: { session: Session }) {
  return (
    <SessionCtx.Provider value={session}>
      <MgmtShell>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/setup" element={session.role === 'admin' ? <Setup /> : <Navigate to="/" replace />} />
          <Route path="/soon/:key" element={<ComingSoon />} />
          {(Object.keys(PAGES) as TabKey[]).map((k) => {
            const Page = PAGES[k];
            return <Route key={k} path={'/' + k} element={canOpen(k, session.role) ? <Page /> : <Navigate to="/" replace />} />;
          })}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </MgmtShell>
    </SessionCtx.Provider>
  );
}

function Site() {
  const [auth, setAuth] = useState<AuthUser | null | undefined>(undefined);
  const [authTick, setAuthTick] = useState(0);
  const [members, setMembers] = useState<MyMembership[] | null>(null);
  const [access, setAccess] = useState<Access[] | null>(null);
  const [platform, setPlatform] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    currentUser().then(setAuth);
    return onAuthChange((u) => {
      setAuth(u);
      setAuthTick((t) => t + 1);
    });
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
  useEffect(() => { if (auth) { setAccess(null); refresh(); } else { setAccess(null); setMembers(null); setPlatform(false); setName(null); } }, [auth?.id, authTick, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const signOut = useCallback(() => { authSignOut(); }, []);
  const email = auth?.phone || auth?.email || '';
  const mgmt = access?.find((a) => a.portal === 'management' && a.status === 'active');
  const home = access?.find((a) => a.portal === 'resident' && a.status === 'active');
  const residentApi = useMemo(() => (home ? makeApi(home.association_id) : null), [home?.association_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const session = useMemo<Session | null>(() => (auth && mgmt ? {
    mode: isDemo ? 'demo' : 'live', api: makeApi(mgmt.association_id), role: dashboardRole(mgmt.role), memberRole: mgmt.role, userId: auth.id, email, name,
    associationId: mgmt.association_id, associationName: mgmt.apartment_name, flatIds: [], signOut,
    apartmentCode: mgmt.apartment_code, setupCompletedAt: mgmt.setup_completed_at, refresh, hasResident: !!home,
  } : null), [auth, mgmt, email, name, signOut, refresh, home]);

  if (auth === undefined || (auth && !access && !error)) return <div className="p-center p-tone-mgmt" aria-busy="true"><div className="p-spinner" aria-label="Loading" /></div>;
  if (error) return <div className="p-center p-tone-mgmt"><main className="p-card"><p className="w-err" role="alert">{error}</p><button className="p-secondary" type="button" onClick={refresh}>Try again</button></main></div>;
  const list = access ?? [];
  const onb = <Onboarding memberships={members ?? []} email={email} onDone={refresh} signOut={signOut} />;
  const saveName = async (n: string) => { await updateMyName(n); setName(n); };

  return (
    <Animated>
      <Route path="/register" element={!auth ? <RegisterLanding /> : <MyApplications signOut={signOut} />} />
      <Route path="/register/:id" element={!auth ? <RegisterLanding /> : <RegisterWizard authEmail={auth.email ?? ''} authPhone={auth.phone ?? ''} signOut={signOut} />} />
      <Route path="/preview" element={<PreviewHome />} />
      <Route path="/privacy" element={<PolicyPage kind="privacy" />} />
      <Route path="/terms" element={<PolicyPage kind="terms" />} />
      <Route path="/platform" element={!auth ? <Navigate to="/management/login" replace /> : platform ? <PlatformList signOut={signOut} /> : <NotPlatform signOut={signOut} />} />
      <Route path="/platform/:id" element={!auth ? <Navigate to="/management/login" replace /> : platform ? <PlatformDetail signOut={signOut} /> : <NotPlatform signOut={signOut} />} />
      <Route path="/management/login" element={!auth ? <ManagementLogin /> : mgmt ? <Navigate to="/" replace /> : platform ? <Navigate to="/platform" replace /> : <NoAccess portal="management" access={list} email={email} signOut={signOut} onPreviewEnter={refresh} />} />
      <Route path="/resident/login" element={!auth ? <ResidentLogin /> : home ? <Navigate to="/resident" replace /> : <NoAccess portal="resident" access={list} email={email} signOut={signOut} onPreviewEnter={refresh} />} />
      <Route path="/resident/request" element={!auth ? <ResidentLogin note="Sign in first. Then tell us your apartment and flat, and your management will approve it." /> : onb} />
      <Route path="/join/:code" element={!auth ? <ResidentLogin note="Sign in first to request access to your apartment." /> : onb} />
      <Route path="/invite/:token" element={<AcceptInvite signedIn={!!auth} email={email} onAccepted={refresh} signOut={signOut} />} />
      <Route path="/resident/*" element={!auth ? <Navigate to="/resident/login" replace /> : home && residentApi
        ? <ResidentApp api={residentApi} home={home} name={name} contact={email} hasManagement={!!mgmt} signOut={signOut} saveName={saveName} />
        : members?.some((m) => m.portal === 'resident' && m.status === 'pending') ? onb
        : <NoAccess portal="resident" access={list} email={email} signOut={signOut} onPreviewEnter={refresh} />} />
      {/* Everything else is the management portal. */}
      <Route path="/*" element={<ManagementGate auth={!!auth} session={session} hasResident={!!home} platform={platform} pending={!!members?.some((m) => m.status === 'pending')} onb={onb}
        noAccess={<NoAccess portal="management" access={list} email={email} signOut={signOut} onPreviewEnter={refresh} />} />} />
    </Animated>
  );
}

/** Routes with a short crossfade when the area of the site changes (not on every sub-page). */
function Animated({ children }: { children: ReactElement[] }) {
  const loc = useLocation();
  const area = loc.pathname.split('/')[1] === 'resident' ? 'resident' : loc.pathname.split('/')[1] || 'home';
  return <div key={area} className="route-in"><Routes location={loc}>{children}</Routes></div>;
}

function ManagementGate({ auth, session, hasResident, platform, pending, onb, noAccess }: { auth: boolean; session: Session | null; hasResident: boolean; platform: boolean; pending: boolean; onb: ReactElement; noAccess: ReactElement }) {
  const { pathname } = useLocation();
  if (!auth) return <Navigate to={pathname === '/' ? '/register' : '/management/login'} replace />;
  // first login: an administrator sets the apartment up before seeing an empty dashboard
  if (session?.role === 'admin' && !session.setupCompletedAt && pathname === '/') return <Navigate to="/setup" replace />;
  if (session) return <Management session={session} />;
  if (hasResident) return <Navigate to="/resident" replace />;
  if (platform) return <Navigate to="/platform" replace />;
  if (pending) return onb;
  return noAccess;
}

/**
 * In a normal browser tab the site routes on the address (#/path), so links can be shared and Back works.
 * Inside another page (a preview viewer, a file preview) the address isn't ours to change and every
 * address change would look like a link to somewhere else, so there the routes live in the page itself.
 */
const KEEP = 'niket-route';
const startPath = () => {
  try { const k = sessionStorage.getItem(KEEP); if (k && k.startsWith('/')) return k; } catch { /* no storage */ }
  const h = window.location.hash.replace(/^#/, '');
  return h.startsWith('/') ? h : document.documentElement.dataset.start || '/';
};
function RememberRoute() {
  const { pathname, search } = useLocation();
  useEffect(() => { try { sessionStorage.setItem(KEEP, pathname + search); } catch { /* no storage */ } }, [pathname, search]);
  return null;
}

/** Keeps the browser's top bar the colour of the page, and a resident-only preview on the resident side. */
function PageChrome() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const only = document.documentElement.dataset.only;
  useEffect(() => {
    const resident = pathname.startsWith('/resident') || pathname.startsWith('/register') || pathname.startsWith('/invite');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resident ? '#F7F2EC' : '#F6F5F0');
    if (only === 'resident' && !pathname.startsWith('/resident')) navigate('/resident/login', { replace: true });
  }, [pathname, only, navigate]);
  return null;
}

export default function App() {
  const body = isConfigured || isDemo ? <><PageChrome /><Site />{isDemo && <DemoBar />}</> : <NotConnected />;
  return embedded
    ? <MemoryRouter initialEntries={[startPath()]}><RememberRoute />{body}</MemoryRouter>
    : <HashRouter>{body}</HashRouter>;
}
