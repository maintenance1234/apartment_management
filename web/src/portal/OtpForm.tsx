import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { channel, sendCode, verifyCode, CODE_LENGTH } from '../lib/auth';
import { clean, friendly, isEmail, maskPhone, normalizePhone } from '../lib/validate';
import { isDemo } from '../lib/mode';
import { DEMO_CODE, DEMO_PEOPLE, type DemoSide } from '../lib/demo';
import { firebaseSettings } from '../lib/firebase';

const RESEND_SECONDS = 30;

/**
 * Mobile number (or email, until SMS is connected) + one-time code, on one screen.
 * Signing in only proves who you are. What you may open is decided by the server afterwards.
 */
export function OtpForm({ submitLabel = 'Continue', hint, samples }: { submitLabel?: string; hint: string; /** Which sample people a preview offers: those for one portal, none, or everyone when left out. */ samples?: DemoSide | 'none' }) {
  const id = useId();
  const sms = channel === 'sms';
  const [contact, setContact] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const [focus, setFocus] = useState(false);
  const [busy, setBusy] = useState(false);
  const [contactErr, setContactErr] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const codeRef = useRef<HTMLInputElement>(null);
  const fb = isDemo ? firebaseSettings() : null;
  // with Firebase, the sample numbers only make sense once they're added as Firebase test numbers
  const showSamples = isDemo && (!fb || fb.sampleTestNumbers === true);
  const sampleSent = isDemo && DEMO_PEOPLE.some((p) => p.phone === sentTo);
  const codeNote = !isDemo || !sentTo ? hint
    : !fb ? `Preview: the code is ${DEMO_CODE}.`
    : sampleSent ? 'Test number: enter the code you gave it in Firebase (123456 in the setup guide).'
    : 'Firebase texted a 6-digit code to this number.';

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const normalized = () => (sms ? normalizePhone(contact) : (isEmail(clean(contact, 254).toLowerCase()) ? clean(contact, 254).toLowerCase() : null));

  async function send(preset?: string) {
    const to = preset ?? normalized();
    if (!to) { setContactErr(sms ? 'Enter a valid 10-digit Indian mobile number.' : 'Enter a valid email address.'); return; }
    setBusy(true); setContactErr(''); setCodeErr('');
    try {
      await sendCode(to);
      setSentTo(to); setCode(''); setWait(RESEND_SECONDS);
      codeRef.current?.focus();
    } catch (e) { setContactErr(friendly(e)); } finally { setBusy(false); }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const to = normalized();
    if (!to) { setContactErr(sms ? 'Enter a valid 10-digit Indian mobile number.' : 'Enter a valid email address.'); return; }
    if (sentTo !== to) { setContactErr(sms ? 'Tap Send OTP to get a code on this number.' : 'Tap Send code to get a code at this address.'); return; }
    if (code.length < CODE_LENGTH) { setCodeErr(`Enter all ${CODE_LENGTH} digits.`); return; }
    setBusy(true); setCodeErr('');
    try {
      await verifyCode(to, code);
      // the app's auth listener takes it from here and routes by the server's answer
    } catch (err) {
      const m = friendly(err);
      setCodeErr(/expired|invalid/i.test(m) ? 'That code is wrong or has expired. Check it, or send a new one.' : m);
      setBusy(false);
    }
  }

  const sendLabel = !sentTo ? (sms ? 'Send OTP' : 'Send code') : wait > 0 ? `Resend in 0:${String(wait).padStart(2, '0')}` : 'Resend';
  const contactMsg = contactErr || (sentTo ? `Code sent to ${sms ? maskPhone(sentTo) : sentTo}` : '');
  const boxes = Array.from({ length: CODE_LENGTH }, (_, i) => ({
    digit: code[i] ?? '',
    active: focus && i === Math.min(code.length, CODE_LENGTH - 1),
  }));

  return (
    <form className="p-form" onSubmit={verify} noValidate>
      <div className="p-field">
        <label htmlFor={id + 'c'}>{sms ? 'Mobile number' : 'Email address'}</label>
        <div className={'p-input' + (contactErr ? ' bad' : '')}>
          {sms && <span className="p-cc">+91</span>}
          <input id={id + 'c'} type={sms ? 'tel' : 'email'} inputMode={sms ? 'numeric' : 'email'} autoComplete={sms ? 'tel-national' : 'email'}
            maxLength={sms ? 14 : 254} placeholder={sms ? '98765 43210' : 'you@example.com'} value={contact}
            onChange={(e) => { setContact(e.target.value); setContactErr(''); }}
            aria-invalid={!!contactErr} aria-describedby={id + 'cm'} />
          <button type="button" className="p-send" onClick={() => send()} disabled={busy || wait > 0}>{sendLabel}</button>
        </div>
        <p id={id + 'cm'} role="status" className={'p-msg' + (contactErr ? ' bad' : sentTo ? ' good' : '')}>{contactMsg}</p>
        {showSamples && !sentTo && (
          <div className="p-demo" aria-label="Sample accounts for this preview">
            <span>Try</span>
            {DEMO_PEOPLE.filter((p) => !samples || (samples !== 'none' && p.sides.includes(samples))).map((p) => (
              <button key={p.phone} type="button" onClick={() => { setContact(p.phone.slice(3)); setContactErr(''); void send(p.phone); }} title={p.what}>{p.name.split(' ')[0]}<small>{p.what.split(',')[0]}</small></button>
            ))}
          </div>
        )}
      </div>

      <div className="p-field">
        <label htmlFor={id + 'o'}>One-time code</label>
        <div className="p-otp">
          <div className="p-boxes" aria-hidden="true">
            {boxes.map((b, i) => <div key={i} className={'p-box' + (b.digit ? ' on' : '') + (b.active ? ' active' : '') + (codeErr ? ' bad' : '')}>{b.digit}</div>)}
          </div>
          <input ref={codeRef} id={id + 'o'} className="p-otp-input" type="text" inputMode="numeric" autoComplete="one-time-code"
            maxLength={CODE_LENGTH} value={code} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
            onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH)); setCodeErr(''); }}
            aria-invalid={!!codeErr} aria-describedby={id + 'om'} />
        </div>
        <p id={id + 'om'} role="status" className={'p-msg' + (codeErr ? ' bad' : '')}>{codeErr || codeNote}</p>
      </div>

      <button type="submit" className="p-primary" disabled={busy}>{busy && sentTo ? 'Checking…' : submitLabel}</button>
    </form>
  );
}
