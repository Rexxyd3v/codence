# Codence Permission Enhancement Plan

Codence lets Owners choose what each Editor can do inside each project. The backend checks the granted actions before writing records, publishing changes, or sending project code to an AI provider.

## Roles

| Role | Access |
|---|---|
| **Owner** | Full project control. Manage invitations, member roles, Editor permissions, project settings, tasks, files, publishing, and project deletion. |
| **Editor** | Can view project content. The Owner grants specific write and AI permissions per member. An Editor can have different access in different projects. |
| **Viewer** | Read project overview, tasks, files, and published history. Viewer access gives no project write or AI permissions. |

Owners can manage shared project records and submitted reviews. A member's personal drafts stay private until they submit them. Account credentials and AI service keys remain separate from project access.

## Editor permissions

| Permission | What it allows | Suggested default for a new Editor |
|---|---|---|
| Update assigned tasks | Change the status of a task assigned to their account | On |
| Manage tasks | Create tasks and edit title, description, assignee, or status | Off |
| Delete tasks | Delete project tasks | Off |
| Draft file changes | Upload text files or folders into drafts, edit code, and save or discard their own drafts | On |
| Publish file changes | Publish new files and versions after the latest-version check | Off |
| Restore versions | Restore an older version as a new version. Requires **Publish file changes**. | Off |
| Delete files | Remove a file and its history after confirmation | Off |
| Use AI on project code | Send the selected file to a configured provider. AI edits require **Draft file changes**. | Off |

Offer presets as a shortcut. **Task contributor** can update assigned tasks. **Code contributor** can draft changes. **Maintainer** can manage tasks and publish changes. The Owner can adjust individual options after choosing a preset. Deleting records and using AI are separate choices.

The Owner can set permissions when creating an invitation or change them later in **Members → Edit access**. Show a short summary such as “Can draft code and update assigned tasks.” Keep member administration, role assignment, and project deletion reserved for Owners. Protect the last Owner from removal or demotion.

## Publishing and review

An Editor with draft access can prepare a change and submit it for review. The reviewer sees the draft, its base version, and the diff. The Owner or an Editor with publish access can publish the submitted revision. Direct uploads that publish immediately require both draft and publish access. If the file changes after submission, Codence returns the draft to its author to resolve the conflict. Folder uploads from an Editor without publish access become individual drafts.

Start with this draft and publish distinction. A later project setting can require a different person to approve every change, including changes made by members with publish access. If added, approval must identify the exact draft revision and base version so later edits require a new approval.

## Implementation

1. Add a MySQL migration to store granted permissions for each Editor membership and pending invitation. Store preset choices as explicit permission values. Preserve existing Editors' effective access during migration and label their settings **Existing access** until the Owner reviews them.
2. Add a single server function that resolves the signed-in member's permissions. Check the needed permission on each endpoint. Check project membership and permission again inside the write transaction so revoked access and concurrent publishes are handled correctly. For assigned-task changes, verify the assignee by user ID and accept only the status field.
3. Expose the current member's effective access to the frontend. Use it to show the actions they can perform. Add Owner controls in Members and the invite form. If a permission changes while a page is open, display the server's access error and refresh the member's permissions.
4. Connect the draft submission and review flow. Recheck the base version on publish and on restore. Recheck AI permissions before saving an AI draft after a provider response.
5. Record role changes, permission grants and revocations, publishing, restores, and deletions. Save the acting user, affected member or record, previous and new access when applicable, and timestamp.

## Completion checks

- An Owner can invite two Editors with different access and change either member's permissions.
- A draft-only Editor can save a draft and submit it. Direct publish, restore, delete, and immediate folder publish requests receive `403`.
- An assigned-task Editor can change their task's status. They cannot reassign it, edit other fields, or change a task assigned to another member.
- A Viewer can read published content. Mutating requests and AI requests receive `403`.
- A member outside the project cannot read it. An Editor cannot grant permissions or change another member's role.
- A revoked permission takes effect on the next request. The last Owner retains project access.
- A stale review cannot overwrite a newer published version. A saved draft remains available to its author.
