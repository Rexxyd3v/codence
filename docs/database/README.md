# Codence database ER diagram

**Chen notation with ovals, diamonds, a legend and numbered reading order:** [open the Chen viewer](codence-chen-erd.html) or [read its guide](CHEN-README.md).

Reverse-engineered from the live MySQL information_schema on 2026-11-08. Only schema metadata was read; no account data or credentials are included. The database was not changed.

15 tables, 88 columns, 18 foreign-key constraints (24 participating column mappings).

## Files

- [Offline interactive viewer](codence-erd.html): overview/full schema, zoom, download SVG.
- [Full diagram](codence-erd.svg): every table and column, scalable for printing and zooming.
- [Overview diagram](codence-erd-overview.svg): keys and a smaller set of descriptive fields.
- [Editable Mermaid source](codence-erd.mmd) and [overview source](codence-erd-overview.mmd).
- [Schema metadata](schema-metadata.json): source of truth captured from the database.

## Notation

PK = primary key; FK = declared foreign key; UK = single-column unique key. A composite primary key uses all the PK-marked columns together. The files table also has a composite unique key on (project_id, path_key).

Crow's-foot ends mean many; a circle means optional; a bar means one. Parent-to-child ends show zero or more children unless the FK is also the child's complete primary key (ai_settings: zero or one). Nullable FK columns allow zero or one parent. Solid lines are identifying relationships (the child FK is part of its PK); dotted lines are non-identifying relationships. Both line styles represent real database constraints.

## Important implementation details

- users and projects have a many-to-many relationship through project_members.
- tasks and files have a many-to-many relationship through task_file_links.
- file_versions belongs to files by the composite (project_id, path) key.
- project_audit has no foreign keys intentionally, so history survives deleted projects/accounts. Its project_id and actor_id are logical references used by the application.
- project_invites.email is checked against registered users by the application; it is not a declared FK. The actual inviter is recovered from project_audit.action = invites.create and project_audit.target = invite ID.
- codence_migrations is a standalone migration checkpoint table.
- change_drafts.path/base_version are not declared foreign keys to files/file_versions. A draft can create a new file.
- Comments and permission lists are JSON columns, not separate relational tables.
- users.email is not marked unique in the current database. Username is unique. No missing constraint has been invented in this ERD.

## Declared foreign keys

| Child table | Child columns | Parent table and columns | On delete |
| --- | --- | --- | --- |
| ai_credentials | user_id | users (id) | CASCADE |
| ai_settings | user_id | users (id) | CASCADE |
| change_drafts | project_id | projects (id) | CASCADE |
| change_drafts | project_id, task_id | tasks (project_id, id) | NO ACTION |
| change_drafts | author_id | users (id) | CASCADE |
| file_path_counters | project_id | projects (id) | CASCADE |
| file_versions | project_id, path | files (project_id, path) | CASCADE |
| file_versions | author_id | users (id) | SET NULL |
| file_versions | project_id, task_id | tasks (project_id, id) | NO ACTION |
| files | project_id | projects (id) | CASCADE |
| project_activity | project_id, path | files (project_id, path) | CASCADE |
| project_invites | project_id | projects (id) | CASCADE |
| project_members | project_id | projects (id) | CASCADE |
| project_members | user_id | users (id) | CASCADE |
| task_file_links | project_id, task_id | tasks (project_id, id) | CASCADE |
| task_file_links | project_id, path | files (project_id, path) | CASCADE |
| tasks | project_id | projects (id) | CASCADE |
| tasks | assignee_id | users (id) | SET NULL |

## Regeneration

Run `node docs/database/generate-erd.mjs` to regenerate the Mermaid sources from schema-metadata.json. Open render-erd.html through a local web server to render with Mermaid 12.3.0 (internet needed for that development renderer). Export its SVG to update the two SVG artifacts. The final codence-erd.html viewer uses local SVG files and does not need a CDN.

Notation reference: [Mermaid ER diagram documentation](https://mermaid.js.org/syntax/entityRelationshipDiagram.html).
