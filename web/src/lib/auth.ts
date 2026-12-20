// One-time-code sign-in for both portals. Both use the same Supabase sign-in; which portal a person may
// open is decided afterwards by the database (my_access and row-level security), never by the login page.
import { supabase } from './supabase';

export type Channel = 'sms' | 'email';
/** "sms" once an SMS provider is connected in Supabase (Authentication → Providers → Phone); "email" until then. */
export const channel: Channel = import.meta.env.VITE_AUTH_CHANNEL === 'sms' ? 'sms' : 'email';
export const CODE_LENGTH = 6;

function client() {
  if (!supabase) throw new Error('Niket is not connected to its database yet, so sign-in is switched off.');
  return supabase;
}

/** Send a one-time code. `contact` is +91XXXXXXXXXX for SMS or a lower-case email address. */
export async function sendCode(contact: string) {
  const auth = client().auth;
  const { error } = channel === 'sms'
    ? await auth.signInWithOtp({ phone: contact, options: { shouldCreateUser: true, channel: 'sms' } })
    : await auth.signInWithOtp({ email: contact, options: { shouldCreateUser: true } });
  if (error) throw error;
}

export async function verifyCode(contact: string, token: string) {
  const auth = client().auth;
  const { error } = channel === 'sms'
    ? await auth.verifyOtp({ phone: contact, token, type: 'sms' })
    : await auth.verifyOtp({ email: contact, token, type: 'email' });
  if (error) throw error;
}
