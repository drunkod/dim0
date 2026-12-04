# Wave 52 invite-return-and-explicit-review
Issue https://github.com/drunkod/dim0/issues/109
Pinned base https://github.com/drunkod/dim0/commit/73b323ab152663b9cb5259f3bc95a7cccd117b7d
References:
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/routes/root-layout.tsx
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/sharing/screens/share-landing.tsx
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/webui/src/features/signin/components/passkey-form.tsx
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/webui/src/features/board/jazz/jazz-invite-landing-page.tsx
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/webui/src/features/board/jazz/jazz-auth-client.ts

Original RootLayout after successful auth routes pendingShareToken to share landing, no automatic accept. Jazz currently detours to /boards Review invitation. After existing verified OAuth continuation priority, read validated pending invitation from sessionStorage, construct same-origin /jazz-invite/:id with fragment secret, replace location. No /api/join before explicit Accept. Preserve board-list pending review when user leaves; add explicit cancel on ready landing and clear only matching pending invitation on terminal preview 404. Keep existing accepted and retry behavior. When eventually integrating #207, preserve its /chats next-route allowlist and combine the pending branch; this packet is pinned to current main.

STRICT PRINTING PRESS. The architect authored the final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
webui/src/features/signin/components/passkey-form.tsx bceaab9bd8d403078fd918ed3f83aa1565238a269da8a9d82b3289955d7b1068
webui/src/features/board/jazz/jazz-invite-landing-page.tsx e7612e7db8088eb813ea474e5f6744c2b720ed0c0eb1912903b6b86f4b337e30

/bin/mkdir -p "output/webui/src/features/signin/components"
/bin/cp "expected/webui/src/features/signin/components/passkey-form.tsx" "output/webui/src/features/signin/components/passkey-form.tsx"
/usr/bin/cmp "expected/webui/src/features/signin/components/passkey-form.tsx" "output/webui/src/features/signin/components/passkey-form.tsx"
/usr/bin/shasum -a 256 "output/webui/src/features/signin/components/passkey-form.tsx"
/bin/mkdir -p "output/webui/src/features/board/jazz"
/bin/cp "expected/webui/src/features/board/jazz/jazz-invite-landing-page.tsx" "output/webui/src/features/board/jazz/jazz-invite-landing-page.tsx"
/usr/bin/cmp "expected/webui/src/features/board/jazz/jazz-invite-landing-page.tsx" "output/webui/src/features/board/jazz/jazz-invite-landing-page.tsx"
/usr/bin/shasum -a 256 "output/webui/src/features/board/jazz/jazz-invite-landing-page.tsx"
