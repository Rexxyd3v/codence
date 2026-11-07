# Codence — System Architecture and Build Plan

Build Codence around one main flow: **a student uploads a code update, the team sees exactly what changed, and the update is linked to a task.** The AI assistant will use the same review and publishing process as a manual edit.

## 1. Architecture and technology stack

```text
Student → React workspace
           ├── Firebase Authentication → Accounts and sign-in
           └── Express API
                ├── MySQL on Aiven → Projects, files, versions, and tasks
                └── AI providers  → Gemini by default, Claude or OpenAI by choice
```

| Part | Technology | What it handles |
|---|---|---|
| **Frontend** | React, Vite, React Router | Dashboard, project pages, file uploads, task board, and AI settings |
| **Code editor** | Monaco Editor | Viewing and editing code in the browser. [Monaco Editor](https://github.com/microsoft/monaco-editor) |
| **Backend** | Node.js + Express | Project permissions, uploads, file publishing, ZIP downloads, and AI requests |
| **Authentication** | Firebase Auth + Firebase Admin SDK | Firebase handles signup, login, and password reset. Express checks the Firebase ID token on protected requests. [Firebase token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens) |
| **Database** | MySQL on Aiven Free | Stores project data, code files, drafts, and file history. [Aiven free tier](https://aiven.io/docs/products/mysql/concepts/mysql-free-tier) |
| **Hosting** | Render Free Web Service | Express serves the React build and API from one URL. Keep files in MySQL because Render’s local storage is temporary. [Render free limits](https://render.com/docs/free) |

## 2. Main screens and UI/UX

| Screen | What students see and do |
|---|---|
| **My Projects** | Open a project, create one, or accept an invite. Each project shows its latest activity and open tasks. |
| **Project Overview** | See recent code updates, who made them, and which tasks are ready for review. |
| **Files** | Use a file tree on the left and a code viewer or editor in the center. Main buttons are **Upload Files**, **Upload New Version**, and **Download ZIP**. |
| **Review Changes** | See old and new code side by side, link the update to a task, then choose **Publish Changes**. On small screens, show changes in a single column. |
| **Task Board** | See tasks under **To Do**, **In Progress**, **For Review**, and **Done**. Open a task to see its assignee and linked code updates. |
| **Members and AI Settings** | Project owners manage access in **Members**. Each student chooses their own provider and model in **AI Settings**. |

Use a clean dashboard with a dark navy sidebar, light content panels, and a green accent for primary actions. Label changes **Added** or **Removed** alongside the colors. In the file view, put **Version History** next to the current version so beginners know where to look when a file changes.

## 3. Database and permissions

The backend uses separate relational tables for projects, members, tasks, files, versions, drafts, invitations, and AI settings. The migration also moves workspace records from the earlier project JSON column. Each project write locks the project row and saves changes within one transaction.

| MySQL tables | What they store |
|---|---|
| `users`, `projects`, `project_members`, `project_invites` | Student profiles linked to Firebase IDs, project details, roles, and invites |
| `files`, `file_versions` | File paths, current versions, previous code, who published each version, and when |
| `change_drafts` | Manual uploads and AI edits waiting for review, plus the version each edit started from |
| `tasks` | Task details, assignee, and status. A published file version can link to a task. |
| `ai_settings`, `ai_credentials` | Each student’s selected provider and encrypted personal Claude/OpenAI keys with their chosen model. Gemini uses Codence’s shared server key by default. |
| `project_activity`, `file_path_counters` | Recent publishing activity and next version numbers for removed paths |

Use three roles to start. **Owners** manage members, **editors** work on files and tasks, and **viewers** can review project content. Express checks the user’s role before every project action.

## 4. File uploads, conflicts, and AI edits

- **New file.** Check the full path within the project. If `src/Login.jsx` already exists, prompt the student to rename the upload or choose **Upload New Version**. Enforce this rule in MySQL so it works even if two people upload at the same time.
- **New version from VS Code.** Ask the student which version they worked from. If a teammate has already published a newer version, keep the upload as a draft. Show **the version they started from**, **the latest team version**, and **their draft** so they can resolve the differences.
- **Publishing and restoring.** Express checks the latest version again when the student publishes. The check and save happen in one database transaction so a simultaneous edit cannot overwrite someone else’s work. Restoring an old version creates a new history entry. [MySQL locking reads](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html)
- **AI edits.** The student selects a file and asks for an explanation or edit. **Google Gemini is the default provider and uses the Codence owner’s server key.** Students can connect Anthropic Claude or OpenAI with their own API key in **Settings → Manage providers**. Personal keys are validated, encrypted in `ai_credentials`, scoped to the signed-in account, and never returned to the client. Alternative providers never use another user’s key or a shared server key. Removing the selected personal connection restores Gemini. The student reviews a proposed edit, then publishes it through the same version checks as a manual upload.

## 5. Build order

1. **Accounts and private projects.** Get signup, login, password reset, invites, and role checks working with two student accounts.
2. **File workspace.** Add folder upload, file viewing and editing, duplicate prevention, and ZIP download. Start with text-based code files.
3. **Version history and conflicts.** Add comparisons, restore, and draft review. Test two students editing the same starting version.
4. **Tasks and progress.** Add task management, link published updates to tasks, and show team progress on the dashboard.
5. **AI assistance.** Start with Gemini and one file per request. Add provider switching once the preview and publish flow works.
6. **Deployment and student testing.** Deploy to Render and Aiven. Ask students to upload an edit, find a teammate’s change, and identify which task it belongs to. Watch where they get stuck.

**First demo target:** Ana publishes a change to `Login.jsx` while Ben is editing an older copy. Codence keeps Ben’s upload as a draft. He reviews both edits, publishes the resolved version, and links it to **Fix login validation**. The team can then see **what changed, who changed it, when, and for which task**.

## 6. Project folder structure

Use `client/` for the React frontend and `server/` for the Express backend. `server` is the backend folder; there is no need for a separate `backend/` folder alongside it.

The frontend lives in `client/` and the Express backend lives in `server/`. The API includes Firebase authentication, MySQL workspace persistence, and configurable AI adapters. See `README.md` for environment templates and run commands.

```text
codence/
├── client/
│   ├── public/
│   │   └── assets/             # Logos, icons, and static images
│   ├── src/
│   │   ├── components/         # Reusable UI and workspace layout
│   │   ├── pages/              # Auth, overview, files, tasks, team, AI
│   │   ├── services/           # API requests and Firebase setup
│   │   ├── hooks/              # Reserved for shared React hooks
│   │   ├── data/               # Demo/sample data
│   │   ├── styles/             # Tailwind entry and feature styles
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── tests/                  # Reserved for frontend tests
│   ├── .env.example            # Vite proxy configuration example
│   ├── index.html
│   ├── vite.config.js
│   ├── package.json
│   └── package-lock.json
├── server/
│   ├── src/
│   │   ├── config/             # Environment and Firebase Admin
│   │   ├── db/
│   │   │   └── migrations/     # MySQL schema, connection, and persistence
│   │   ├── routes/             # Endpoint paths and middleware
│   │   ├── controllers/        # Validate requests and send responses
│   │   ├── middleware/         # Shared error handling
│   │   ├── services/           # Validation, publishing, and AI
│   │   ├── app.js              # Configure Express and register routes
│   │   └── index.js            # Start the server
│   ├── tests/                  # Health and API error tests
│   ├── .env.example            # Server variable names, no secrets
│   ├── package.json
│   └── package-lock.json
├── .gitignore
├── package.json                # Root shortcut commands, no dependencies
├── README.md
├── plan.md
└── roadmap-completion.md
```

### Simple organization rules

- Keep React, Vite, Tailwind, and UI dependencies in `client/package.json`.
- Keep Express, MySQL, Firebase Admin, and AI provider dependencies in `server/package.json`.
- Group backend files by feature, such as `routes/projects.js`, `controllers/projects.js`, and `services/projects.js`. Add them when implementing that feature.
- A route selects middleware and a controller. The controller validates the request and calls a service. The service performs database or provider work.
- Let the client call `/api` endpoints. The server verifies identity and project permissions before accessing data.
- Store database credentials, Firebase Admin credentials, and AI keys only on the server. Vite client environment values are visible to users.
- Use separate ignored `.env` files for local configuration and commit only placeholder `.env.example` files.
- Keep generated `node_modules/` and `dist/` folders out of version control. The client build will be generated in `client/dist/`.
- In development, configure Vite to proxy `/api` requests to Express. For the planned single-service deployment, Express serves `client/dist/` and the API.

Keep plain JavaScript and small, readable functions. Shared hooks and services should be added when they remove repeated logic; extra architectural layers are not required.
