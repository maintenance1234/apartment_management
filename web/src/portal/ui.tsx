import type { ReactNode, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import type { AppStatus } from '../lib/types';

export const Req = () => <span className="w-req" aria-hidden="true"> *</span>;

export function Text({ label, required, hint, ...p }: { label: ReactNode; required?: boolean; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return <label className="w-lb"><span>{label}{required && <Req />}{hint && <small> · {hint}</small>}</span><input className="w-in" required={required} aria-required={required} {...p} /></label>;
}
export function Area({ label, required, hint, ...p }: { label: ReactNode; required?: boolean; hint?: ReactNode } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <label className="w-lb"><span>{label}{required && <Req />}{hint && <small> · {hint}</small>}</span><textarea className="w-in" required={required} aria-required={required} {...p} /></label>;
}
export function Pick({ label, required, options, placeholder, ...p }: { label: ReactNode; required?: boolean; options: (string | [string, string])[]; placeholder?: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className="w-lb"><span>{label}{required && <Req />}</span>
      <select className="w-in" required={required} aria-required={required} {...p}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{t}</option>; })}
      </select>
    </label>
  );
}

/** Tap-to-select options in groups, each ending with "None" which clears the rest of its group. */
export function ChipGroups({ groups, value, onChange }: { groups: { key: string; title: string; items: string[] }[]; value: Record<string, string[]>; onChange: (v: Record<string, string[]>) => void }) {
  const toggle = (g: string, item: string) => {
    const cur = value[g] ?? [];
    const next = item === 'None' ? (cur.includes('None') ? [] : ['None'])
      : cur.filter((x) => x !== 'None').includes(item) ? cur.filter((x) => x !== item && x !== 'None') : [...cur.filter((x) => x !== 'None'), item];
    onChange({ ...value, [g]: next });
  };
  return (
    <>
      {groups.map((g) => (
        <div key={g.key} role="group" aria-label={g.title} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>{g.title}</span>
          <div className="w-chips">
            {[...g.items, 'None'].map((it) => {
              const on = (value[g.key] ?? []).includes(it);
              return <button key={it} type="button" className="w-chip" aria-pressed={on} onClick={() => toggle(g.key, it)}>{on && <Tick />}{it}</button>;
            })}
          </div>
        </div>
      ))}
    </>
  );
}
export const FACILITY_GROUPS = [
  { key: 'rec', title: 'Recreation', items: ['Gym', 'Swimming pool', 'Clubhouse / party hall', "Children's play area", 'Garden'] },
  { key: 'svc', title: 'Building services', items: ['Lift', 'Power backup', 'Water treatment (STP / WTP)', 'Rainwater harvesting'] },
  { key: 'safe', title: 'Safety & parking', items: ['Security guard', 'CCTV', 'Covered parking', 'Visitor parking'] },
];

export const Tick = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 L10 17 L19 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

export interface StepDef { title: string; required?: boolean; note?: string }
/** The step list on the left of the wizards. Steps before `furthest` are marked done. */
export function Steps({ steps, current, furthest, onPick, label }: { steps: StepDef[]; current: number; furthest: number; onPick: (i: number) => void; label: string }) {
  return (
    <nav aria-label={label}>
      <ol className="w-steps">
        {steps.map((s, i) => {
          const n = i + 1, cur = n === current, done = n < furthest && !cur;
          return (
            <li key={s.title}>
              <button type="button" className={cur ? 'cur' : done ? 'done' : ''} aria-current={cur ? 'step' : undefined} onClick={() => onPick(n)}>
                <span className="w-num">{done ? <Tick /> : n}</span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <span>{s.title}{s.required && <Req />}</span>
                  {s.note && <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--p-muted)' }}>{s.note}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

const APP_LABEL: Record<AppStatus, [string, string]> = {
  draft: ['Draft', ''], submitted: ['Submitted', 'blue'], under_review: ['Under review', 'blue'], more_info: ['More information required', 'amber'],
  approved: ['Approved', 'green'], provisioning: ['Provisioning', 'green'], active: ['Active', 'green'], rejected: ['Rejected', 'red'], withdrawn: ['Withdrawn', ''],
};
export const appStatusLabel = (s: AppStatus) => APP_LABEL[s][0];
export const AppBadge = ({ s }: { s: AppStatus }) => <span className={'badge ' + APP_LABEL[s][1]}>{APP_LABEL[s][0]}</span>;

const INV_LABEL: Record<string, [string, string]> = {
  sent: ['Invitation sent', 'blue'], accepted: ['Invitation accepted', 'green'], pending_activation: ['Pending activation', 'amber'],
  active: ['Membership active', 'green'], expired: ['Invitation expired', 'amber'], revoked: ['Access revoked', 'red'],
};
export const InvBadge = ({ s }: { s: string }) => <span className={'badge ' + (INV_LABEL[s]?.[1] ?? '')}>{INV_LABEL[s]?.[0] ?? s}</span>;

/** Copy text to the clipboard, falling back to a prompt where the browser refuses. */
export async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { window.prompt('Copy this link:', text); return false; }
}

export const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand',
  'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim',
  'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'];
