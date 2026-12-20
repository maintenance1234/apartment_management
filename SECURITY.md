# Security

## How Niket protects data

- **Every table has row-level security.** Access is decided in the database by the signed-in user's active membership in that apartment. The website cannot see more than the database allows, whatever code runs in the browser.
- **Two portals, separated on the server.** Management roles (primary administrator, president, secretary, treasurer, committee member, facility manager) and resident roles (owner, tenant, family member) live in separate memberships. A role can only change within its portal; a resident membership can never become a management one. Only Niket's platform team can create an apartment or appoint or suspend its primary administrator. Facility managers have no access to expenses, dues or the people directory.
- **Invitations.** Personal, single-use, valid for 7 days, and usable only by someone signed in with the phone number or email they were sent to. Only a SHA-256 hash of each token is stored. Admins can revoke and reissue them.
- **Registration applications.** Applicants see and edit only their own drafts; status changes only through server functions. Only Niket's platform team can list, review or approve applications. Approval creates exactly one workspace per application. Application documents sit in a private bucket readable only by the applicant and Niket's reviewers.
- **Bulk imports are checked before anything is written.** Flat and resident CSV imports are validated row by row in the browser and again by the database; the whole import is refused if any row is wrong.
- **Removing access works at once.** Suspended, revoked or departed members match no policy, so they lose access on their next request.
- **No anonymous access.** The `anon` role has no table privileges.
- **Server-set identity.** Who raised a complaint, published a notice, or created an expense is set by database triggers from the session, never from the request.
- **Separation of duties.** Nobody can approve an expense they created. Paid dues and decided expenses cannot be edited.
- **Audit log.** Every change to the main tables is written to an append-only log only admins can read. Changes to an apartment's verified registration details record the old and new values.
- **Private files.** Documents are stored in a private bucket (PDF, JPG, PNG; 10 MB). Access follows the document's scope, and download links expire after 60 seconds. Uploads are checked by type, extension and file signature.
- **Passwordless sign-in.** One-time codes by SMS or email. Signing in proves who someone is; it grants nothing by itself.
- **Browser hardening.** Strict Content-Security-Policy (scripts only from this site, network calls only to the Supabase project), no `dangerouslySetInnerHTML`, CSV exports neutralise spreadsheet formulas.
- **Secrets.** Only the public Supabase URL and anon key are built into the site. The `service_role` key must never be added to this repository, to a `VITE_` variable, or to the browser.

Tests in `supabase/tests/rls.test.mjs` check these rules on every push.

## Reporting a problem

Please open a private security advisory on GitHub rather than a public issue.
