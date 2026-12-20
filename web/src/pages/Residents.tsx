import { useState } from 'react';
import { TabLayout, TabLink, Status, Alert, GREEN, AMBER, RED } from '../components/TabLayout';
import { ROLE_LABEL } from '../lib/roles';
import { useSession, useLoad, useAction } from '../session';
import { clean } from '../lib/validate';

export function Residents() {
  const { api, role, mode } = useSession();
  const admin = role === 'admin';
  const people = useLoad(() => api.directory());
  const [invite, setInvite] = useState<string | null>(null);
  const [copied, setCopied] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const act = useAction();
  const link = invite ? `${window.location.origin}${import.meta.env.BASE_URL}#/join/${invite}` : '';
  const pending = (people.data ?? []).filter((p) => p.status === 'pending');
  const active = (people.data ?? []).filter((p) => p.status === 'active');

  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied('Copied'); } catch { setCopied('Select the link and copy it'); }
  }

  return (
    <TabLayout k="residents"
      flow={<>Uses blocks, flats and resident rules from <TabLink to="settings">Settings</TabLink>. Feeds <TabLink to="complaints">Complaints</TabLink>, <TabLink to="notices">Notices</TabLink>, <TabLink to="finance">Finance</TabLink> and <TabLink to="meetings">Meetings</TabLink>.</>}
      primary={admin ? <button type="button" className="btn" aria-expanded={!!invite} onClick={() => invite ? setInvite(null) : act.run(async () => setInvite(await api.inviteCode()))}>Invite residents</button> : undefined}>
      {invite && (
        <div className="panel" aria-live="polite">
          <label style={{ flex: '1 1 360px' }}>Invite link for new residents<input readOnly value={link} onFocus={(e) => e.target.select()} /></label>
          <button type="button" className="ghost" onClick={copy}>{copied || 'Copy link'}</button>
          <button type="button" className="ghost" disabled={act.busy} onClick={() => act.run(async () => { setInvite(await api.rotateInvite()); setCopied(''); })}>Make a new link</button>
          <p className="muted" style={{ margin: 0, flexBasis: '100%', fontSize: 13 }}>Share it in your residents' group. New sign-ups wait here until an admin approves them. Making a new link stops the old one working.{mode === 'demo' ? ' (Demo: this link does nothing.)' : ''}</p>
        </div>
      )}
      <Alert msg={act.error || people.error} />
      <h2 style={{ marginBottom: 8 }}>Waiting for approval · {pending.length}</h2>
      <div className="section">
        {pending.map((p) => (
          <div key={p.membership_id} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, alignItems: 'center', padding: '16px 0', borderBottom: '1px solid color-mix(in oklch, var(--ink) 14%, var(--bg))' }}>
            <span><strong style={{ fontWeight: 600 }}>{p.full_name ?? p.email}</strong> · {p.block}-{p.number} · {p.occupancy}
              {p.correction_note && <em style={{ color: 'var(--accent)' }}> · asked to correct: {p.correction_note}</em>}</span>
            {admin && (
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input aria-label={`What should ${p.full_name ?? 'they'} correct?`} maxLength={200} placeholder="What to correct" value={notes[p.membership_id] ?? ''} onChange={(e) => setNotes({ ...notes, [p.membership_id]: e.target.value })} />
                <button type="button" className="ghost" disabled={act.busy} onClick={() => { const n = clean(notes[p.membership_id], 200); if (!n) { act.setError('Say what needs correcting.'); return; } act.run(() => api.setMember(p.membership_id, { correction_note: n }), people.reload); }}>Ask to correct</button>
                <button type="button" className="ghost" disabled={act.busy} onClick={() => act.run(() => api.setMember(p.membership_id, { status: 'rejected' }), people.reload)}>Decline</button>
                <button type="button" className="ghost" disabled={act.busy} onClick={() => act.run(() => api.setMember(p.membership_id, { status: 'active', correction_note: null }), people.reload)}>Approve</button>
              </span>
            )}
          </div>))}
        {people.data && pending.length === 0 && <p className="ok" style={{ padding: '16px 0' }}>Nobody is waiting for approval.</p>}
        {!admin && pending.length > 0 && <p className="muted">Only an admin can approve new residents.</p>}
      </div>
      <h2 style={{ marginBottom: 16 }}>Directory</h2>
      <div className="scroll"><table>
        <thead><tr><th>Flat</th><th>Name</th><th>Email</th><th>Lives as</th><th>Role</th><th>Status</th></tr></thead>
        <tbody>{active.map((p) => (
          <tr key={p.membership_id}><td>{p.block ? `${p.block}-${p.number}` : '—'}</td><td>{p.full_name ?? '—'}</td><td>{p.email ?? '—'}</td><td>{p.occupancy ?? '—'}</td><td>{ROLE_LABEL[p.role]}</td>
            <td><Status color={p.status === 'active' ? GREEN : p.status === 'pending' ? AMBER : RED}>{p.status}</Status></td></tr>))}</tbody>
      </table></div>
    </TabLayout>
  );
}
