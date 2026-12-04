# Wave 61 09-visibility-closeout
Issue https://github.com/drunkod/dim0/issues/133
Pinned source https://github.com/drunkod/dim0/tree/4ee62e6d9a51b68448eb4476b25711bb435a7db8
Read-only closure packet. Integrator must check latest exact head and merge tree; do not merge or close independently.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/.
/bin/cp expected/review.md output/review.md
/usr/bin/cmp expected/review.md output/review.md
/usr/bin/shasum -a 256 output/review.md
