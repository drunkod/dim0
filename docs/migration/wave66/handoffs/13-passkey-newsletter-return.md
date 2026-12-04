# Wave66 passkey return correction
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/blob/9114fe82/webui/src/features/signin/components/passkey-form.tsx
Original routes https://github.com/drunkod/dim0/blob/9114fe82/webui/src/routes/index.ts#L288
Architect has verified source and issue. No network or upstream verification is required. Third actual Helium run passed tracker edits, generation, exact note, mapify and independent Viewer MCP. Fresh same-account passkey sign-in did not return to newsletter detail. Current enterWorkspace allowlist only recognizes boards and chats. Extract same-origin return resolver preserving OAuth and invitation priority, existing board/chat paths and fallback /boards; add exactly /subscriptions, /subscriptions/:id and /subscriptions/:id/newsfeeds/:id (UUID or 32 hex, optional slash). Test valid and denied destinations; no open redirect or legacy auth path. All content architect-authored. Copy exact complete files only. No design, edits, builds, tests, commits or pushes.
/bin/mkdir -p output/webui/src/features/signin/components
/bin/cp expected/webui/src/features/signin/components/passkey-form.tsx output/webui/src/features/signin/components/passkey-form.tsx
/usr/bin/cmp expected/webui/src/features/signin/components/passkey-form.tsx output/webui/src/features/signin/components/passkey-form.tsx
/usr/bin/shasum -a 256 output/webui/src/features/signin/components/passkey-form.tsx
/bin/mkdir -p output/webui/src/features/signin/components
/bin/cp expected/webui/src/features/signin/components/passkey-return.ts output/webui/src/features/signin/components/passkey-return.ts
/usr/bin/cmp expected/webui/src/features/signin/components/passkey-return.ts output/webui/src/features/signin/components/passkey-return.ts
/usr/bin/shasum -a 256 output/webui/src/features/signin/components/passkey-return.ts
/bin/mkdir -p output/webui/src/features/signin/components
/bin/cp expected/webui/src/features/signin/components/passkey-return.test.ts output/webui/src/features/signin/components/passkey-return.test.ts
/usr/bin/cmp expected/webui/src/features/signin/components/passkey-return.test.ts output/webui/src/features/signin/components/passkey-return.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/signin/components/passkey-return.test.ts
