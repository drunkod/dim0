# Wave67 integrator correction
https://github.com/drunkod/dim0/issues/130
https://github.com/drunkod/dim0/issues/134
Server tsc reports TS2353 on serializable transaction wait: use existing timeoutMs contract, not tier; keep all same atomic writes and receipt. Restrict summary polling to Settings/Billing/Boards list where its consumers live. Do not fetch billing inside a board, chat, subscription, offline or local workspace. All bytes authored and pinned to verified initial outputs. No browsing, edits, builds, tests, commits, pushes. Copy exactly and compare only:
/bin/mkdir -p output/integrations/patchboard/apps/server/src/account-adapters
/bin/cp expected/integrations/patchboard/apps/server/src/account-adapters/account-private-cleanup.ts output/integrations/patchboard/apps/server/src/account-adapters/account-private-cleanup.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/account-adapters/account-private-cleanup.ts output/integrations/patchboard/apps/server/src/account-adapters/account-private-cleanup.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/account-adapters/account-private-cleanup.ts
/bin/mkdir -p output/webui/src/routes
/bin/cp expected/webui/src/routes/root-layout.tsx output/webui/src/routes/root-layout.tsx
/usr/bin/cmp expected/webui/src/routes/root-layout.tsx output/webui/src/routes/root-layout.tsx
/usr/bin/shasum -a 256 output/webui/src/routes/root-layout.tsx
