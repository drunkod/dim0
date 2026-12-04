# Wave 61 08-desktop-component-regression
Issue https://github.com/drunkod/dim0/issues/115
Pinned source https://github.com/drunkod/dim0/tree/4ee62e6d9a51b68448eb4476b25711bb435a7db8
Exercise actual React indicator with mocked verified same-origin session responses, network event, failure and recovery, forbidden/signout reachability and stale response ordering. Assert root renders status beside WindowControls on desktop workspace routes, not web. Native .app not present in inspected release bundle paths; do not claim OS drag/fullscreen/control acceptance.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/routes
/bin/cp expected/webui/src/routes/root-layout.test.tsx output/webui/src/routes/root-layout.test.tsx
/usr/bin/cmp expected/webui/src/routes/root-layout.test.tsx output/webui/src/routes/root-layout.test.tsx
/usr/bin/shasum -a 256 output/webui/src/routes/root-layout.test.tsx
/bin/mkdir -p output/webui/src/features/connection
/bin/cp expected/webui/src/features/connection/jazz-desktop-connection-indicator.test.tsx output/webui/src/features/connection/jazz-desktop-connection-indicator.test.tsx
/usr/bin/cmp expected/webui/src/features/connection/jazz-desktop-connection-indicator.test.tsx output/webui/src/features/connection/jazz-desktop-connection-indicator.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/connection/jazz-desktop-connection-indicator.test.tsx
