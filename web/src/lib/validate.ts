// Input checks shared by every form. The database enforces the same limits again, so these
// exist to give people a clear message before a request is sent, not as the only line of defence.

/** Trim, drop control characters (keeping newlines when allowed) and cap the length. */
export function clean(v: unknown, max: number, multiline = false): string {
  const s = String(v ?? '');
  const stripped = multiline ? s.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '') : s.replace(/[\u0000-\u001F\u007F]/g, '');
  return stripped.trim().slice(0, max);
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
export const isEmail = (s: string) => s.length <= 254 && EMAIL.test(s);
export const isISODate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

const MAX_UPLOAD = 10 * 1024 * 1024;
const TYPES: Record<string, string[]> = { 'application/pdf': ['pdf'], 'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'] };

/** Check the declared type, the extension and the file's first bytes all agree. */
export async function checkUpload(f: File): Promise<{ ok: true; ext: 'pdf' | 'jpg' | 'png' } | { ok: false; error: string }> {
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  const allowed = TYPES[f.type];
  if (!allowed || !allowed.includes(ext)) return { ok: false, error: 'Only PDF, JPG or PNG files are allowed.' };
  if (f.size === 0) return { ok: false, error: 'That file is empty.' };
  if (f.size > MAX_UPLOAD) return { ok: false, error: 'That file is over 10 MB.' };
  const head = new Uint8Array(await f.slice(0, 8).arrayBuffer());
  const magic = sniff(head);
  if (magic !== f.type) return { ok: false, error: "The file's contents don't match its type." };
  return { ok: true, ext: f.type === 'application/pdf' ? 'pdf' : f.type === 'image/png' ? 'png' : 'jpg' };
}

export function sniff(b: Uint8Array): string | null {
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  return null;
}

/** CSV cell that is safe to open in Excel: quoted when needed, formulas neutralised. */
export function csvCell(v: unknown): string {
  let t = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return /[",\n\r']/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

/** Turn database errors into something a person can act on, without leaking internals. */
export function friendly(e: unknown): string {
  const own = (e as { userMessage?: string })?.userMessage;
  if (own) return own; // already written for the person reading it
  const m = (e as { message?: string })?.message || String(e);
  if (/row-level security|permission denied/i.test(m)) return "You don't have permission to do that.";
  if (/check constraint|violates/i.test(m)) return 'Some of those details are not valid. Check the lengths and try again.';
  if (/duplicate key/i.test(m)) return 'That already exists.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Could not reach the server. Check your connection.';
  if (m.length < 120 && !/sql|relation|column|function|syntax/i.test(m)) return m; // our own messages from the database
  return 'Something went wrong. Please try again.';
}

export const inr = (n: number) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const fmtTime = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Indian mobile number in E.164 form (+91XXXXXXXXXX), or null. Accepts spaces, dashes and a leading 91 or +91. */
export function normalizePhone(v: string): string | null {
  const d = v.replace(/\D/g, '');
  const n = d.length === 12 && d.startsWith('91') ? d.slice(2) : d;
  return /^[6-9]\d{9}$/.test(n) ? '+91' + n : null;
}

/** "+91 98xxx xx210": enough to recognise your own number without showing all of it. */
export const maskPhone = (e164: string) => `+91 ${e164.slice(3, 5)}xxx xx${e164.slice(-3)}`;

type Invitee = { ok: true; name: string; phone: string | null; email: string | null } | { ok: false; error: string };

/**
 * Check the name and contact details every invitation form asks for. `beforeContact` is a message for a
 * field the form owns (such as the flat); it is reported after the name and before the phone and email.
 */
export function checkInvitee(f: { full_name: string; phone: string; email: string }, beforeContact: string | null = null): Invitee {
  const name = clean(f.full_name, 80);
  const phone = f.phone ? normalizePhone(f.phone) : null;
  const email = f.email ? clean(f.email, 254).toLowerCase() : null;
  if (name.length < 2) return { ok: false, error: 'Enter their full name.' };
  if (beforeContact) return { ok: false, error: beforeContact };
  if (f.phone && !phone) return { ok: false, error: 'Enter a valid 10-digit mobile number.' };
  if (email && !isEmail(email)) return { ok: false, error: 'Enter a valid email address.' };
  if (!phone && !email) return { ok: false, error: 'Add a mobile number or an email address.' };
  return { ok: true, name, phone, email };
}
