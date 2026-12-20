import { describe, it, expect } from 'vitest';
import { clean, csvCell, toCsv, isEmail, sniff, checkUpload, friendly, isISODate, checkInvitee } from './validate';

describe('clean', () => {
  it('strips control characters and caps length', () => {
    expect(clean('  hi\u0000there\u001b  ', 100)).toBe('hithere');
    expect(clean('abcdef', 3)).toBe('abc');
    expect(clean('a\nb', 10)).toBe('ab');
    expect(clean('a\nb', 10, true)).toBe('a\nb');
    expect(clean(null, 5)).toBe('');
  });
});

describe('csv', () => {
  it('neutralises spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('+1')).toBe(`"'+1"`);
    expect(csvCell('-2')).toBe(`"'-2"`);
    expect(csvCell('@SUM')).toBe(`"'@SUM"`);
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(toCsv([['a', 1], ['b', 2]])).toBe('a,1\r\nb,2');
  });
});

describe('formats', () => {
  it('checks emails and dates', () => {
    expect(isEmail('ravi@example.com')).toBe(true);
    expect(isEmail('nope')).toBe(false);
    expect(isEmail('a b@c.com')).toBe(false);
    expect(isISODate('2026-12-06')).toBe(true);
    expect(isISODate('06/12/2026')).toBe(false);
  });
});

describe('uploads', () => {
  const file = (bytes: number[], name: string, type: string, pad = 0) =>
    new File([new Uint8Array([...bytes, ...new Array(pad).fill(0)])], name, { type });
  it('recognises real file signatures', () => {
    expect(sniff(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBe('application/pdf');
    expect(sniff(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe('image/png');
    expect(sniff(new Uint8Array([0x3c, 0x68, 0x74, 0x6d]))).toBe(null);
  });
  it('accepts a real PDF', async () => {
    expect(await checkUpload(file([0x25, 0x50, 0x44, 0x46], 'minutes.pdf', 'application/pdf', 20))).toEqual({ ok: true, ext: 'pdf' });
  });
  it('rejects HTML pretending to be a PDF', async () => {
    const r = await checkUpload(file([0x3c, 0x68, 0x74, 0x6d, 0x6c], 'evil.pdf', 'application/pdf'));
    expect(r.ok).toBe(false);
  });
  it('rejects wrong types and mismatched extensions', async () => {
    expect((await checkUpload(file([0x3c], 'x.html', 'text/html'))).ok).toBe(false);
    expect((await checkUpload(file([0x25, 0x50, 0x44, 0x46], 'x.png', 'application/pdf'))).ok).toBe(false);
  });
  it('rejects files over 10 MB', async () => {
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.pdf', { type: 'application/pdf' });
    expect(await checkUpload(big)).toEqual({ ok: false, error: 'That file is over 10 MB.' });
  });
});

describe('friendly errors', () => {
  it('hides database internals', () => {
    expect(friendly({ message: 'new row violates row-level security policy for table "notices"' })).toBe("You don't have permission to do that.");
    expect(friendly({ message: 'relation "public.x" does not exist' })).toBe('Something went wrong. Please try again.');
    expect(friendly({ message: 'You cannot approve an expense you created' })).toBe('You cannot approve an expense you created');
  });
});

import { normalizePhone, maskPhone } from './validate';
describe('normalizePhone', () => {
  it('accepts Indian mobile numbers in common forms', () => {
    expect(normalizePhone('98765 43210')).toBe('+919876543210');
    expect(normalizePhone('+91 98765-43210')).toBe('+919876543210');
    expect(normalizePhone('919876543210')).toBe('+919876543210');
  });
  it('refuses landlines, short numbers and other countries', () => {
    expect(normalizePhone('0801234567')).toBeNull();
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('+44 7911 123456')).toBeNull();
    expect(normalizePhone('5876543210')).toBeNull();
  });
  it('masks most of the number', () => expect(maskPhone('+919876543210')).toBe('+91 98xxx xx210'));
});

describe('checkInvitee', () => {
  const ok = { full_name: '  Asha Nair ', phone: '98765 43210', email: 'Asha@Example.com' };
  it('returns cleaned values', () => {
    expect(checkInvitee(ok)).toEqual({ ok: true, name: 'Asha Nair', phone: '+919876543210', email: 'asha@example.com' });
  });
  it('accepts a phone or an email alone', () => {
    expect(checkInvitee({ ...ok, email: '' })).toMatchObject({ ok: true, email: null });
    expect(checkInvitee({ ...ok, phone: '' })).toMatchObject({ ok: true, phone: null });
  });
  it('reports problems in order: name, the form\'s own field, phone, email, no contact', () => {
    expect(checkInvitee({ ...ok, full_name: 'A' }, 'Choose their block and flat.')).toEqual({ ok: false, error: 'Enter their full name.' });
    expect(checkInvitee({ ...ok, phone: '123' }, 'Choose their block and flat.')).toEqual({ ok: false, error: 'Choose their block and flat.' });
    expect(checkInvitee({ ...ok, phone: '123' })).toEqual({ ok: false, error: 'Enter a valid 10-digit mobile number.' });
    expect(checkInvitee({ ...ok, email: 'nope' })).toEqual({ ok: false, error: 'Enter a valid email address.' });
    expect(checkInvitee({ ...ok, phone: '', email: '' })).toEqual({ ok: false, error: 'Add a mobile number or an email address.' });
  });
});
