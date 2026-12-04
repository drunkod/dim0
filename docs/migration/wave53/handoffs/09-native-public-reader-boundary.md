# Wave53 native-public-reader-boundary
Issue https://github.com/drunkod/dim0/issues/133
Pinned parent e40f6f1c71776654aa847c514f3e3a3d82390e5e
Wave52 parent c970d93ba182601bd00494f6e52b3804f18197dc
References:
https://github.com/drunkod/dim0/blob/e40f6f1c71776654aa847c514f3e3a3d82390e5e/webui/src/features/board/jazz/jazz-canvas-api.ts
https://github.com/drunkod/dim0/blob/e40f6f1c71776654aa847c514f3e3a3d82390e5e/webui/src/features/board/jazz/use-jazz-canvas-sync.ts
https://github.com/drunkod/dim0/blob/e40f6f1c71776654aa847c514f3e3a3d82390e5e/webui/src/features/board/harness/canvas/harness-canvas.tsx
https://github.com/drunkod/dim0/blob/e40f6f1c71776654aa847c514f3e3a3d82390e5e/webui/src/features/board/jazz/jazz-offline-download.ts

Propagate authoritative visibility metadata from accepted native snapshot, derive existing read-only viewer role. For public-only reader never overlay/replay pending local journal or create offline replica; member sync unchanged. Public reader title comes from snapshot because private title endpoint remains restricted. SSE remains membership-only and existing polling observes re-privatization (403 clears board). No change to canonical write tools, assets or docs. No new share control because upstream issue found none.

STRICT PRINTING PRESS. Architect authored complete final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Online opening of an old offline replica must purge it when the only current admission is public_read. Public reads do not revive prior member-only downloads.
Expected SHA-256:
webui/src/features/board/jazz/jazz-offline-access.ts b439df0c5599413eca3e9cf89e241a17df32c00e41ac7c03f77d228990cf42d9
webui/src/features/board/jazz/jazz-canvas-api.ts ae0d20c914d18d22a696243a211ef8803fba6ced5ba8dbd18bea266e4eb7cdd0
webui/src/features/board/jazz/use-jazz-canvas-sync.ts 5a82d1bd88173c6e000575d23dafa2da38c07faf6f46d6b8cffc5730f415a04e
webui/src/features/board/harness/canvas/harness-canvas.tsx fddab79b38b442b10c0a75461d3b39e5fd0138c36da18f80d5fc53d597c58d24
webui/src/features/board/jazz/jazz-offline-download.ts aa3a22a8a06b02637ba8c67dcd82618b568c87ff7fd62b6e7c3f3554f5b2d1b9

/bin/mkdir -p "output/webui/src/features/board/jazz"
/bin/cp "expected/webui/src/features/board/jazz/jazz-canvas-api.ts" "output/webui/src/features/board/jazz/jazz-canvas-api.ts"
/usr/bin/cmp "expected/webui/src/features/board/jazz/jazz-canvas-api.ts" "output/webui/src/features/board/jazz/jazz-canvas-api.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/board/jazz/jazz-canvas-api.ts"
/bin/mkdir -p "output/webui/src/features/board/jazz"
/bin/cp "expected/webui/src/features/board/jazz/use-jazz-canvas-sync.ts" "output/webui/src/features/board/jazz/use-jazz-canvas-sync.ts"
/usr/bin/cmp "expected/webui/src/features/board/jazz/use-jazz-canvas-sync.ts" "output/webui/src/features/board/jazz/use-jazz-canvas-sync.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/board/jazz/use-jazz-canvas-sync.ts"
/bin/mkdir -p "output/webui/src/features/board/harness/canvas"
/bin/cp "expected/webui/src/features/board/harness/canvas/harness-canvas.tsx" "output/webui/src/features/board/harness/canvas/harness-canvas.tsx"
/usr/bin/cmp "expected/webui/src/features/board/harness/canvas/harness-canvas.tsx" "output/webui/src/features/board/harness/canvas/harness-canvas.tsx"
/usr/bin/shasum -a 256 "output/webui/src/features/board/harness/canvas/harness-canvas.tsx"
/bin/mkdir -p "output/webui/src/features/board/jazz"
/bin/cp "expected/webui/src/features/board/jazz/jazz-offline-download.ts" "output/webui/src/features/board/jazz/jazz-offline-download.ts"
/usr/bin/cmp "expected/webui/src/features/board/jazz/jazz-offline-download.ts" "output/webui/src/features/board/jazz/jazz-offline-download.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/board/jazz/jazz-offline-download.ts"

/bin/mkdir -p "output/webui/src/features/board/jazz"
/bin/cp "expected/webui/src/features/board/jazz/jazz-offline-access.ts" "output/webui/src/features/board/jazz/jazz-offline-access.ts"
/usr/bin/cmp "expected/webui/src/features/board/jazz/jazz-offline-access.ts" "output/webui/src/features/board/jazz/jazz-offline-access.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/board/jazz/jazz-offline-access.ts"
