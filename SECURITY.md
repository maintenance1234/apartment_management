# Security

## How Niket protects data

- **Every table has row-level security.** Access is decided in the database by the signed-in user's role in their association (admin, treasurer, committee, resident). The website cannot see more than the database allows, whatever code runs in the browser.
- **No anonymous access.** The `anon` role has no table privileges.
- **Server-set identity.** Who raised a complaint, published a notice, or created an expense is set by database triggers from the session, never from the request.
- **Separation of duties.** Nobody can approve an expense they created. Paid dues and decided expenses cannot be edited.
- **Audit log.** Every change to the main tables is written to an append-only log only admins can read.
- **Private files.** Documents are stored in a private bucket (PDF, JPG, PNG; 10 MB). Access follows the document's scope, and download links expire after 60 seconds. Uploads are checked by type, extension and file signature.
- **Passwordless sign-in.** Email magic links using the PKCE flow.
- **Browser hardening.** Strict Content-Security-Policy (scripts only from this site, network calls only to the Supabase project), no `dangerouslySetInnerHTML`, CSV exports neutralise spreadsheet formulas.
- **Secrets.** Only the public Supabase URL and anon key are built into the site. The `service_role` key must never be added to this repository, to a `VITE_` variable, or to the browser.

Tests in `supabase/tests/rls.test.mjs` check these rules on every push.

## Reporting a problem

Please open a private security advisory on GitHub rather than a public issue.
