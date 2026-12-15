# Client portal

Client users sign in at `/clients/investec` or `/clients/discovery`. They can only
read their organisation's published learner register and download published files.
They cannot enter staff/learner screens or access raw learning data. Client
accounts are read-only except designated MPACT document administrators, described below. Branding is selected from the existing tenant registry.

## Deployment

1. Apply `supabase/migrations/20261117_client_portal.sql` to the existing Supabase
   project, followed by `supabase/migrations/20261117_client_portal_bbbee.sql`. Back up and verify the migration in staging first. It adds a separate
   publication area and excludes client accounts from existing RLS-protected tables.
2. Set `SUPABASE_SERVICE_ROLE_KEY` and `CLIENT_PORTAL_BASE_URL` on the server.
   The base URL is the HTTPS application origin, for example `https://learn.example.com`.
   Keep the service key out of browser variables. Existing Supabase URL/anonymous
   key settings are reused. `api/invite-client.ts` needs the deployed API runtime;
   the Vite development server also serves these endpoints locally.
3. Add both client URLs (including `?setup=1`) to the Supabase Auth redirect allowlist.
   Configure outgoing authentication email and the invitation/reset templates.
4. Deploy the app and server endpoint together. For local cloud testing, enable
   `VITE_ENABLE_CLOUD=true` and set the server-only service key and portal base URL in `.env.local`, then restart Vite. Never prefix the service key with `VITE_`.
5. As the provider administrator, open the evidence register and expand
   **Client portal access and publishing**. Invite each client contact by name/email.
   An account must use a new email address; existing staff accounts are not converted.
6. Publish the cohort details. Upload client-facing documents as drafts, review
   their contents, and select **Publish to client**. Publication is organisation-wide.
   Supplied drafts or local generated artifacts are never published automatically.
7. Verify the invitation link, password setup, sign-in, downloads and sign-out using
   a client test account. Confirm the other organisation's records are inaccessible.

## Administration

- Apply `supabase/migrations/20261215_shared_portal_documents.sql` after the
  Admin access migration. It shares existing uploads and automatically shares
  future uploads with authorized users of their portal, including ordinary
  clients, verified Admins and the Super User. This replaces the draft/publish
  workflow described in older deployment notes below. Upload and deletion
  permissions stay unchanged; clients cannot read another portal's documents.
- Apply `supabase/migrations/20261215_admin_client_portal_access.sql` to let
  verified provider Admins view all supported client portals, including HONOR
  through its existing MPACT account scope. Admin verification requires the
  server-managed `provider_role=Admin` metadata and a matching linked Admin
  profile. This grants access to published portal records; existing management
  and upload permissions remain unchanged.
- **Disable access** blocks subsequent data and file requests. Use **Enable access**
  to restore membership. Files already downloaded cannot be recalled.
- **Unpublish** removes client access to a document without deleting the provider's copy.
- Cohort publication upserts learner names, programme dates and enrolment status.
  It does not publish identity numbers, addresses, private answers or grading data.
- Adding another organisation requires a tenant branding entry and the same tenant
  id in server-controlled membership. Update the invitation endpoint's tenant allowlist.
  Do not assign tenants using editable user metadata.
- The migration checks membership on every request. The server assigns
  `app_metadata.portal_role=client` so client accounts also avoid staff cache/sync paths.

## Validation

Run `node scripts/test-client-portal-policy.mjs` for database isolation and read-only
permissions, `node scripts/test-client-portal-browser.mjs` for client UI flows, and
`npm run build`. The tests use local fixtures and do not send invitations or change
the production database.

## MPACT regional learner documents

The MPACT portal at `/clients/mpact` has a **Regional learner documents** tab.
Its directory mirrors `artifacts/MPACT Regional Groups`, including employed and
unemployed learners, operations, trainee folders and attendance-register folders.
No local file contents are uploaded automatically.

Apply `supabase/migrations/20261215_mpact_regional_documents.sql` after the existing
MPACT portal migrations. This adds scoped database and storage policies and a
provider-controlled upload permission without changing existing memberships.

Provider administrators with MPACT management permission can upload directly.
To delegate to a client administrator, select MPACT in provider portal management,
open **Client accounts**, then select **Allow learner uploads** for that account.
**Remove upload permission** revokes uploads; disabling the account also revokes access.
Ordinary client accounts remain read-only.

Open a learner folder, choose a category and files, then **Upload drafts**.
Each file may be up to 50 MB. **Publish** shares it with MPACT client accounts;
**Unpublish** returns it to a private draft. Publication is organisation-wide.
Files use the private `client-evidence` bucket and existing document table, with
paths `mpact/regional/<stable-folder-id>/<upload-id>/<filename>`.
A failed record insert triggers storage cleanup. Partial batch uploads retain
remaining files for retry.

Run `node scripts/generate-mpact-regional-folders.mjs` to refresh the directory
snapshot in `src/lib/mpactRegionalFolders.ts` after adding local folders.
Folder IDs are stable for unchanged paths. Renaming or moving folders with
uploaded files requires migrating their IDs to retain their document links.

Validate with `node scripts/test-client-portal-policy.mjs`,
`node scripts/test-mpact-regional-browser.mjs`, and `npm run build`.

## Client-specific qualifications

Apply `supabase/migrations/20261215_client_qualifications.sql` to enable explicit
qualification assignments. No client receives a default qualification.
In provider portal management, select the client, open **Qualification and cohort**,
choose a qualification from the catalogue and select **Save qualification**.
Saving the assignment does not publish learners or grant access to course materials.

The dashboard reads module labels and unit codes from the assigned source course.
Saved shared course edits are reflected on refresh; built-in courses without a
shared override use the published module snapshot. Deleted or unassigned courses
show no default module overview. Learner progress comes only from the assigned
qualification's scoped progress records for published cohort members.

Cohort publishing uses the selected qualification's title and enrolled learner IDs,
instead of labelling every cohort IT Systems Support. Cross-organisation cohort
publication retains its existing restriction. Qualification assignment is available
for any client the provider is authorised to manage.

Validate using `node scripts/test-client-qualifications.mjs` and
`node scripts/test-client-curriculum-browser.mjs`.
