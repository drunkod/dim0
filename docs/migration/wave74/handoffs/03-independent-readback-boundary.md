# Wave 74 / 03-independent-readback-boundary
Issue https://github.com/drunkod/dim0/issues/131
Baseline local 19ee7c2b6e1309bf80e529fa39f9ef8fc7893d7b.
Precedent https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave73/acceptance.md.
Do not start a new authorization flow. The old helper creates new grants and is not an already-authorized disposable fixture. Record the missing prerequisite rather than substitute owner HTTP evidence.
All bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only these commands in this packet directory:
/bin/mkdir -p output/docs/migration/wave74
/bin/cp expected/docs/migration/wave74/131-independent-reader.md output/docs/migration/wave74/131-independent-reader.md
/usr/bin/cmp expected/docs/migration/wave74/131-independent-reader.md output/docs/migration/wave74/131-independent-reader.md
/usr/bin/shasum -a 256 output/docs/migration/wave74/131-independent-reader.md
