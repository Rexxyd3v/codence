# Codence Completion Roadmap

Live mode uses the Express API, Firebase Authentication, and MySQL. Demo mode is opt-in through `VITE_DEMO_MODE=true`. This checklist separates implemented code from setup and live validation. See [README.md](README.md) for commands and environment values.

## 1. Client and server

- [x] Separate React/Tailwind into `client/` and Express into `server/`.
- [x] Add separate dependency manifests and lockfiles.
- [x] Proxy `/api` from Vite and serve the production client from Express.
- [x] Keep the monochrome sign-in layout and animated code background.
- [x] Use Dark mode only and show loading indicators while requests are pending.
- [x] Keep project sections accessible before the first file upload and show an empty-state notice.
- [x] Put email or username, password, and Continue with Google on the same sign-in page.
- [x] Document root commands and configuration templates.

## 2. Accounts and storage

- [x] Implement Firebase email/password, Google, and password reset.
- [x] Register a unique username. Validate username/password with Firebase and issue a Firebase custom token.
- [x] Add a profile screen where an existing account can set its username.
- [x] Verify Firebase ID tokens on protected routes.
- [x] Add the MySQL connection, initial migration, and account/project storage.
- [x] Add relational workspace tables and a backfill from the earlier project JSON column.
- [x] Separate demo data from live workspaces.
- [x] Configure Aiven MySQL and verify the TLS connection.
- [x] Apply the migrations to Aiven `defaultdb` and verify all 11 Codence tables.
- [x] Apply the permissions and audit migration to Aiven and verify permission and draft storage.
- [x] Configure the Firebase web app and Admin credentials, and verify that `localhost` is authorized.
- [ ] Verify email signup, reset email, Google login, and username login with real accounts.

## 3. Projects, invitations, and tasks

- [x] Implement private project listing, create, edit, and delete.
- [x] Enforce Owner, Editor, and Viewer permissions on the server.
- [x] Let Owners grant individual permissions per Editor during invitations or in Members. See the [permission plan](permissions-plan.md).
- [x] Create, accept, and revoke expiring invitation links bound to a verified email.
- [x] Add owner controls for changing roles and removing members.
- [x] Implement persistent task CRUD, member assignment by ID, and file version links.
- [x] Show live task counts and file activity on the overview.
- [ ] Verify a two-account invitation and permission flow with real Firebase accounts.

## 4. Files and review

- [x] Persist text files and versions with safe paths, duplicate checks, and size limits.
- [x] Support batch folder upload, code viewing/editing, and download ZIP from the authorized project snapshot.
- [x] Store personal drafts, compare base/current/proposed code, and restore prior versions as a new version.
- [x] Recheck the base version inside a MySQL row lock before publishing.
- [x] Preserve a stale update as a draft and require review before publishing a resolution.
- [x] Let Editors submit private drafts for review and authorized publishers publish the submitted revision.
- [ ] Verify simultaneous publish against the configured MySQL database from two browsers.

The backend reads and writes separate project, membership, task, file, version, and draft tables. The size cap still applies to the assembled project data. Verify the legacy backfill on your MySQL instance before switching a live deployment.

## 5. AI assistance

- [x] Add server-side adapters and environment templates for Gemini, Claude, and OpenAI.
- [x] Store each account's provider preference.
- [x] Send the selected file and prompt to the configured provider.
- [x] Save proposed edits as drafts and apply the same publish and conflict checks.
- [x] Add request limits, provider timeouts, and error messages.
- [ ] Supply a key and model ID for a provider and check live answers and draft creation.
- [x] Use the owner’s Gemini key as the shared default, with no personal key required.
- [x] Let each account connect Claude or OpenAI using its own key and model; validate access, encrypt stored keys, support replacement/removal, and keep credentials isolated between accounts.
- [ ] Verify live Claude/OpenAI answers with a student’s valid personal API account. Automated checks use synthetic keys and mocked provider responses.

## 6. Validation and release

| Check | Status |
|---|---|
| Production frontend build | Passed |
| Local API tests | Passed with stubbed identity, storage, and AI for the workspace test |
| Browser sign-in layout | Passed at desktop and mobile sizes |
| Demo username and Google flow | Passed |
| Aiven MySQL | Workspace and permission migrations applied over TLS. Permission, submission, and audit writes verified in a rolled-back transaction. |
| Firebase | Admin access, web API key, and localhost verified. Interactive sign-in checks pending. |
| Live AI | Configuration and live verification pending |
| Hosted deployment, backup/restore, and student pilot | Pending |

Start with **Live setup** and **First live check** in the README. Then follow [Cloud deployment with Aiven and Render](README.md#cloud-deployment-with-aiven-and-render) to provision MySQL, run the migration, and deploy the web service. Verify backups and run the upload → review → publish → task workflow with two student accounts.
