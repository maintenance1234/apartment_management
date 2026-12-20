import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { TabLayout, Alert } from '../components/TabLayout';
import { useSession, useLoad, useAction } from '../session';
import { fmtTime } from '../lib/validate';
import { ROLE_LABEL, ASSIGNABLE } from '../lib/roles';
import type { MemberRole } from '../lib/roles';

export function Settings() {
  const { api, userId } = useSession();
  const [open, setOpen] = useState<string | null>('profile');
  const assoc = useLoad(() => api.association());
  const flats = useLoad(() => api.flats());
  const people = useLoad(() => api.directory());
  const audit = useLoad(() => (open === 'audit' ? api.audit() : Promise.resolve(null)), [open]);
  const [saved, setSaved] = useState('');
  const act = useAction();

  const done = (msg: string, reload: () => void) => () => { setSaved(msg); reload(); };
  const toggle = (id: string) => { setOpen(open === id ? null : id); setSaved(''); act.setError(''); };

  return (
    <TabLayout k="settings">
      <Alert msg={act.error || assoc.error} />
      {saved && <p className="ok" role="status">{saved}</p>}
      <div>
        <Section open={open} onToggle={toggle} id="profile" name="Apartment details and structure" summary={`${flats.data?.length ?? 0} flats`}>
          <p className="muted" style={{ marginTop: 0 }}>Name, address, contact details, towers, floors and flats are managed in Apartment setup, so they stay in one place.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link className="ghost" to="/setup?step=1">Edit apartment details</Link>
            <Link className="ghost" to="/setup?step=2">Edit towers and floors</Link>
            <Link className="ghost" to="/setup?step=3">Edit flats</Link>
            <Link className="ghost" to="/setup?step=6">Logo, facilities and notifications</Link>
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
    <div style={{ borderBottom: '1px solid #EEF1EC' }}>
      <h3 style={{ margin: 0 }}>
        <button type="button" aria-expanded={open === id} onClick={() => onToggle(id)}
          style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 24, padding: '20px 0', background: 'none', border: 0, color: 'var(--ink)', font: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
          <span style={{ fontSize: 17, fontWeight: 600 }}>{name}</span>
          <span className="muted">{summary} <span aria-hidden="true" className="chev" data-open={open === id}>⌄</span></span>
        </button>
      </h3>
      {open === id && <div className="reveal" style={{ padding: '0 0 24px' }}>{children}</div>}
    </div>
  );
}
