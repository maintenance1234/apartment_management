import { Fragment, useMemo, useState, type FormEvent } from 'react';
import { TabLayout, TabLink, Alert } from '../components/TabLayout';
import { useSession, useLoad, useAction } from '../session';
import { isStaff } from '../theme';
import { clean, fmtDate } from '../lib/validate';

export function Notices() {
  const { api, role } = useSession();
  const staff = isStaff(role);
  const notices = useLoad(() => api.notices());
  const flats = useLoad(() => api.flats());
  const [f, setF] = useState({ title: '', body: '', audience: 'all' });
  const [preview, setPreview] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const act = useAction();
  const blocks = useMemo(() => [...new Set((flats.data ?? []).map((x) => x.block))].sort(), [flats.data]);
  const count = (a: string) => (flats.data ?? []).filter((x) => a === 'all' || x.block === a).length;
  const label = (a: string) => (a === 'all' ? 'All residents' : `Block ${a}`);

  function publish(e: FormEvent) {
    e.preventDefault();
    const title = clean(f.title, 100), body = clean(f.body, 1000, true);
    if (title.length < 3) { act.setError('Give the notice a title of at least 3 characters.'); return; }
    if (f.audience !== 'all' && !blocks.includes(f.audience)) { act.setError('Choose who it is for.'); return; }
    act.run(() => api.publishNotice({ title, body, audience: f.audience }), () => { setF({ title: '', body: '', audience: 'all' }); setPreview(false); notices.reload(); });
  }

  return (
    <TabLayout k="notices" flow={<>Uses audience by block from <TabLink to="residents">Residents</TabLink> and decisions from <TabLink to="meetings">Meetings</TabLink>.</>}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 72, alignItems: 'flex-start' }}>
        {staff && (
          <form style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 20 }} onSubmit={publish} noValidate>
            <h2>New notice</h2>
            <label>Title<input maxLength={100} required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
            <label>Message<textarea rows={5} maxLength={1000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
            <label>Audience<select value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>
              <option value="all">All residents ({count('all')} flats)</option>
              {blocks.map((b) => <option key={b} value={b}>Block {b} ({count(b)} flats)</option>)}</select></label>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="ghost" aria-expanded={preview} onClick={() => setPreview(!preview)}>Preview</button>
              <button type="submit" className="btn" disabled={act.busy}>Publish</button>
            </div>
            <Alert msg={act.error} />
            {preview && (
              <div style={{ padding: 18, border: '1px solid color-mix(in oklch, var(--ink) 20%, var(--bg))', borderRadius: 12, background: '#FFFFFF' }} aria-live="polite">
                <p className="muted" style={{ margin: 0, fontSize: 12 }}>Preview · to {label(f.audience)}</p>
                <p style={{ margin: '8px 0 0', fontSize: 20, fontWeight: 600 }}>{clean(f.title, 100) || '(no title yet)'}</p>
                <p style={{ margin: '8px 0 0', whiteSpace: 'pre-line' }}>{clean(f.body, 1000, true)}</p>
              </div>
            )}
          </form>
        )}
        <div style={{ flex: '999 1 440px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <h2>Published</h2>
          <Alert msg={notices.error} />
          <div className="scroll"><table>
            <thead><tr><th>Notice</th><th>Audience</th><th>Published</th><th></th></tr></thead>
            <tbody>{notices.data?.map((n) => (
              <Fragment key={n.id}>
                <tr><td>{n.title}</td><td>{label(n.audience)}</td><td>{fmtDate(n.published_at)}</td>
                  <td>{n.body && <button type="button" className="link" aria-expanded={openId === n.id} onClick={() => setOpenId(openId === n.id ? null : n.id)}>{openId === n.id ? 'Hide' : 'Read'}</button>}</td></tr>
                {openId === n.id && <tr><td colSpan={4} style={{ whiteSpace: 'pre-line' }}>{n.body}</td></tr>}
              </Fragment>))}</tbody>
          </table>{notices.data?.length === 0 && <p className="muted">No notices yet.</p>}</div>
        </div>
      </div>
    </TabLayout>
  );
}
