import { useEffect, useState, type ReactNode } from 'react';
import { TabLayout, TabLink, Alert } from '../components/TabLayout';
import { useSession, useLoad, useAction } from '../session';
import { clean, fmtTime } from '../lib/validate';
import { ROLE_LABEL, ASSIGNABLE } from '../lib/roles';
import type { MemberRole } from '../lib/roles';

export function Settings() {
  const { api, userId } = useSession();
  const [open, setOpen] = useState<string | null>('profile');
  const assoc = useLoad(() => api.association());
  const flats = useLoad(() => api.flats());
  const people = useLoad(() => api.directory());
  const audit = useLoad(() => (open === 'audit' ? api.audit() : Promise.resolve(null)), [open]);
  const [p, setP] = useState({ name: '', locality: '' });
  const [fl, setFl] = useState({ block: '', numbers: '' });
  const [saved, setSaved] = useState('');
  const act = useAction();
  useEffect(() => { if (assoc.data) setP({ name: assoc.data.name, locality: assoc.data.locality ?? '' }); }, [assoc.data]);

  const done = (msg: string, reload: () => void) => () => { setSaved(msg); reload(); };
  const toggle = (id: string) => { setOpen(open === id ? null : id); setSaved(''); act.setError(''); };

  return (
    <TabLayout k="settings" flow={<>Feeds <TabLink to="residents">Residents</TabLink>, <TabLink to="complaints">Complaints</TabLink>, <TabLink to="maintenance">Maintenance</TabLink>, <TabLink to="notices">Notices</TabLink> and <TabLink to="meetings">Meetings</TabLink>.</>}>
      <Alert msg={act.error || assoc.error} />
      {saved && <p className="ok" role="status">{saved}</p>}
      <div style={{ borderTop: '1px solid var(--ink)' }}>
        <Section open={open} onToggle={toggle} id="profile" name="Association profile" summary="Name, locality">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'end' }}>
            <label style={{ flex: '2 1 260px' }}>Name<input maxLength={120} value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
            <label style={{ flex: '1 1 200px' }}>Locality<input maxLength={120} value={p.locality} onChange={(e) => setP({ ...p, locality: e.target.value })} /></label>
            <button type="button" className="btn" disabled={act.busy} onClick={() => { const name = clean(p.name, 120); if (name.length < 2) { act.setError('The name needs at least 2 characters.'); return; }
              act.run(() => api.updateAssociation({ name, locality: clean(p.locality, 120) || null }), done('Saved. Reload to see the new name everywhere.', assoc.reload)); }}>Save</button>
          </div>
        </Section>
        <Section open={open} onToggle={toggle} id="flats" name="Building structure" summary={`${flats.data?.length ?? 0} flats`}>
          <p className="muted" style={{ marginTop: 0 }}>{[...new Set((flats.data ?? []).map((f) => f.block))].sort().map((b) => `Block ${b}: ${(flats.data ?? []).filter((f) => f.block === b).map((f) => f.number).join(', ')}`).join(' · ') || 'No flats yet. Add them so residents can join.'}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'end' }}>
            <label>Block<input maxLength={10} value={fl.block} onChange={(e) => setFl({ ...fl, block: e.target.value })} style={{ width: 90 }} /></label>
            <label style={{ flex: '1 1 260px' }}>Flat numbers, separated by commas<input maxLength={600} value={fl.numbers} onChange={(e) => setFl({ ...fl, numbers: e.target.value })} placeholder="101, 102, 103" /></label>
            <button type="button" className="btn" disabled={act.busy} onClick={() => {
              const block = clean(fl.block, 10).toUpperCase();
              const nums = [...new Set(fl.numbers.split(',').map((n) => clean(n, 10).toUpperCase()).filter(Boolean))];
              if (!block || nums.length === 0) { act.setError('Enter a block and at least one flat number.'); return; }
              if (nums.length > 200) { act.setError('Add at most 200 flats at a time.'); return; }
              act.run(() => api.addFlats(block, nums), done(`Added ${nums.length} ${nums.length === 1 ? 'flat' : 'flats'} to block ${block}.`, () => { setFl({ block: '', numbers: '' }); flats.reload(); }));
            }}>Add flats</button>
          </div>
        </Section>
        <Section open={open} onToggle={toggle} id="roles" name="Committee and roles" summary="Who can do what">
          <p className="muted" style={{ marginTop: 0 }}>Treasurers approve expenses and record payments. Nobody can approve an expense they created.</p>
          <div className="scroll"><table>
            <thead><tr><th>Name</th><th>Flat</th><th>Role</th></tr></thead>
            <tbody>{people.data?.filter((m) => m.status === 'active').map((m) => (
              <tr key={m.membership_id}><td>{m.full_name ?? m.email}</td><td>{m.block ? `${m.block}-${m.number}` : '—'}</td>
                <td>{m.user_id === userId || m.role === 'primary_admin' ? `${ROLE_LABEL[m.role]}${m.user_id === userId ? ' (you)' : ''}` : (
                  // roles only change within a portal; moving someone between management and resident access takes a new invitation
                  <select aria-label={`Role for ${m.full_name ?? m.email}`} value={m.role} disabled={act.busy}
                    onChange={(e) => act.run(() => api.setMember(m.membership_id, { role: e.target.value as MemberRole }), done('Role updated.', people.reload))}>
                    {ASSIGNABLE[m.portal].map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>)}</td></tr>))}</tbody>
          </table></div>
        </Section>
        <Section open={open} onToggle={toggle} id="audit" name="Records and safety" summary="Audit log">
          <p className="muted" style={{ marginTop: 0 }}>Every change is recorded and cannot be edited. Latest 50:</p>
          <Alert msg={audit.error} />
          <div className="scroll"><table>
            <thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead>
            <tbody>{audit.data?.map((a) => {
              const who = people.data?.find((m) => m.user_id === a.actor);
              return <tr key={a.id}><td>{fmtTime(a.at)}</td><td>{who?.full_name ?? who?.email ?? (a.actor ? 'Former member' : 'System')}</td><td>{a.action} · {a.table_name.replace(/_/g, ' ')}</td></tr>;
            })}</tbody>
          </table>{audit.data?.length === 0 && <p className="muted">Nothing recorded yet.</p>}</div>
        </Section>
      </div>
    </TabLayout>
  );
}

// Defined outside Settings so its inputs keep focus while typing.
function Section({ id, name, summary, open, onToggle, children }: { id: string; name: string; summary: string; open: string | null; onToggle: (id: string) => void; children: ReactNode }) {
  return (
    <div style={{ borderBottom: '1px solid color-mix(in oklch, var(--ink) 14%, var(--bg))' }}>
      <h3 style={{ margin: 0 }}>
        <button type="button" aria-expanded={open === id} onClick={() => onToggle(id)}
          style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 24, padding: '20px 0', background: 'none', border: 0, color: 'var(--ink)', font: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
          <span style={{ fontFamily: "'Archivo Black', sans-serif", fontSize: 20, textTransform: 'uppercase' }}>{name}</span>
          <span className="muted">{summary} <span aria-hidden="true" style={{ color: 'var(--accent)' }}>{open === id ? '\u2191' : '\u2193'}</span></span>
        </button>
      </h3>
      {open === id && <div style={{ padding: '0 0 24px' }}>{children}</div>}
    </div>
  );
}
