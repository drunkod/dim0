# Wave 62 10-global-chat-closeout
Issue https://github.com/drunkod/dim0/issues/117
Pinned source https://github.com/drunkod/dim0/tree/9791cef6a4076f82cef1c209c50873365df9a6fe
Read-only acceptance inventory from exact published stack and issue. No issue closure on unmerged functionality.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/.
/bin/cp expected/review.md output/review.md
/usr/bin/cmp expected/review.md output/review.md
/usr/bin/shasum -a 256 output/review.md
