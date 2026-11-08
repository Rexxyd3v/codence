# Codence Chen ER diagram — reading guide

Open [the numbered Chen viewer](codence-chen-erd.html), start at **01**, then choose **Next**. Use **+** to zoom and scroll to pan. Every sheet includes a legend. The SVGs are vector files and can be edited in a vector editor.

## Read in this order

1. [Accounts and project access](codence-chen-01.svg): start at **01 users**, then **02 projects**, **03 project_members**, and **04 project_invites**. Users join projects through project_members. Projects issue invitations.
2. [Tasks, files and their links](codence-chen-02.svg): continue to **05 tasks**, **06 files**, **07 task_file_links**, and **08 file_path_counters**. Projects contain tasks and files; task_file_links links them.
3. [Draft work before publishing](codence-chen-03.svg): **09 change_drafts** is authored by a user for a project and can optionally link to a task.
4. [Published versions and activity](codence-chen-04.svg): **10 file_versions** belongs to a file, can reference a task and an author; **11 project_activity** records file history.
5. [AI, audit and maintenance](codence-chen-05.svg): **12 ai_settings**, **13 ai_credentials**, **14 project_audit**, and **15 codence_migrations** complete the schema.

[Download all sheets as one complete SVG](codence-chen-erd.svg).

The numbers are a reading guide for understanding the data model. An ER diagram describes relationships; its lines do not represent a required sequence of actions or the time a row was created.

## Legend

| Symbol | Meaning |
| --- | --- |
| Rectangle | Entity / database table |
| Oval | Attribute / stored column |
| Diamond | Relationship represented by a declared foreign-key constraint |
| Underlined attribute | Primary key; multiple underlined attributes together form a composite key |
| `(FK)` after an attribute | Column participates in a foreign key |
| Dashed oval | Generated attribute, such as files.path_key |
| `1` at an entity end | Exactly one parent |
| `0..1` | Optional single record |
| `0..N` | Zero or many records |
| Context entity | A repeated entity showing only its primary key; full attributes appear on its main sheet |

This is a Chen-style physical diagram: entity names and attributes match the SQL tables and columns. Context entities are repeated to keep relationship lines readable. All **15 tables, 88 attributes, and 18 foreign-key constraints** are covered across the five sheets.

## Schema details that remain separate

- project_audit has no declared foreign keys so audit history can survive account/project deletion. Its project_id and actor_id are application-level references.
- project_invites.email is checked by the application against registered Codence accounts and is not a declared foreign key.
- codence_migrations is standalone.
- JSON permission/comment fields remain single stored attributes. No separate comment entity or multivalued-attribute symbol has been invented.
- Column types, unique constraints, delete rules, and the original table-style ERD are in [the database notes](README.md).

Source: [schema-metadata.json](schema-metadata.json), captured read-only from MySQL on 8 November 2026. No data or schema was changed to create these diagrams.

To regenerate: `python docs/database/generate-chen-erd.py`.
