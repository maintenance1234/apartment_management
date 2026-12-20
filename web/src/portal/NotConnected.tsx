import { Wordmark } from './Brand';

/** Shown on the public site when no database is connected yet. No sample data is ever shown to the public. */
export function NotConnected() {
  return (
    <div className="p-center p-tone-res">
      <main className="p-card">
        <Wordmark color="#2A211C" roof="#B5532F" size={34} />
        <h1>Niket isn't connected yet</h1>
        <p>This site hasn't been linked to its database, so sign-in is switched off. The project owner can connect Supabase by following the steps in the README.</p>
      </main>
    </div>
  );
}
