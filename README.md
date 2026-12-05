# Niket (निकेत) — apartment management platform

A web-first platform for self-managed residential associations (RWAs) in India. The first release focuses on resident complaints, maintenance, and a committee dashboard.

**Live site:** https://maintenance1234.github.io/apartment_management/ (runs in demo mode until a Supabase project is connected)

## What's in this repo

| Path | What it is |
|---|---|
| `web/` | The Niket web app: React + Vite, signs in with email magic links, talks to Supabase |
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

The site works without any setup in **demo mode** (sample data that stays in the browser tab). To store real data:

1. **Create a Supabase project** at https://supabase.com (free tier is fine). Note the project URL and the `anon` public key from *Project Settings → API*.
2. **Create the database.** Either paste `supabase/migrations/20261206000000_niket_init.sql` into *SQL Editor* and run it, or add the secrets in step 5 and let GitHub Actions apply it.
3. **Set up sign-in.** In *Authentication → URL Configuration* set *Site URL* to `https://maintenance1234.github.io/apartment_management/` and add the same URL to *Redirect URLs*. Email sign-in is on by default. For real use, set up custom SMTP under *Authentication → Emails*; Supabase's built-in email sender is rate-limited.
4. **Connect the site.** In GitHub: *Settings → Secrets and variables → Actions → Variables*, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Both are safe to be public; the database rules protect the data.
5. **Optional: automatic migrations.** Under *Secrets*, add `SUPABASE_ACCESS_TOKEN` (from supabase.com/dashboard/account/tokens), `SUPABASE_DB_PASSWORD` and `SUPABASE_PROJECT_REF`.
6. Re-run the *Test and deploy* workflow, open the site, sign in, and choose **Start an association**. You become its admin. Add flats in Settings, then share the invite link from Residents.

**Never** put the `service_role` key in GitHub variables, in `web/`, or anywhere in the browser.

## Development

```bash
npm ci && npm run test:db          # database security tests (local in-memory Postgres)
cd web && npm ci
cp .env.example .env.local         # optional: point at your Supabase project
npm run dev                        # http://localhost:5173/apartment_management/
npm run typecheck && npm test && npm run build
```

See `SECURITY.md` for how access is enforced.
