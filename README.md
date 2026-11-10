# Codence

A shared workspace for code files, version history, tasks, and reviewed AI edits.

The React/Vite client connects to an Express API. Firebase handles accounts; MySQL-compatible TiDB stores workspace data. Gemini is the shared AI provider, with optional personal Claude and OpenAI connections.

## Run locally

Use Node.js 22.13+ (22.x) or Node.js 24+ and npm. From the project root:

```sh
npm run setup
```

Start the API and frontend in separate terminals:

```sh
npm run dev:server
```

```sh
npm run dev
```

Open [Codence](http://localhost:5173). The API runs on port 3001; Vite forwards requests under /api to it. Check [API health](http://localhost:5173/api/health) for an OK response.

## Configuration

Local settings live in client/.env and server/.env. Both files are ignored by Git. Existing settings are already configured; preserve them when updating the project. On a fresh checkout, create these files in your editor using the settings below. Do not copy secrets into source code or commit them.

### Frontend: client/.env

| Setting | Purpose |
|---|---|
| API_PROXY_TARGET | Local API address; defaults to http://127.0.0.1:3001 |
| VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID | Firebase web app settings |
| VITE_DEMO_MODE | false for live accounts; true for the optional browser-only sample workspace |
| VITE_PUBLIC_APP_URL | Optional deployed frontend address for copied invitations; leave blank to use the current browser address |

VITE_* settings are public and included in the frontend build. Restart Vite or rebuild after changing them. Enable Email/Password and Google in Firebase Authentication, and authorize localhost and any deployed frontend domain.

### Backend: server/.env

| Setting | Purpose |
|---|---|
| PORT, HOST | Defaults: 3001 and 127.0.0.1; use HOST=0.0.0.0 on a hosting service |
| TRUST_PROXY_HOPS | Defaults to 0; set only for a known trusted reverse proxy configuration |
| MYSQL_HOST, MYSQL_PORT, MYSQL_DATABASE, MYSQL_USER, MYSQL_PASSWORD | Active database connection; TiDB uses port 4000 and database codence |
| MYSQL_TLS | true for the hosted database |
| MYSQL_CA_FILE | certs/isrgrootx1.pem for the bundled TiDB CA; relative paths always resolve from server/, including on Vercel |
| MYSQL_CA_PEM | Optional inline PEM with literal \n separators; takes priority over MYSQL_CA_FILE |
| FIREBASE_PROJECT_ID, FIREBASE_WEB_API_KEY | Firebase project ID and the web app's API key |
| FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY | Firebase Admin service-account credentials |
| GMAIL_USER, GMAIL_APP_PASSWORD | Gmail sender address and its 16-character Google App Password; used only by the backend for password reset emails |
| PASSWORD_RESET_APP_URL | Frontend origin for reset links, e.g. https://codence-rho.vercel.app/; must use HTTPS except for explicit localhost development |
| GOOGLE_APPLICATION_CREDENTIALS | Alternative to inline Admin credentials: an absolute path to the service-account JSON outside the repository |
| GEMINI_API_KEY, GEMINI_MODEL | Shared default assistant credentials and model |
| AI_KEY_ENCRYPTION_SECRET | Stable secret encrypting saved personal AI keys; retain the existing value |
| ANTHROPIC_MODEL, OPENAI_MODEL | Optional default model IDs for personal provider connections |

Restart the API after changing server/.env. The CA certificate is public; database passwords, service-account credentials, and AI keys remain private. Back up AI_KEY_ENCRYPTION_SECRET securely: changing it makes previously saved provider keys unreadable.

## Database

The active local configuration uses TiDB. The completed transfer preserved project IDs, users, files, versions, tasks, discussions, invitations, and encrypted provider settings.

- [schema.sql](server/src/db/schema.sql) contains all 15 tables through migration 011 for a new, empty database. It creates tables without importing existing projects.
- [migrations/](server/src/db/migrations/) and the migration runner support database upgrades. Back up first and review each upgrade for the target database before applying it. The schema and migration files are not executed by starting the app.
- For an approved schema upgrade, use npm run db:migrate. Do not run an initial schema import against the already populated database.
- TiDB can allocate auto-generated IDs in blocks, so IDs may have gaps. Existing IDs remain unchanged.
- server/backups/ contains private migration snapshots, import SQL, verification results, and the previous connection configuration. It is ignored by Git and unused by the running app. Keep these backups private; do not place them in client/public/.

## Workspace behavior

- Owners manage projects, invitations, members, and Editor permissions. Viewers read published content; Editors receive specific task, file, publishing, deletion, and AI permissions.
- Invitations use Generate invitation link → Copy link. Share the link through Messenger or another messaging app. The recipient must have a registered Codence account and sign in with the invited email. Links expire after seven days and can be accepted once. No email service is required.
- Public invitation links require a deployed frontend and an accessible API using the same database. A localhost address works only on the same computer.
- Files support text uploads, folders, version history, drafts, comparisons, and restores. Uploads allow up to 250 files or 10 MB per batch, with a 1 MB per-file limit. Generated folders and private credential files are skipped.
- Conflicting updates stay in drafts for review. Publishing checks the current version within a database transaction.
- Task discussions appear in Task details above Linked files. Review discussions belong to the relevant draft or published version and retain their authors and timestamps.
- Ask AI works without an uploaded file and can propose a new file or edits for review. Proposals require explicit publishing and cannot overwrite an existing path as a new file.
- Personal Claude/OpenAI keys are encrypted on the server. Connecting a key validates model access; generating responses also requires available provider credits.
- Non-Google accounts can upload a profile photo in Profile. Google accounts use their Google profile photo.
- Password reset validates the email against registered Codence and Firebase accounts and requires an existing password sign-in provider. Google-only accounts see “This account uses Google. Continue with Google to sign in.” without generating a code or sending an email. Accounts linked to both Google and password can still reset their Codence password. For eligible accounts, Firebase Admin generates a one-time code and Gmail SMTP sends a Codence email. Its button opens the dark Codence reset page directly at PASSWORD_RESET_APP_URL. This does not require changing Firebase's email template Action URL. The page verifies the code before asking for a new password and requires matching passwords. The code and password are never returned by the public reset-request endpoint.
- The green sent confirmation appears only after Gmail accepts the recipient; invalid/unregistered emails, missing sender configuration, and delivery failures show red feedback. Actual inbox delivery still depends on Gmail and the recipient's spam filtering. Demo mode simulates the request. The endpoint is rate limited. Existing emails keep their old destination, so request a new email after deploying this flow. Firebase's separate verification/restoration emails retain their configured action URL; the Codence page can also handle those actions if configured later.
- Notifications belong to the current account, project, and membership. Accepting an invitation starts without historical alerts; updates notify members present when they occurred. Removing and re-inviting someone starts a new notification boundary. Project history stays available through the normal project views. The existing project_audit table stores notification recipients and membership boundaries, so no schema migration is needed. Older invitations use known activity timestamps; undated historical task/draft alerts are withheld until another change occurs.

## Checks

```sh
npm run lint
npm test
node --test client/tests/api-error.test.js client/tests/email-action.test.js client/tests/invitation-link.test.js client/tests/profile-render.test.js
npm run build
```

The server tests use an in-memory store and stubbed authentication/providers. For a live check, sign in, open an existing project, upload a file, inspect its history, and test an invitation with a second account.

## Production

### Gmail password reset setup

1. Choose a Gmail account to send Codence emails. This is one application sender, independent of project owners. Recipients can use any registered email provider.
2. Enable [Google 2-Step Verification](https://myaccount.google.com/security), then create an [App Password](https://myaccount.google.com/apppasswords) named Codence. Some managed or protected Google accounts do not offer App Passwords. Use the generated 16-character App Password, not your normal Google password.
3. In Vercel → Codence → Settings → Environment Variables, add the following for **Production**. Also add them for Preview only if those deployments should send real emails. These are backend variables: never prefix them with VITE_.

```dotenv
GMAIL_USER=your-sender@gmail.com
GMAIL_APP_PASSWORD=your-16-character-app-password
PASSWORD_RESET_APP_URL=https://codence-rho.vercel.app/
```

4. Keep the existing Firebase Admin credentials configured for the same Firebase project as the frontend. Authorize codence-rho.vercel.app in Firebase Authentication → Settings → Authorized domains. Leave the blocked template Action URL unchanged.
5. Push all code changes, including server/package.json and server/package-lock.json, and redeploy. Changing Vercel variables requires a new deployment. Request a **new** reset email from the deployed app. The button should open https://codence-rho.vercel.app/?mode=resetPassword&oobCode=... and show the Codence password form. Test with your own registered account.

For local testing, add the same three variables to the ignored server/.env and restart the API. Use PASSWORD_RESET_APP_URL=http://localhost:5173/ to open the local form, or retain the deployed URL to open the production form. Missing settings produce an error rather than falling back to Firebase's white page. Gmail may impose sending limits or reject sign-ins from a hosting provider; check the sender account if SMTP delivery fails. The backend uses verified TLS to smtp.gmail.com:465. Never paste the App Password into chat or commit it.

This flow uses Firebase's [Admin-generated action links](https://firebase.google.com/docs/auth/admin/email-action-links), a custom Codence handler, and [Nodemailer Gmail SMTP](https://nodemailer.com/usage/using-gmail/).

### Deploy to Vercel

The root [vercel.json](vercel.json) builds client/dist/ and routes /api requests to [api/index.mjs](api/index.mjs). Both use one deployment URL. The entry exports Express without starting another HTTP listener. Private environment files and migration backups are excluded from deployment.

The server scopes a jose 5.10.0 override to jwks-rsa, Firebase Admin's signing-key dependency. It provides both CommonJS and ESM exports and avoids the ERR_REQUIRE_ESM startup failure in serverless loaders that cannot require an ESM-only package. Keep server/package.json and server/package-lock.json together when deploying. The Vercel regression test disables native require(esm), loads the real API entry, and checks signing-key conversion against valid and tampered RSA signatures. See the [upstream compatibility report](https://github.com/auth0/node-jwks-rsa/issues/507).

1. Push the current project code, vercel.json, api/index.mjs, and server/certs/isrgrootx1.pem to your Git repository. Keep .env files and server/backups/ private.
2. In Vercel, choose Add New → Project and import that repository. Use the repository root, not client/ or server/.
3. Use these settings (the config file supplies the install, build, and output values):

| Vercel setting | Value |
|---|---|
| Framework Preset | Other |
| Root Directory | Repository root; leave the default ./ |
| Node.js Version | 24.x |
| Install Command | npm run setup |
| Build Command | npm run build |
| Output Directory | client/dist |

4. Under Environment Variables, select Production. Copy the four VITE_FIREBASE_* values from client/.env and set VITE_DEMO_MODE=false. Leave VITE_PUBLIC_APP_URL unset to use the deployed browser address automatically.
5. Copy the MYSQL_* connection settings, Firebase Admin settings, FIREBASE_WEB_API_KEY, GEMINI_API_KEY, GEMINI_MODEL, and AI_KEY_ENCRYPTION_SECRET from server/.env into the same Vercel project. Retain the existing encryption secret. For TiDB, set MYSQL_TLS=true and MYSQL_CA_FILE=certs/isrgrootx1.pem; leave MYSQL_CA_PEM empty unless intentionally supplying a different CA. Use FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY for Admin authentication rather than a local GOOGLE_APPLICATION_CREDENTIALS path. The private key can use literal \\n separators. Local HOST, PORT, and API_PROXY_TARGET are not needed by this Vercel entry.
6. Deploy, then add the assigned *.vercel.app hostname in Firebase Authentication → Settings → Authorized domains. Keep VITE_FIREBASE_AUTH_DOMAIN set to the Firebase app configuration value.
7. Open /api/health on the deployed address, then sign in and open an existing project. Check a file, task discussion, and invitation. Changing environment variables requires a new deployment.

Do not run the initial SQL import again: TiDB already contains the workspace. If a deployed database connection times out, review the TiDB endpoint's IP access policy for the deployment's network.

Vercel Functions limit each request and non-streamed response to 4.5 MB. Codence's local folder upload and project limits are higher, so large upload batches or large project responses can exceed the host limit. Use smaller batches; a long-running Node host or a separate upload/data-transfer design is required for the full local size limits. See [Vercel function limits](https://vercel.com/docs/functions/limitations), [Node functions](https://vercel.com/docs/functions/runtimes/node-js), and [project configuration](https://vercel.com/docs/project-configuration/vercel-json).

### Run on a Node server

```sh
npm run build
npm start
```

Express serves client/dist/ and /api from one address. Configure the server environment on the host, retain the same encryption secret, and provide the CA certificate path for that environment. Make Firebase VITE_* settings available during the build and authorize the deployed domain in Firebase Authentication.

## Project structure

```text
client/
  public/assets/       Icons and provider logos used by the app
  src/                 React components, pages, hooks, data helpers, and styles
  tests/               Frontend helper and rendering tests
server/
  certs/               Active TiDB CA certificate
  src/config/          Server and Firebase settings
  src/db/              Schema, migrations, and database persistence
  src/routes/          API routes
  src/services/        Permissions, publishing, validation, and AI providers
  tests/               Server tests
  backups/             Private local migration backups; ignored by Git
shared/                Notification identifiers used by the client and API
package.json           Root setup, development, build, and test commands
api/index.mjs          Vercel API entry using the existing Express app
vercel.json            Vercel build, API routing, and function configuration
README.md              Setup and project documentation
```
