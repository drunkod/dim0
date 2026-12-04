# Wave 59 05-adoption-next-boundary
Issue: https://github.com/drunkod/dim0/issues/112
Pinned source: https://github.com/drunkod/dim0/tree/140a59ef7930e9cd750c98727f3d465b2162c767
See supplied review.md for source and acceptance links. Worker owns only the exact packet outputs.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/.
/bin/cp expected/review.md output/review.md
/usr/bin/cmp expected/review.md output/review.md
/usr/bin/shasum -a 256 output/review.md
/bin/mkdir -p output/.
/bin/cp expected/local-recovery.test.ts output/local-recovery.test.ts
/usr/bin/cmp expected/local-recovery.test.ts output/local-recovery.test.ts
/usr/bin/shasum -a 256 output/local-recovery.test.ts
