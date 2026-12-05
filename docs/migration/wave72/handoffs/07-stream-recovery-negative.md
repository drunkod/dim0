# Wave 72 07-stream-recovery-negative
Issue https://github.com/drunkod/dim0/issues/134
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline b4713143e86ed6e2a4ac2d954092f74702c277bb; docs/migration/wave71/acceptance.md. All analysis and Git comparisons are ALREADY completed by the architect. This directory is intentionally not a Git repository. The exact final files are supplied under expected/. Links are human provenance, not browsing tasks. No network, independent design, inspection of external paths, edits, builds, tests, commits, pushes, merges or permissions changes. Execute ONLY these exact copy and comparison commands.
Existing exact title and patch recovery cannot settle a stream lease even after observed child exit; wrong/restarted worker proof fails, exact worker proof remains UNKNOWN_OPERATION, independent subject lease mismatches. Confirm immutable rows and global drain blocked before revoke. No new settlement port, permission changes or deletion.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave72-stream-recovery-negative.mjs output/integrations/patchboard/apps/server/test/helpers/wave72-stream-recovery-negative.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave72-stream-recovery-negative.mjs output/integrations/patchboard/apps/server/test/helpers/wave72-stream-recovery-negative.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave72-stream-recovery-negative.mjs
