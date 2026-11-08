# Codence

Database documentation: [Chen ER diagram with legend and reading order](docs/database/codence-chen-erd.html), [complete Chen SVG](docs/database/codence-chen-erd.svg), and [schema notes](docs/database/README.md). The original [table-style ERD](docs/database/codence-erd.html) is also available.

A student workspace for code files, version history, tasks, and reviewed AI edits.

Codence has a React client and an Express API. Live mode uses Firebase for accounts, MySQL for workspace data, and a configured AI provider for code questions and suggested edits. The optional local demo uses browser data and sample AI replies.

## Requirements

- Node.js 22.13+ (22.x) or Node.js 24+ (verified locally with Node.js 24).
- npm, included with Node.js.

## Install

From the project root:

```sh
npm run setup
```

This installs the client and server dependencies using their own lockfiles. The root package only contains shortcut commands and has no dependencies of its own.

Copy the environment templates in PowerShell:

```powershell
Copy-Item client/.env.example client/.env
Copy-Item server/.env.example server/.env
```

Copy these files only when the destination does not already exist. Keep secret credentials in the server environment. Client-side `VITE_*` values are public.

## Live setup

1. **Firebase.** Create a Firebase project and register a web app. Enable Email/Password and Google in Authentication. Add your local and deployed domains to Authentication → Settings → Authorized domains. Fill the four `VITE_FIREBASE_*` values from the web app configuration in `client/.env`. [Firebase Google sign-in setup](https://firebase.google.com/docs/auth/web/google-signin)
2. **Firebase Admin.** In `server/.env`, use the same project ID and web API key. Supply either `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` from the service account, or use `GOOGLE_APPLICATION_CREDENTIALS` with an absolute path outside the project. Inline keys can use quoted literal `\n` sequences. The server uses these credentials to verify ID tokens, provision password accounts, and issue a custom token after Firebase validates a username login. [Firebase Admin setup](https://firebase.google.com/docs/admin/setup) · [Firebase ID token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
3. **MySQL.** Create an empty MySQL 8 database and a user with access to it. Set the `MYSQL_*` values in `server/.env` and run `npm run db:migrate` from the project root. Keep TLS enabled for a hosted database and supply its CA certificate via `MYSQL_CA_PEM` (quoted PEM with literal `\n` separators) or `MYSQL_CA_FILE` (path). For a loopback-only instance without TLS, set `MYSQL_TLS=false`.
4. **AI.** Set the owner’s `GEMINI_API_KEY` and `GEMINI_MODEL` in `server/.env`. Gemini is the shared default and students do not need to supply a Gemini key. For personal Claude/OpenAI connections, set a stable `AI_KEY_ENCRYPTION_SECRET` (32 random bytes encoded as Base64). Students enter their own API key and model in **Settings → Manage providers → Claude/OpenAI**. The server checks model access, encrypts the key, and uses it only for that account’s requests. `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` from the server environment are not used as fallbacks. Optional `ANTHROPIC_MODEL` and `OPENAI_MODEL` values supply default model IDs. [Gemini API](https://ai.google.dev/api/generate-content) · [Claude Messages API](https://platform.claude.com/docs/en/api/messages/create) · [OpenAI Responses API](https://platform.openai.com/docs/api-reference/responses/create)
5. **Start both processes** using the commands below. Sign up with an email and username, or continue with Google. Google users can set a username in **Profile**. Username/password login requires the account to have a Firebase password. Password reset uses email.

For a credential-free preview, set `VITE_DEMO_MODE=true` in `client/.env` and restart Vite. Use `false` for live accounts. Rebuild the frontend after changing its environment.

### First live check

1. Sign in as the owner and create a project.
2. Open **Members → Invite teammate**, enter an existing Codence account's email and access, then **Generate invitation link → Copy link**. Unknown emails show **Account not found** and cannot receive an invite. Share the link through Messenger or any messaging app. Open it in a second browser profile, sign in using the invited email, review the inviting person's name/photo and project, and click **Accept invitation**. A separate email-verification step is not required to join. Remote teammates need the deployed app and API.
3. Publish a text file, link an update to a task, and edit the same base version from both accounts. The second publish should preserve a conflict draft for review.
4. Ask a configured provider to change the file. Review the draft and explicitly publish it.

### Data and access

- MySQL stores accounts in `users`, project metadata in `projects`, and feature records in `project_members`, `project_invites`, `tasks`, `task_file_links`, `files`, `file_versions`, `change_drafts`, `project_activity`, `file_path_counters`, `ai_settings`, and `ai_credentials`. Foreign keys connect project records. The backend locks the project row during a mutation and applies changed child rows in the same transaction.
- Run `npm run db:migrate` before starting the updated server. For an existing two-table database, stop the old server and back up the database first. The migration copies each legacy project's JSON into relational rows and clears that project's legacy data column in the same transaction. A failed project copy rolls back and can be retried.
- The SQL definitions are in [001_workspace.sql](server/src/db/migrations/001_workspace.sql) and [002_workspace_tables.sql](server/src/db/migrations/002_workspace_tables.sql). Use the migration command for upgrades so it also moves existing records.
- For a **new, empty MySQL 8 database**, [schema.sql](server/src/db/schema.sql) contains the complete schema through migration `011` in one file. Select the target database before importing it manually. This file creates all 15 tables, including indexes and foreign keys; it does not create accounts or migrate existing data, and the migration command does not automatically execute it. Continue using `npm run db:migrate` for existing databases and future upgrades.
- Project IDs and every related `project_id` are `INT UNSIGNED`. MySQL assigns new IDs through `AUTO_INCREMENT` (1, 2, 3, …); deleted IDs are not renumbered. Migration `007_numeric_project_ids.sql` uses [projectIds.js](server/src/db/projectIds.js) to remap existing UUIDs and restore their foreign keys. `projects.legacy_id` keeps old invite/API links working. IDs are serialized as strings in API responses so browser routes and saved project selections remain consistent.
- Before upgrading an existing database, save a backup and run `npm run db:migrate`. Project requests return a temporary update message while the migration is running. The `codence_migrations` table records progress so the same command can resume an interrupted conversion. Start or restart the updated API after migration. Firebase user IDs, task labels such as `SP-01`, invitation tokens, and draft IDs retain their existing formats.
- Identifier columns use `utf8mb4_bin` so they support Unicode and keep case-sensitive IDs. Migration `005_unicode_identifiers.sql` upgrades existing ASCII columns while retaining foreign keys. Back up the database, stop the API, run `npm run db:migrate`, and restart the API so existing connections use the updated column definitions. The migration command skips this upgrade when no ASCII columns remain.
- Owners manage project access. Use **Members → Edit access** or the invite form to set an Editor's task, file, and AI permissions. Existing Editors keep their previous access until an Owner updates it. Viewers can read published project content. Personal drafts are private until submitted to members with publish access. Invitations expire after seven days, are single use, and require a signed-in account matching the invited email. Pending invitations do not grant access until accepted. See the [permission plan](permissions-plan.md).
- **Generate invitation link → Copy link** creates a unique `/#join?project=…&token=…` invitation you can share manually through Messenger. No email service or subscription is required. The database stores only the token hash; acceptance checks the invitation token and the signed-in account's email. Email verification is optional for invitation acceptance and remains available in Profile. Invitations expire after seven days, can be accepted once, and can be revoked from Members. Generating another invitation for the same email replaces the earlier link. The demo cannot create real invitations. No database migration is needed for this flow.
- Copied links use the app address currently open in your browser. After deployment, generating a link from the Vercel app automatically uses its address. To generate public links while using a local frontend, set `VITE_PUBLIC_APP_URL=https://YOUR_ACTUAL_APP.vercel.app` in `client/.env` and restart/rebuild the frontend. Use the actual deployed address; a Vercel URL alone does not make a local API accessible. The deployed frontend must reach the same API/database. Until deployment, localhost links work only on the same computer while Codence is running.
- Invitation account checks are limited to project owners and query registered Codence users, not Gmail's global address directory. The server repeats the check when generating a link. Invitation previews show only the project name, access level, expiry and inviter profile to the signed-in intended recipient holding the valid token. The inviter is recovered from the existing `invites.create` audit entry; older records without that entry use a generic project-owner label. No new database migration is required.
- The permissions migration adds `project_audit`, which records access changes, invitations, submissions, publishing, restores, and deletions.
- On the draft review screen, authors can explain **What changed and why** (up to 300 characters). **Review discussion** lets the author and members with publish access exchange comments (up to 2,000 characters each, 200 per change). Private draft comments stay private until submission; withdrawing a submission hides its discussion from reviewers again. Comments retain their authors and timestamps, survive draft updates, and move into the published version. Open version comparison or a version’s discussion in history to read the thread; the author and authorized reviewers can continue commenting. The normal Files code view shows the version note without a discussion panel. Migration [009_review_comments.sql](server/src/db/migrations/009_review_comments.sql) adds the JSON columns used for draft and version discussions. Apply it with the migration command before using this feature on an existing database. Preparing this migration does not apply it automatically.
- Existing databases without migration `009` can still open projects, edit files, save drafts, and publish versions. The API detects missing comment columns and keeps discussion posting unavailable until the workspace update is applied; it never silently discards comments or creates columns during an ordinary request.
- Members with file deletion access can delete a folder from **Files**. Confirming removes the files, subfolders, version history, and drafts under that path. If the project changes before the request is saved, review the refreshed folder before trying again.
- Live projects accept text files up to 1 MB each and folder uploads up to 250 files or 10 MB per batch. Each project can store 500 published files and 25 MB total, including version history and drafts. Folder selection skips generated folders such as `node_modules`, `.git`, and `dist`, plus local `.env` files. Python `.py` source files are supported; Python caches, compiled `.pyc`/`.pyo` files, and virtual environments (`.venv`, `venv`, `.tox`, `.nox`) are skipped during folder selection. Demo uploads retain lower limits because they use browser storage. Removing a file removes its history and drafts. Restoring a version creates a new version.
- **Ask AI** starts in **Whole project** mode. It sends an inventory of eligible published files and up to 160 KB of source content to the chosen provider. Larger projects use excerpts and show coverage with each answer. Ask questions for analysis, or explicitly request a new file (for example, “Create `src/main.py` that prints Hello”). AI can propose one new file per request in either scope, including an empty project in Whole project mode. Members need both AI access and file draft permission. Use **Review new file** to inspect the path and content, then publish or submit it using your existing permissions. New-file proposals never overwrite existing files or publish automatically. **Single file** mode also supports edits to the selected file as reviewable drafts. Codence excludes recognized private credential files from AI requests. The local demo uses sample responses rather than generating new files.
- You can chat without selecting a file in **Single file** mode. Until a file is selected, requests use project context and can propose a new file, including in an empty project. Select an existing file when requesting edits to it.

## Development

Run these commands in two terminals, both from the project root.

Terminal 1 — API:

```sh
npm run dev:server
```

Terminal 2 — React app:

```sh
npm run dev
```

Open [Codence](http://localhost:5173). The API listens on port 3001. Vite forwards `/api` requests to it. Nodemon restarts the server when its source changes, and Vite updates the frontend during editing. Axios handles the client's API requests and the server's Firebase and AI provider requests.

`npm run dev` starts the client only. Keep the API terminal running when testing server requests.

The open project checks for team updates every three seconds while the browser tab is visible. It also checks when you return to the tab or reconnect. A small revision request detects changes before fetching updated project data. Notifications and the current project update together.

Change the workspace theme in **Settings → Appearance**. Dark and light preferences are saved in this browser. The sign-in screens retain their dark background. AI provider selection is available through **Settings → Manage providers**. The top-right account menu contains Profile, Settings, and Sign out; the sidebar profile opens the profile page directly.

In **Tasks**, switch between **Board** and **List**, search by task name, description, ID, or assignee, and filter by status or **Assigned to me**. Project progress always counts all project tasks. Open a task to read its details, update it according to your access, or view its linked files. Deleting a task requires confirmation and keeps the project files.

When creating a task, choose **Choose existing files** to select one or more project files, or **Choose upload** to attach a new file or version. **Create task** saves the task and its attachments together. Existing files keep their code and versions. An uploaded file is published if you have publish access; otherwise it is submitted as a draft for review. Canceling the task leaves the project unchanged.

For an existing task, use **Link existing files** to attach published project files without uploading them again. The same file can belong to multiple tasks. **Upload linked file** opens the file picker directly in the panel; choose a file, review it, then publish or submit it. You can also choose the task during a regular file upload or version update. The `task_file_links` table stores the relationships; run `npm run db:migrate` before starting the updated API.

**Task details → Task discussion** appears above Linked files and works even when no files are linked. Assigned members with task-update access, members with task management access, and members with publish/review access can post comments. Other project members can read the thread. Comments remain when task details or status change. Migration `010_task_comments.sql` adds the nullable JSON field for these discussions; older databases still load projects and tasks while posting remains unavailable until that migration is applied.

The logo beside the Codence name stays static. The standalone terminal emblem animates on sign-in and while the workspace loads. Logo and matrix animations respect the browser’s reduced-motion preference.

Open **Settings → Edit profile → Profile photo** to upload a photo for a non-Google sign-in account. Choose a PNG, JPEG, or WebP image up to 5 MB, preview the square crop, then select **Save photo**. Photos are resized in the browser to a still WebP image up to 256 × 256 pixels and 64 KB, and the API checks the format and dimensions before saving. You can remove your uploaded photo from the same screen. Google sign-ins continue using their Google photo. Migration `011_profile_photo_uploads.sql` expands the existing photo field without changing existing values. Comments use the author’s current member profile photo, including on older comments; updating a photo refreshes project revisions so teammates receive it through workspace sync.

Personal AI connections are account settings, independent of project roles. Use **AI settings → Claude/OpenAI** to connect or replace your own key; leave the replacement field blank to keep the saved key. Keys are never shown again, sent in settings responses, or stored in browser storage. **Remove saved key** requires confirmation and switches an active personal provider back to Gemini. Provider usage is charged to the connected account. Access checks use the provider’s model metadata endpoint without generating a chat response. [OpenAI model access](https://developers.openai.com/api/reference/resources/models/methods/retrieve) · [Claude model access](https://platform.claude.com/docs/en/api/models/retrieve)

OpenAI response requests include an explicit JSON directive in the input messages as required by JSON mode. A saved/validated key does not confirm available API credits. If the provider reports `credit_balance_exhausted`, add credits in OpenAI API billing; spending/usage-limit failures require checking the applicable limits. These failures are shown separately from temporary rate limits and are not automatically retried. See [OpenAI JSON mode](https://developers.openai.com/api/docs/guides/structured-outputs#json-mode) and [API error codes](https://developers.openai.com/api/docs/guides/error-codes).

Migration `008_personal_ai_keys.sql` adds encrypted personal credentials. Run `npm run db:migrate` before starting the updated API. Back up `AI_KEY_ENCRYPTION_SECRET` separately from the database, keep it in the server environment, and copy the same value to your deployment. Changing or losing it makes saved keys unreadable; users must reconnect their providers. The demo uses sample responses and does not accept personal keys.

In the notification bell, use **Select** to choose multiple items, then **Mark as read** or **Delete selected**. **Select all** applies to the current filter. Deleting one or several notifications requires confirmation with **Cancel**, and **Undo** restores the last deleted batch. Notification read and delete preferences are stored in the browser for each account and project.

Run `npm run lint` from the project root to check the client and server with ESLint. Use `npm run lint:fix` to apply available automatic fixes. Each folder also has its own `lint` and `lint:fix` commands. Run `npm test` for the server tests and `npm run build` for the client production build.

Check [API health through Vite](http://localhost:5173/api/health). Expected response:

```json
{ "status": "ok", "service": "codence-api" }
```

If you change `PORT` in `server/.env`, update `API_PROXY_TARGET` in `client/.env` to match and restart both processes. Port 5173 is fixed so Vite reports an occupied port rather than silently changing the app's origin.

## Build and run together

```sh
npm run build
npm start
```

Open [the built application](http://localhost:3001). Express serves `client/dist/` and `/api` from the same address. Rebuild after frontend changes. On a hosting service, set `HOST=0.0.0.0` and use its assigned `PORT`.

`npm run preview` is also available for a Vite preview of the client; its `/api` proxy still needs the server running separately.

## Cloud deployment with Aiven and Render

Aiven hosts the MySQL database. One Render **Web Service** runs Express, which serves both the React build and `/api` on the same HTTPS URL. Firebase handles sign-in.

### 1. Create the MySQL service on Aiven

1. In Aiven Console, create an **Aiven for MySQL** service. Wait until it is running. Choose a tier available to your account. [Aiven MySQL setup](https://aiven.io/docs/products/mysql/get-started)
2. Open the service's **Overview → Quick connect**. Copy the host, port, username, and password. Use the database name shown by Aiven, often `defaultdb`, or create `codence` in **Databases** if you prefer. Download the Aiven CA certificate from the connection details. [Aiven connection settings](https://aiven.io/docs/products/mysql/howto/connect-from-mysql-workbench)
3. Fill in your local `server/.env` with the values below before running the migration from your computer. Keep the CA file outside the repository. The path below is an example for Windows.

   ```dotenv
   MYSQL_HOST=your-service.aivencloud.com
   MYSQL_PORT=your-aiven-port
   MYSQL_DATABASE=defaultdb
   MYSQL_USER=your-database-user
   MYSQL_PASSWORD="your-database-password"
   MYSQL_TLS=true
   MYSQL_CA_FILE=C:/certs/aiven-ca.pem
   ```

4. If your Aiven service has an IP filter, allow your current public IP temporarily for the migration. For Render runtime access, allow the outbound ranges listed under **Connect → Outbound** on your Render service. [Aiven network access](https://aiven.io/docs/platform/howto/restrict-access) · [Render outbound addresses](https://render.com/docs/outbound-ip-addresses)

### 2. Apply the database schema

From the Codence root on your computer, use the Aiven configuration in `server/.env` and a database user with schema migration privileges:

```sh
npm run setup
npm run db:migrate
```

For an upgrade from the original two-table schema, back up the database and stop the old application before running the migration. The command creates the relational tables and migrates existing project records. In MySQL Workbench, select the Aiven database and run `SHOW TABLES;` to confirm the Codence tables, including `tasks`, `files`, `file_versions`, and `project_audit`. Repeat the migration step for future schema changes before deploying the updated code.

### 3. Create the Render Web Service

Push the project to a Git repository and connect it in Render. Include both `client/` and `server/` with their lockfiles. Keep local `.env` files, certificate files, and service-account JSON out of Git. Set up a **Web Service** with these values. [Render Web Services](https://render.com/docs/web-services)

| Render setting | Value |
|---|---|
| Runtime | Node |
| Root Directory | Leave blank so Render uses the repository root |
| Build Command | `npm run setup && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

In the service's **Environment** tab, add the following groups before the first build. Set `SKIP_INSTALL_DEPS=true` so the build command handles both package installs. Set `NPM_CONFIG_INCLUDE=dev` so Vite and Tailwind are available during the build. [Render environment variables](https://render.com/docs/environment-variables)

| Setting | Value |
|---|---|
| `NODE_VERSION` | `24.x` |
| `HOST` | `0.0.0.0` |
| `PORT` | Leave unset in the dashboard to use Render's assigned value |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD` | Aiven connection details. Use a database account with access to the Codence database. |
| `MYSQL_TLS`, `MYSQL_CA_FILE` | `true` and `/etc/secrets/aiven-ca.pem`. Add the downloaded CA certificate under **Secret Files** as `aiven-ca.pem`. |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | Your Firebase web app configuration, available at build time |
| `VITE_DEMO_MODE` | `false` |
| `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY` | Same Firebase project ID and web API key as the client |
| `GOOGLE_APPLICATION_CREDENTIALS` | `/etc/secrets/firebase-admin.json`. Upload the Firebase service-account JSON under **Secret Files** as `firebase-admin.json`. This replaces the inline `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` settings. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | The owner’s key and model for the shared default assistant. |
| `AI_KEY_ENCRYPTION_SECRET` | Copy the stable value from `server/.env`; it encrypts students’ saved personal keys. Keep it private and backed up. |
| `ANTHROPIC_MODEL`, `OPENAI_MODEL` | Optional default model IDs for personal connections. Students supply their own API keys in the app. |

Render mounts the two uploaded files under `/etc/secrets/` at runtime. Keep database credentials, Firebase Admin credentials, and AI keys out of `VITE_*` variables. The deployed client uses the same origin for API calls, so `API_PROXY_TARGET` is only needed for local Vite development. [Render environment variables and secret files](https://render.com/docs/configure-environment-variables) · [Render Node version](https://render.com/docs/node-version)

### 4. Enable sign-in and check the deployed app

1. In Firebase Authentication, enable **Email/Password** and **Google**. Under **Settings → Authorized domains**, add the hostname Render assigned, for example `codence.onrender.com`. Add your custom hostname too if you use one. Keep `VITE_FIREBASE_AUTH_DOMAIN` set to the value from your Firebase web app configuration. [Firebase Google sign-in](https://firebase.google.com/docs/auth/web/google-signin)
2. Deploy and open your Render URL. Open `/api/health` on that URL to check that Express started. Then sign in and create a project and task to verify Firebase and Aiven, reload to check persistence, and try a file upload.
3. If you configured AI, ask a question about an uploaded file and review the draft before publishing. Test an invite in a second browser profile using the invited account's email.
4. If the app cannot reach Aiven, compare the host and port with **Quick connect**, check the Aiven IP filter, and verify the CA file name matches `MYSQL_CA_FILE`. If Firebase settings change, rebuild and deploy so Vite includes the new values. [Render deploy settings](https://render.com/docs/deploys)

## Tests

```sh
npm test
```

Runs the server's Node test suite for health, JSON errors, project permissions, invitation acceptance, publish conflicts, and AI draft review. The workspace test uses an in-memory store and stubbed identity and AI. Follow **First live check** after adding your credentials.

## Folder structure

```text
codence/
├── client/
│   ├── public/assets/       # Icons, logos, and static assets
│   ├── src/
│   │   ├── components/     # Shared UI, workspace layout, code editor
│   │   ├── pages/          # Feature screens
│   │   ├── services/       # API requests
│   │   ├── hooks/          # Reserved for shared hooks
│   │   ├── data/           # Demo data and local persistence
│   │   ├── styles/         # Tailwind entry and feature styles
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── tests/              # Reserved for frontend tests
│   ├── .env.example
│   ├── index.html
│   ├── vite.config.js
│   ├── package.json
│   └── package-lock.json
├── server/
│   ├── src/
│   │   ├── config/         # Server environment settings
│   │   ├── db/migrations/  # MySQL schema and persistence
│   │   ├── routes/         # HTTP endpoint definitions
│   │   ├── controllers/    # Request handlers
│   │   ├── middleware/     # Shared request/error handling
│   │   ├── services/       # Publishing, validation, and AI operations
│   │   ├── app.js          # Configure Express
│   │   └── index.js        # Start the server
│   ├── tests/
│   ├── .env.example
│   ├── package.json
│   └── package-lock.json
├── .gitignore
├── package.json            # Root shortcut commands
├── README.md
├── plan.md
└── roadmap-completion.md
```

Each package can also run independently: use `npm run dev` inside `client/` or `server/`. Install future frontend packages from `client/` and backend packages from `server/`.

Demo data stays in the browser on its original origin. Live workspaces start in MySQL and are scoped to the signed-in account's memberships.

## Planning

- [System plan](plan.md)
- [Completion roadmap](roadmap-completion.md)
- Implementation references: [Vite proxy](https://vite.dev/config/server-options.html#server-proxy) and [Express static files](https://expressjs.com/en/starter/static-files/).
