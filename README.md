<p align="center">
  <img src="assets/codence-banner.png" alt="Codence" width="420" />
</p>

**A web-based code collaboration and task progress tracking system for student teams.**

Codence gives student teams one workspace for source files, code reviews, and tasks. Groupmates can see which version is current, who made a change, why it was made, and which task it belongs to.

[Open Codence](https://studiocodence.tech/)

## Why Codence was built

When students share code through chat or a shared drive, a group can end up with several copies of the same file. The latest copy may be hard to identify, and the explanation for a fix can get buried in messages. The task list can also get out of sync with the actual code.

Codence was built for groups that need a way to collaborate while they are still learning Git workflows. A student can upload an update from the browser, link it to the task it addresses, and ask a teammate to review it before publishing. The team can follow the work from the original problem to the published fix.

## Features

| Feature | What you can do |
| --- | --- |
| **Private and public workspaces** | Invite groupmates by email, control what Owners, Editors, and Viewers can do, or share published code in a public project. |
| **Credential & secret protection** | Restrict `.env` and credential files to Owners and permitted Editors (`files.viewSecrets`), keep them hidden from public visitors and AI context, and scan uploads or projects for hardcoded secrets before making a project public. |
| **File sharing and version history** | Upload source files or folders, see who published each version, compare changes side by side, and restore earlier versions with the right permissions. |
| **Code reviews** | Submit a draft, choose a reviewer, discuss specific lines, and approve or request changes. A teammate with publishing access can then release the reviewed update. |
| **Task board** | Assign tasks, track their status, link relevant project files, and discuss the work in Task details. Attach or paste screenshots to show what needs fixing. |
| **AI assistance** | Ask questions about the project, a file, or selected lines. Review suggested edits and new files as drafts before publishing. Gemini is the default provider, with optional Claude and OpenAI accounts. |
| **Chat history** | Reopen past AI conversations, delete individual chats, or clear the project's chat history from the current browser. |
| **Accounts and notifications** | Sign in with Google or email and password, manage your profile photo, and see project activity and review assignments. |

## Example workflow

1. Create a task called **Fix animation timing**. Assign it to a teammate and attach a screenshot showing the problem.
2. The assignee uploads an updated `animation.cpp`, links it to the task, and writes a note explaining the fix.
3. The assignee submits the draft and chooses a reviewer. The reviewer opens it under **Reviews → Assigned to me**, compares the versions, and leaves feedback or approves the change.
4. A teammate with publishing access publishes the update. The team can find the latest code in **Files** and update the task to **Done** when the fix is complete.

## Tech stack

| Area | Technologies | How Codence uses them |
| --- | --- | --- |
| **Frontend** | JavaScript (ES modules), JSX, HTML, React, React DOM | Renders the workspace, task board, file browser, and assistant. |
| **Styling and fonts** | CSS, Tailwind CSS, Fontsource, DM Sans, IBM Plex Mono | Styles the interface and gives code and file paths a monospaced typeface. |
| **Code editing and review** | React Simple Code Editor, Prism React Renderer, `diff` | Enables browser-based editing, syntax highlighting, and line-by-line version comparisons. |
| **File and chat utilities** | `fflate`, React Markdown, Canvas, Clipboard events, Web Storage | Exports project files as ZIP archives, renders AI replies, prepares uploaded and pasted images, and stores chat history in the browser. |
| **Backend** | Node.js, Express, Axios, `express-rate-limit` | Serves the REST API, makes HTTP requests from the browser and server, and limits repeated requests. |
| **Database** | TiDB, MySQL-compatible SQL, `mysql2` | Stores projects, source versions, tasks, reviews, and account records. |
| **Authentication and security** | Firebase Authentication, Firebase Web SDK, Firebase Admin SDK, Node.js Crypto | Supports Google and password sign-in, verifies Firebase ID tokens, and encrypts personal AI keys with AES-256-GCM. |
| **AI providers** | Google Gemini API, Anthropic Claude API, OpenAI API | Supports code questions, review suggestions, and proposed edits or new files. |
| **Email** | Nodemailer, Gmail SMTP | Delivers project invitations and password reset links. |
| **Hosting and source control** | Vercel, Vercel Functions, Git, GitHub | Hosts the frontend and API and tracks changes to the project source. |
| **Development and quality checks** | npm, Vite with React and Tailwind plugins, Rollup, Nodemon, ESLint with React Hooks rules, Node.js test runner | Manages packages, builds the frontend, reloads the development API, checks code, and runs tests. |
