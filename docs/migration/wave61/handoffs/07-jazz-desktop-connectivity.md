# Wave 61 07-jazz-desktop-connectivity
Issue https://github.com/drunkod/dim0/issues/115
Pinned source https://github.com/drunkod/dim0/tree/4ee62e6d9a51b68448eb4476b25711bb435a7db8
Original ConnectionIndicator uses legacy detector /utils/ping initialized only in LegacyRootLayout. Reuse its exact appearance via explicit status override; desktop-only monitor uses actual same-origin /me, validates session, only shows outage for a previously known signed-in account (offline partition hint never authorizes). Browser offline immediate, online requires successful response; 401/403 or signed-out clears, timeout and generation fence, cleanup. Independent bounded 10s probe continues when sidebar hidden. No legacy auth or ping, no web changes, original title row/window controls retained. https://github.com/drunkod/dim0/blob/4ee62e6d/docs/migration/wave60/handoffs/10-desktop-shell-review.md .
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/connection
/bin/cp expected/webui/src/features/connection/jazz-desktop-connection-indicator.tsx output/webui/src/features/connection/jazz-desktop-connection-indicator.tsx
/usr/bin/cmp expected/webui/src/features/connection/jazz-desktop-connection-indicator.tsx output/webui/src/features/connection/jazz-desktop-connection-indicator.tsx
/usr/bin/shasum -a 256 output/webui/src/features/connection/jazz-desktop-connection-indicator.tsx
/bin/mkdir -p output/webui/src/features/connection
/bin/cp expected/webui/src/features/connection/connection-indicator.tsx output/webui/src/features/connection/connection-indicator.tsx
/usr/bin/cmp expected/webui/src/features/connection/connection-indicator.tsx output/webui/src/features/connection/connection-indicator.tsx
/usr/bin/shasum -a 256 output/webui/src/features/connection/connection-indicator.tsx
/bin/mkdir -p output/webui/src/routes
/bin/cp expected/webui/src/routes/root-layout.tsx output/webui/src/routes/root-layout.tsx
/usr/bin/cmp expected/webui/src/routes/root-layout.tsx output/webui/src/routes/root-layout.tsx
/usr/bin/shasum -a 256 output/webui/src/routes/root-layout.tsx
