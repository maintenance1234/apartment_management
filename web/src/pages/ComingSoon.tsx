import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Link } from '../lib/nav';

/** Modules on the roadmap. Each has a real page explaining what it will do, instead of a button that does nothing. */
export const SOON: Record<string, { name: string; what: string; points: string[] }> = {
  visitors: { name: 'Visitors & security', what: 'Gate entries for guests, deliveries and staff, with a restricted screen for security guards.', points: ['Residents pre-approve guests', 'Guards log entry and exit', 'Daily visitor register'] },
  facilities: { name: 'Facilities & bookings', what: 'Book the clubhouse, courts and guest rooms without double bookings.', points: ['Calendar for every facility', 'Booking rules and fees', 'Residents book from their phone'] },
  assets: { name: 'Assets & inventory', what: "A register of the building's equipment, its warranties and its service history.", points: ['Lifts, pumps, generators, CCTV', 'Warranty and AMC dates', 'Linked to maintenance schedules'] },
  procurement: { name: 'Procurement', what: 'Collect vendor quotations, compare them and get committee approval before ordering.', points: ['Request quotes from vendors', 'Compare side by side', 'Approval recorded with the decision'] },
  reports: { name: 'Reports & analytics', what: 'Monthly summaries of complaints, collections and spending for the committee and the AGM.', points: ['Complaints received vs resolved', 'Collection trends', 'Expenditure by category'] },
};

export function ComingSoon() {
  const { key = '' } = useParams();
  const s = SOON[key];
  useEffect(() => { document.title = `${s?.name ?? 'Coming soon'} · Niket`; }, [s]);
  if (!s) return <div className="tab"><div className="tab-body"><p>This page doesn't exist. <Link to="/">Go to the overview</Link></p></div></div>;
  return (
    <div className="tab">
      <header className="tab-head">
        <div className="tab-title"><h1>{s.name}</h1><p>{s.what}</p></div>
        <span className="badge">Coming soon</span>
      </header>
      <div className="tab-body">
        <h2>What it will do</h2>
        <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8 }}>{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
        <p className="muted" style={{ margin: 0 }}>Nothing to set up yet. It will appear in this menu, ready to use, when it's released.</p>
        <div><Link className="ghost" to="/">Back to the overview</Link></div>
      </div>
    </div>
  );
}
