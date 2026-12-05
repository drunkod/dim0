# Wave 82 / 04-native-account-route-boundary
Issues: https://github.com/drunkod/dim0/issues/115
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
Inspect actual packaged native route status. Existing Jazz REST and Better Auth are window.location.origin relative; VITE_API_URL only legacy config, bundled Tauri app has no Vite preview proxy. Do not introduce remote WebView IPC, cross-origin exception, fake native session, real login or changed security settings. Check actual native dashboard, single title control row and unavailable account state. If native transport is unavailable mark synced board/settings/sign-out blocked; no browser substituted for native.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/docs/migration/wave82/native
/bin/cp expected/docs/migration/wave82/native/account_route.py output/docs/migration/wave82/native/account_route.py
/usr/bin/cmp expected/docs/migration/wave82/native/account_route.py output/docs/migration/wave82/native/account_route.py
/usr/bin/shasum -a 256 output/docs/migration/wave82/native/account_route.py
