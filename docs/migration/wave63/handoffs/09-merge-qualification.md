# Wave 63 09-merge-qualification
Issue https://github.com/drunkod/dim0/issues/117
Pinned source https://github.com/drunkod/dim0/tree/325a37af8464c600424d5b2e5431743252b4877b
Wave62 specification and proof https://github.com/drunkod/dim0/blob/325a37af/docs/migration/wave62/acceptance.md
Read-only exact-head ledger; integrator verifies live checks and merges only fully qualified head.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/.
/bin/cp expected/review.md output/review.md
/usr/bin/cmp expected/review.md output/review.md
/usr/bin/shasum -a 256 output/review.md
