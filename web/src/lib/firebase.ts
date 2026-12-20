// Firebase phone sign-in for the preview (sample apartment data, real one-time codes).
// The live site signs in through Supabase; this file is only used when the preview finds Firebase settings.
//
// Settings come from VITE_FIREBASE_* variables (npm run dev) or from firebase-config.json next to the page
// (the localhost preview package). A Firebase web config is meant to be public: it only names the project.
import type { Auth, ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';

export interface FirebaseSettings {
  apiKey: string; authDomain: string; projectId: string; appId: string;
  /** Set true once the sample accounts' numbers are added as test numbers in Firebase, to show the sample chips. */
  sampleTestNumbers?: boolean;
}

let settings: FirebaseSettings | null = null;
export const firebaseSettings = () => settings;
export const usingFirebase = () => settings !== null;

const valid = (c: Partial<FirebaseSettings> | null | undefined): c is FirebaseSettings =>
  !!c && typeof c.apiKey === 'string' && /^AIza[0-9A-Za-z_-]{30,}$/.test(c.apiKey)
  && typeof c.authDomain === 'string' && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(c.authDomain)
  && typeof c.projectId === 'string' && /^[a-z0-9-]{4,40}$/.test(c.projectId)
  && typeof c.appId === 'string' && /^\d+:\d+:web:[0-9a-f]+$/i.test(c.appId);

/** Looks for Firebase settings once, before the app starts. Never throws: without settings the preview keeps its built-in sign-in. */
export async function loadFirebaseSettings(): Promise<void> {
  const env = import.meta.env;
  const fromEnv = { apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID,
    sampleTestNumbers: env.VITE_FIREBASE_SAMPLE_TEST_NUMBERS === '1' };
  if (valid(fromEnv)) { settings = fromEnv; return; }
  if (!/^https?:$/.test(window.location.protocol)) return;
  try {
    const r = await fetch('./firebase-config.json', { cache: 'no-store' });
    if (!r.ok) return;
    const c = (await r.json()) as Partial<FirebaseSettings>;
    if (valid(c)) settings = { apiKey: c.apiKey, authDomain: c.authDomain, projectId: c.projectId, appId: c.appId, sampleTestNumbers: c.sampleTestNumbers === true };
    else console.warn('firebase-config.json was found but is incomplete; using the built-in preview sign-in.');
  } catch { /* no config file: built-in preview sign-in */ }
}

/** An error whose message is written for the person signing in. */
export class SignInError extends Error { userMessage: string; constructor(m: string) { super(m); this.userMessage = m; } }

const host = () => window.location.hostname;
function explain(e: unknown): SignInError {
  const code = (e as { code?: string })?.code ?? '';
  const m: Record<string, string> = {
    'auth/invalid-phone-number': 'Enter a valid 10-digit Indian mobile number.',
    'auth/missing-phone-number': 'Enter your mobile number.',
    'auth/too-many-requests': 'Too many attempts from this device. Wait a few minutes and try again.',
    'auth/quota-exceeded': 'The Firebase project has used up its texts for today. Try a test number, or try again tomorrow.',
    'auth/invalid-verification-code': 'That code is wrong. Check it, or send a new one.',
    'auth/code-expired': 'That code has expired. Send a new one.',
    'auth/missing-verification-code': 'Enter the 6-digit code.',
    'auth/operation-not-allowed': 'Phone sign-in is switched off in Firebase. Turn on Authentication → Sign-in method → Phone.',
    'auth/billing-not-enabled': 'Real texts need billing on the Firebase project. Test numbers work without it.',
    'auth/invalid-api-key': 'The apiKey in firebase-config.json is wrong. Copy the web app settings from Firebase again.',
    'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'The apiKey in firebase-config.json is wrong. Copy the web app settings from Firebase again.',
    'auth/network-request-failed': 'Could not reach Firebase. Check your internet connection.',
    'auth/unauthorized-domain': `Firebase doesn't allow sign-in from ${host()}. Add it under Authentication → Settings → Authorized domains.`,
    'auth/invalid-app-credential': `Firebase won't text real numbers from ${host()}. Use a test number added in Firebase, or a real domain.`,
    'auth/captcha-check-failed': `Firebase's robot check failed on ${host()}. Use a test number added in Firebase, or reload and try again.`,
    'auth/admin-restricted-operation': 'This Firebase project only allows existing users. Check the project\'s user settings.',
  };
  if (m[code]) return new SignInError(m[code]);
  if (/region|sms.*(not|un)allowed|SMS_REGION/i.test(String((e as Error)?.message))) return new SignInError('Firebase isn\'t allowed to text India yet. Set Authentication → Settings → SMS region policy.');
  return new SignInError(code ? `Firebase couldn't sign you in (${code.replace('auth/', '')}).` : 'Firebase couldn\'t sign you in. Try again.');
}

let auth: Auth | null = null;
let verifier: RecaptchaVerifier | null = null;
let pending: { phone: string; confirmation: ConfirmationResult } | null = null;

async function ready() {
  if (auth) return auth;
  if (!settings) throw new SignInError('Firebase is not set up for this preview.');
  const [{ initializeApp }, fa] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
  const { sampleTestNumbers: _ignored, ...config } = settings;
  auth = fa.getAuth(initializeApp(config, 'niket-preview'));
  auth.languageCode = 'en';
  return auth;
}

// Firebase's invisible robot check needs an element that React never re-renders.
function holder() {
  let el = document.getElementById('niket-recaptcha');
  if (!el) { el = document.createElement('div'); el.id = 'niket-recaptcha'; document.body.appendChild(el); }
  return el;
}

/** Ask Firebase to text a code to +91XXXXXXXXXX. */
export async function firebaseSend(phone: string) {
  const a = await ready();
  const { RecaptchaVerifier, signInWithPhoneNumber } = await import('firebase/auth');
  try {
    verifier ??= new RecaptchaVerifier(a, holder(), { size: 'invisible' });
    pending = { phone, confirmation: await signInWithPhoneNumber(a, phone, verifier) };
  } catch (e) {
    try { verifier?.clear(); } catch { /* already gone */ }
    verifier = null; holder().replaceChildren();
    throw explain(e);
  }
}

/** Check the code with Firebase. Returns the verified phone number. */
export async function firebaseVerify(phone: string, code: string): Promise<string> {
  if (!pending || pending.phone !== phone) throw new SignInError('Tap Send OTP to get a code on this number.');
  try {
    const cred = await pending.confirmation.confirm(code);
    pending = null;
    return cred.user.phoneNumber ?? phone;
  } catch (e) { throw explain(e); }
}

export async function firebaseSignOut() {
  pending = null;
  if (!auth) return;
  const { signOut } = await import('firebase/auth');
  await signOut(auth).catch(() => undefined);
}
