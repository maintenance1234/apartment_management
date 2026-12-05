import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { clean, isEmail, friendly } from '../lib/validate';
import { Logo } from '../components/Logo';

export function Login() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState('');
  const [error, setError] = useState('');
  const [wait, setWait] = useState(0);
  useEffect(() => { document.title = 'Sign in · Niket'; }, []);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const addr = clean(email, 254).toLowerCase();
    if (!isEmail(addr)) { setError('Enter a valid email address.'); return; }
    setError('');
    const { error } = await supabase!.auth.signInWithOtp({
      email: addr,
      // Send people back to this same site. Supabase only allows redirect URLs on its allow-list.
      options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL, shouldCreateUser: true },
    });
    if (error) { setError(friendly(error)); return; }
    setSent(addr); setWait(60);
  }

  return (
    <div className="card-page">
      <form className="card" onSubmit={submit} noValidate>
        <div style={{ display: 'flex', justifyContent: 'center' }}><Logo /></div>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600 }}>Sign in</h1>
        <p style={{ margin: 0, color: '#5C5A55', lineHeight: 1.5 }}>We'll email you a one-time sign-in link. No password needed.</p>
        <label>Email<input type="email" autoComplete="email" maxLength={254} required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
        <button type="submit" className="btn" disabled={wait > 0}>{wait > 0 ? `Send again in ${wait}s` : 'Email me a sign-in link'}</button>
        {error && <p className="err" role="alert">{error}</p>}
        {sent && <p className="ok" role="status">Check {sent} for a link. It expires in an hour.</p>}
      </form>
    </div>
  );
}
