# Wave 56 08-original-pdf-comparison
Issue: https://github.com/drunkod/dim0/issues/81
Pinned tree: https://github.com/drunkod/dim0/tree/014116677067d44f74a772cf2e19a510b5f55e6e
Prior proof: https://github.com/drunkod/dim0/blob/014116677067d44f74a772cf2e19a510b5f55e6e/docs/migration/wave55/acceptance.md
This packet records an architect-authored review, not new production behavior. Copy the exact supplied document. Execute ONLY these literal commands. No design, edits, builds, tests, commits, pushes or other files.
/bin/mkdir -p output/docs/migration/wave56
/bin/cp expected/docs/migration/wave56/81-original-attachment.md output/docs/migration/wave56/81-original-attachment.md
/usr/bin/cmp expected/docs/migration/wave56/81-original-attachment.md output/docs/migration/wave56/81-original-attachment.md
/usr/bin/shasum -a 256 output/docs/migration/wave56/81-original-attachment.md
