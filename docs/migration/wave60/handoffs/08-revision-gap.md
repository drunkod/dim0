# Wave 60 08-revision-gap
Issue https://github.com/drunkod/dim0/issues/131
Pinned source https://github.com/drunkod/dim0/tree/0131804d3c3aab843368e4ac185a0e6d9eaa56a5
See supplied review for exact source and evidence links. Only produce specified files.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/.
/bin/cp expected/review.md output/review.md
/usr/bin/cmp expected/review.md output/review.md
/usr/bin/shasum -a 256 output/review.md
/bin/mkdir -p output/.
/bin/cp expected/folder-revision.fixture.mjs output/folder-revision.fixture.mjs
/usr/bin/cmp expected/folder-revision.fixture.mjs output/folder-revision.fixture.mjs
/usr/bin/shasum -a 256 output/folder-revision.fixture.mjs
