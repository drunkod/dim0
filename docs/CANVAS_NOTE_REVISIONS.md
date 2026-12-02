# Canvas note revisions

Revision history begins when the server-side journal is installed; existing canvas entities are not imported, so older notes have no historical snapshots until they are edited or deleted after deployment. The journal currently covers ordinary, non-nested note nodes through generic entity update, markdown patch and guarded deletion.

Folders, applets, mini-apps, documents, links, nested Sheets, and stateful runtime nodes are excluded. Sheet notes are excluded because their identity depends on a parent relationship. Restore preserves the existing location and rejects missing or changed parents.

The generic create path fences IDs represented by a revision head and prevents a deleted ordinary note from inheriting stale snapshots when it is recreated. Other direct insertion paths, including answer-diagram creation, document operations, migrations and batch commands, do not all consult the ID reservation head yet. The restore API must not be wired into shared routes until those paths are reconciled. Batch mutation and reparent paths also need journal hooks before coverage can be considered complete.
