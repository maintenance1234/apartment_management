# Niket (निकेत) — apartment management platform

A web-first platform for self-managed residential associations (RWAs) in India. The first release focuses on resident complaints, maintenance, and a committee dashboard.

**Live site:** https://maintenance1234.github.io/apartment_management/ (shows "not connected yet" until a Supabase project is connected)

## Two portals, one backend

| Area | Address | Who |
|---|---|---|
| Registration | `#/register` | An apartment association's authorised representative: 5-step application, documents, status tracking |
| Niket review | `#/platform` | Niket's platform team: review applications, check duplicates, request information, reject or approve |
| Management portal | `#/management/login`, then `#/` | Primary administrator, president, secretary, treasurer, committee members, facility managers. First login opens the 6-step setup wizard (`#/setup`) |
| Resident portal | `#/resident/login`, then `#/resident` | Owners, tenants, family members: home, services, community, payments, profile |
| Invitations | `#/invite/<token>` | Anyone invited by their apartment (or by Niket, for a first administrator) |

Both portals use the same sign-in and the same database. Which portal someone may open is decided by the server (`my_access()` and row-level security), not by the login page they used. Roles belong to a membership in one apartment; a person can hold a management membership and a resident membership in the same apartment, and one never creates the other. Nobody can create an apartment or make themselves an administrator: Niket provisions an apartment after approving its registration, which invites its first administrator.

What isn't built yet is shown as **Coming soon** rather than as buttons that do nothing: online payments, facility bookings, visitors, events and polls, family members and vehicles, and complaint feedback. Invitations are links the admin copies and sends; automatic SMS/email delivery comes with the notifications module. Bulk imports use CSV files (Excel and Google Sheets both save CSV); templates download from the setup wizard.

## What's in this repo

| Path | What it is |
|---|---|
| `web/` | The Niket web app: React + Vite, two portals (management and resident), one-time-code sign-in, talks to Supabase |
| `supabase/migrations/` | Database schema, row-level security rules, file storage rules |
| `supabase/tests/` | Security tests: each role can see and change only what it should |
| `.github/workflows/deploy.yml` | Runs the tests on every push, then deploys the site to GitHub Pages |
| `docs/PRD.txt` | Product requirements document, v1.0 (3 Dec 2026) |
| `docs/dashboard-tabs-spec.md` | Spec for the committee dashboard: 9 tabs, what each owns, and the 17 connections between them |
| `design/prototype/` | Clickable design prototype: a landing page plus one page per dashboard tab |

## The design prototype

- `Landing.dc.html` — a shelf of nine "vinyl cover" tiles, one per tab. Hovering a cover lifts it; clicking opens that tab.
- `Complaints`, `Maintenance`, `Vendors` (Vendors and staff), `Finance`, `Notices`, `Meetings`, `Documents`, `Residents`, `Settings` — one page per tab, each styled after its cover. Each page has the Niket logo, a link back to the shelf, previous/next track links, and in-content links to the tab that owns each record.
- `canvas.json` — the canvas layout: frame positions, order, and the launch screen.

The `.dc.html` files are Claude Design canvas artboards. They load a `support.js` runtime from the canvas and are not standalone web pages. Live preview: https://claude.ai/artifact/KE6gGwVDMPHLMZBEenVzZA

## Related

- Competitor analysis and feature roadmap (Claude Doc): https://claude.ai/artifact/YFUsv7Wzud1LiraAGqsVVE

## Release plan

- **MVP:** Complaints, Notices, Residents, Settings
- **Release 1.1:** Maintenance, Vendors and staff, Meetings, Documents
- **Release 1.2:** Finance

## Going live with Supabase

Without a Supabase project the public site shows a "not connected yet" page. Sample data appears only when running `npm run dev` on your own computer.

1. **Create a Supabase project** at https://supabase.com (free tier is fine). Note the project URL and the `anon` public key from *Project Settings → API*.
2. **Create the database.** Run the files in `supabase/migrations/` in order in the *SQL Editor*, or add the secrets in step 7 and let GitHub Actions apply them.
3. **Set up sign-in codes.** In *Authentication → URL Configuration* set *Site URL* to `https://maintenance1234.github.io/apartment_management/` and add it to *Redirect URLs*.
   - **Email codes (default):** in *Authentication → Emails → Magic Link*, put `{{ .Token }}` in the template so the email carries the 6-digit code, and keep the code length at 6. For real use, set up custom SMTP; Supabase's built-in sender is rate-limited.
   - **SMS codes:** connect an SMS provider under *Authentication → Providers → Phone* (Twilio, MessageBird, Vonage or Textlocal). Sending SMS in India normally needs sender and template registration under the DLT rules. Then set the `VITE_AUTH_CHANNEL` variable to `sms`.
4. **Connect the site.** In GitHub: *Settings → Secrets and variables → Actions → Variables*, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (both safe to be public; the database rules protect the data). Optional: `VITE_AUTH_CHANNEL`, `VITE_SUPPORT_EMAIL`.
5. **Make yourself a Niket platform admin.** Sign in once on the site, find your user id under *Authentication → Users*, then in the SQL Editor run:
   ```sql
   insert into private.platform_admins (user_id) values ('<your user id>');
   ```
6. **Review applications.** Open `#/platform` while signed in as a platform admin. Approving an application creates the workspace (once, however many times you press it), copies its towers and floors, and shows a one-time invitation link for the representative. Send it to them by WhatsApp, SMS or email; it is shown only once (you can create a new one there if it expires).
7. **Optional: automatic migrations.** Under *Secrets*, add `SUPABASE_ACCESS_TOKEN` (from supabase.com/dashboard/account/tokens), `SUPABASE_DB_PASSWORD` and `SUPABASE_PROJECT_REF`.

**Never** put the `service_role` key in GitHub variables, in `web/`, or anywhere in the browser.

## Development

```bash
npm ci && npm run test:db          # database security tests (local in-memory Postgres)
cd web && npm ci
cp .env.example .env.local         # optional: point at your Supabase project
npm run dev                        # http://localhost:5173/apartment_management/
npm run check && npm run build    # type check, unused-code check (Knip), unit tests
```

See `SECURITY.md` for how access is enforced.

## Preview with a sample apartment

`npm run dev` in `web/` without Supabase settings, or a build with `VITE_DEMO=1`, runs Niket on an in-browser
sample apartment (Sunrise Residency). Sign in with a sample number and the code `123456`, or connect Firebase
so codes are sent and checked for real: see [docs/PREVIEW-FIREBASE.md](docs/PREVIEW-FIREBASE.md).
The preview never runs when Supabase is configured, and the live site never shows sample data.
