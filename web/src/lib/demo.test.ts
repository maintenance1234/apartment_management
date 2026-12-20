import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The preview's sample apartment lives in the browser. These tests stand in for two browser tabs: both share
// one localStorage, each has its own sessionStorage, and each loads its own copy of the module.

type Listener = (e: { storageArea: unknown; key: string; newValue: string | null }) => void;

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() };
}

let shared: ReturnType<typeof memoryStorage>;

async function openTab(session = memoryStorage()) {
  const listeners: Listener[] = [];
  vi.stubGlobal('window', { localStorage: shared, sessionStorage: session, addEventListener: (_: string, f: Listener) => listeners.push(f) });
  vi.resetModules();
  const demo = await import('./demo');
  /** Tell this tab that another tab saved the shared data, as the browser does. */
  const hearOtherTab = () => listeners.forEach((f) => f({ storageArea: shared, key: 'niket-demo-data-v3', newValue: shared.getItem('niket-demo-data-v3') }));
  return { ...demo, hearOtherTab, session };
}

const PRIYA = '+919876543210';
const ARJUN = '+919123456789';

beforeEach(() => { shared = memoryStorage(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

async function signIn(tab: Awaited<ReturnType<typeof openTab>>, phone: string, code = tab.DEMO_CODE) {
  const done = tab.demoAuth.verifyCode(phone, code);
  const result = done.then(() => null, (e: Error) => e);
  await vi.advanceTimersByTimeAsync(500);
  return result;
}

describe('preview sign-in', () => {
  it('starts signed out on a sample apartment', async () => {
    const tab = await openTab();
    expect(tab.demoAuth.user()).toBeNull();
    expect(tab.DEMO_PEOPLE.map((p) => p.phone)).toContain(PRIYA);
  });

  it('rejects a wrong code and an invalid number', async () => {
    const tab = await openTab();
    expect((await signIn(tab, PRIYA, '000000'))?.message).toMatch(/wrong or has expired/);
    const send = tab.demoAuth.sendCode('12345').then(() => null, (e: Error) => e);
    await vi.advanceTimersByTimeAsync(500);
    expect((await send)?.message).toMatch(/valid 10-digit/);
    expect(tab.demoAuth.user()).toBeNull();
  });

  it('signs in a sample person with the preview code', async () => {
    const tab = await openTab();
    expect(await signIn(tab, PRIYA)).toBeNull();
    expect(tab.demoAuth.user()?.name).toBe('Priya Sharma');
  });
});

describe('several browser tabs', () => {
  it('opens a new tab already signed in as the last person to sign in', async () => {
    const first = await openTab();
    await signIn(first, ARJUN);
    const second = await openTab();
    expect(second.demoAuth.user()?.name).toBe('Arjun Rao');
  });

  it('lets two tabs be two different people', async () => {
    const admin = await openTab();
    await signIn(admin, PRIYA);
    const resident = await openTab();
    await signIn(resident, ARJUN);
    expect(resident.demoAuth.user()?.name).toBe('Arjun Rao');
    // reloading the first tab brings back its own person, not the one who signed in last
    expect((await openTab(admin.session)).demoAuth.user()?.name).toBe('Priya Sharma');
  });

  it('shows a change made in one tab in the other', async () => {
    const a = await openTab();
    await signIn(a, ARJUN);
    const b = await openTab();
    const changed = vi.fn();
    a.demoAuth.onChange(changed);
    await b.updateMyName('Arjun R. Rao');
    a.hearOtherTab();
    expect(changed).toHaveBeenCalled();
    expect(await a.myName()).toBe('Arjun R. Rao');
  });

  it('opens signed out after signing out, and resets to the sample apartment for everyone', async () => {
    const a = await openTab();
    await signIn(a, ARJUN);
    a.demoAuth.signOut();
    expect((await openTab()).demoAuth.user()).toBeNull();

    const b = await openTab();
    await signIn(b, ARJUN);
    await b.updateMyName('Changed');
    b.resetDemo();
    expect(b.demoAuth.user()).toBeNull();
    const c = await openTab();
    await signIn(c, ARJUN);
    expect(await c.myName()).toBe('Arjun Rao');
  });
});
