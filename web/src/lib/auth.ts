// One-time-code sign-in for every part of Niket. Signing in only proves who someone is; which portal they may open
// is decided afterwards by the server (my_access and row-level security), never by the login page.
// In demo mode the same calls run against the in-browser sample apartment; if the preview has Firebase settings,
// the code itself is texted and checked by Firebase, and the verified number is signed in to the sample apartment.
import { supabase } from './supabase';
import { isDemo } from './mode';
import { demoAuth, hydrateFromFirestore } from './demo';
import {
  firebaseSend,
  firebaseSignInWithGoogle,
  firebaseSignOut,
  firebaseVerify,
  onFirebaseAuthChange,
  usingFirebase,
  type AuthPortal,
} from './firebase';

export type Channel = 'sms' | 'email';
/** "sms" once an SMS provider is connected in Supabase (Authentication → Providers → Phone); "email" until then. The preview uses phone numbers. */
export const channel: Channel = isDemo || import.meta.env.VITE_AUTH_CHANNEL === 'sms' ? 'sms' : 'email';
export const CODE_LENGTH = 6;

export interface AuthUser { id: string; email: string | null; phone: string | null }

function client() {
  if (!supabase) throw new Error('Niket is not connected to its database yet, so sign-in is switched off.');
  return supabase;
}

let googleSignInInFlight = false;

/** Sign in with Google via Firebase Authentication popup. */
export async function signInWithGoogle(portal: AuthPortal) {
  googleSignInInFlight = true;
  try {
    const user = await firebaseSignInWithGoogle(portal);
    if (isDemo) {
      demoAuth.signInGoogle(user, portal === 'management' || portal === 'resident' ? portal : undefined);
    }
  } finally {
    googleSignInInFlight = false;
  }
}

/** Preview-only helper to enter Sunrise Residency as admin or resident after signing in with Google. */
export function grantPreviewAccess(portal: 'management' | 'resident') {
  if (isDemo) demoAuth.grantPreviewRole(portal);
}

/** Send a one-time code. `contact` is +91XXXXXXXXXX for SMS or a lower-case email address. */
export async function sendCode(contact: string) {
  if (isDemo) return usingFirebase() ? firebaseSend(contact) : demoAuth.sendCode(contact);
  const auth = client().auth;
  const { error } = channel === 'sms'
    ? await auth.signInWithOtp({ phone: contact, options: { shouldCreateUser: true, channel: 'sms' } })
    : await auth.signInWithOtp({ email: contact, options: { shouldCreateUser: true } });
  if (error) throw error;
}

export async function verifyCode(contact: string, token: string) {
  if (isDemo) {
    if (!usingFirebase()) return demoAuth.verifyCode(contact, token);
    demoAuth.signInVerified(await firebaseVerify(contact, token));
    return;
  }
  const auth = client().auth;
  const { error } = channel === 'sms'
    ? await auth.verifyOtp({ phone: contact, token, type: 'sms' })
    : await auth.verifyOtp({ email: contact, token, type: 'email' });
  if (error) throw error;
}

const toUser = (u: { id: string; email?: string | null; phone?: string | null } | null | undefined): AuthUser | null =>
  u ? { id: u.id, email: u.email || null, phone: u.phone ? '+' + u.phone.replace(/^\+/, '') : null } : null;

/** Who is signed in now (null if nobody). */
export async function currentUser(): Promise<AuthUser | null> {
  if (isDemo) return toUser(demoAuth.user());
  const { data } = await client().auth.getSession();
  return toUser(data.session?.user);
}

/** Call back whenever someone signs in or out. Returns an unsubscribe function. */
export function onAuthChange(cb: (u: AuthUser | null) => void): () => void {
  if (isDemo) {
    const offDemo = demoAuth.onChange(() => cb(toUser(demoAuth.user())));
    const offFb = onFirebaseAuthChange((fbUser) => {
      if (fbUser && !googleSignInInFlight) {
        if (!demoAuth.user()) {
          demoAuth.signInGoogle({
            uid: fbUser.uid,
            email: fbUser.email ?? null,
            name: fbUser.displayName ?? null,
            phone: fbUser.phoneNumber ?? null,
          });
        } else {
          void hydrateFromFirestore();
        }
      }
    });
    return () => { offDemo(); offFb(); };
  }
  const { data } = client().auth.onAuthStateChange((_e, s) => cb(toUser(s?.user)));
  return () => data.subscription.unsubscribe();
}

export function signOut() {
  if (isDemo) { demoAuth.signOut(); void firebaseSignOut(); } else client().auth.signOut();
}
