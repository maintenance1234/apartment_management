import { useRef, useState, type FormEvent } from 'react';
import { TabLayout, TabLink, Alert } from '../components/TabLayout';
import { useSession, useLoad, useAction } from '../session';
import { isStaff, isTreasurer } from '../theme';
import { checkUpload, clean, fmtDate } from '../lib/validate';
import type { Doc } from '../lib/types';

const SCOPE: Record<Doc['scope'], string> = { all: 'All residents', committee: 'Committee', treasurer: 'Treasurer and admin' };
const SRC: Record<string, Parameters<typeof TabLink>[0]['to']> = { Meeting: 'meetings', Contract: 'vendors', 'Finance report': 'finance' };

export function Documents() {
  const { api, role } = useSession();
  const staff = isStaff(role);
  const docs = useLoad(() => api.documents());
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<{ f: File; ext: string } | null>(null);
  const [name, setName] = useState('');
  const [scope, setScope] = useState<Doc['scope']>('all');
  const input = useRef<HTMLInputElement>(null);
  const act = useAction();

  async function pick(f: File | undefined) {
    act.setError(''); setFile(null);
    if (!f) return;
    const r = await checkUpload(f);
    if (!r.ok) { act.setError(r.error); if (input.current) input.current.value = ''; return; }
    setFile({ f, ext: r.ext });
    setName((n) => n || clean(f.name.replace(/\.[^.]+$/, ''), 80));
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const n = clean(name, 80);
    if (!file) { act.setError('Choose a file first.'); return; }
    if (!n) { act.setError('Give the document a name.'); return; }
    act.run(() => api.uploadDocument(file.f, file.ext, scope, n), () => { setOpen(false); setFile(null); setName(''); docs.reload(); });
  }
  function openDoc(d: Doc) {
    if (!d.storage_path) return;
    act.run(async () => {
      const url = await api.documentLink(d.storage_path!);
      const w = window.open(url, '_blank', 'noopener,noreferrer');
      if (!w) window.location.assign(url);
    });
  }

  return (
    <TabLayout k="documents"
      flow={<>Takes minutes from <TabLink to="meetings">Meetings</TabLink>, contracts from <TabLink to="vendors">Vendors</TabLink> and reports from <TabLink to="finance">Finance</TabLink>.</>}
      primary={staff ? <button type="button" className="btn" aria-expanded={open} onClick={() => { setOpen(!open); act.setError(''); }}>Upload</button> : undefined}>
      {open && (
        <form className="panel" onSubmit={submit} noValidate>
          <label style={{ flex: '2 1 260px' }}>File (PDF, JPG or PNG, up to 10 MB)
            <input ref={input} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(e) => pick(e.target.files?.[0])} style={{ padding: 8 }} /></label>
          <label style={{ flex: '1 1 200px' }}>Name<input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label>Who can see<select value={scope} onChange={(e) => setScope(e.target.value as Doc['scope'])}>
            <option value="all">All residents</option><option value="committee">Committee</option>{isTreasurer(role) && <option value="treasurer">Treasurer and admin</option>}</select></label>
          <button type="submit" className="btn" disabled={act.busy || !file}>{act.busy ? 'Uploading…' : 'Add to archive'}</button>
          <button type="button" className="ghost" onClick={() => setOpen(false)}>Cancel</button>
          <p className="muted" style={{ margin: 0, flexBasis: '100%', fontSize: 12 }}>Files are stored privately. Download links expire after one minute.</p>
        </form>
      )}
      <Alert msg={act.error || docs.error} />
      <div className="scroll"><table>
        <thead><tr><th>Document</th><th>Source</th><th>Who can see</th><th>Version</th><th>Added</th><th></th></tr></thead>
        <tbody>{docs.data?.map((d) => (
          <tr key={d.id}><td>{d.name}</td><td>{SRC[d.source] ? <TabLink to={SRC[d.source]}>{d.source}</TabLink> : d.source}</td><td>{SCOPE[d.scope]}</td><td>v{d.version}</td><td>{fmtDate(d.created_at)}</td>
            <td>{d.storage_path ? <button type="button" className="link" disabled={act.busy} onClick={() => openDoc(d)}>Open</button> : <span className="muted">No file</span>}</td></tr>))}</tbody>
      </table>{docs.data?.length === 0 && <p className="muted">No documents yet.</p>}</div>
    </TabLayout>
  );
}
