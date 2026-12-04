# Wave61 test-only correction
Issue https://github.com/drunkod/dim0/issues/115
Pinned source and exact original pattern https://github.com/drunkod/dim0/blob/4ee62e6d/webui/src/features/board/jazz/jazz-offline-download.test.ts#L37-L43
Three desktop test setups failed on undefined localStorage. Use the supplied in-memory stub before mounting; preserve all assertions and production source. Copy exactly, no edits, builds, tests, commits or pushes.
/bin/mkdir -p output/webui/src/features/connection
/bin/cp expected/webui/src/features/connection/jazz-desktop-connection-indicator.test.tsx output/webui/src/features/connection/jazz-desktop-connection-indicator.test.tsx
/usr/bin/cmp expected/webui/src/features/connection/jazz-desktop-connection-indicator.test.tsx output/webui/src/features/connection/jazz-desktop-connection-indicator.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/connection/jazz-desktop-connection-indicator.test.tsx
