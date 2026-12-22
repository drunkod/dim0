# DIM0 private Page: isolated pilot snapshot mapper

Client basis: `415cb1f4791c1a06feb4c9d0a0044dc755be64c5` (draft #428, PR base `8105f4fe0f640b93dfc1215a1a386b18d133e877`). Server wire projection checked against `8285eb8f8ea5e7ab95cc42276d618b574b218dbd`.

This research fixture maps an ordinary snapshot **already read by one verified Page port** to the existing read-source contract. Keep one instance per verified binding with a caller-provided epoch. It copies typed rules, keeps the last confirmed revision through transient unavailability, and emits no shared description markers: the pilot GET does not supply them. Do not mount this fixture, derive an epoch/authority from UI or a signal, or use it for Save or Disconnect. The default private route remains disabled at the server SHA.

Node 24.24: 6/6 synthetic checks including composition with the exact archived read source. To replay from this directory, extract that one file into a temporary directory, then run:

```sh
tmp=$(mktemp -d)
awk 'seen && substr($0,1,1) == "+" {print substr($0,2)} /^@@ / {seen=1}' \
  ../WAVE9-PRIVATE-PAGE-READ-SOURCE.patch > "$tmp/jazz-personal-page-read-source.ts"
PAGE_PILOT_SNAPSHOT_MAPPER="$PWD/jazz-page-pilot-snapshot-mapper.ts.txt" \
PRIVATE_PAGE_READ_SOURCE="$tmp/jazz-personal-page-read-source.ts" \
node --test PRIVATE-PAGE-PILOT-SNAPSHOT-MAPPER.test.mjs
```

This does not run OAuth, Jazz, a server, or a browser. The historical #397 passkey proof is not a runner for this candidate; current passkey proof expects the legacy sign-in page rather than `/signup`.
