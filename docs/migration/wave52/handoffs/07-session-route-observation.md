# Wave 52 session-route-observation
Issue https://github.com/drunkod/dim0/issues/31
Pinned base https://github.com/drunkod/dim0/commit/73b323ab152663b9cb5259f3bc95a7cccd117b7d
References:
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/integrations/patchboard/apps/server/src/private-board-routes.ts
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/webui/src/features/board/jazz/jazz-auth-client.ts
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/integrations/patchboard/apps/web/test/native-invitation-proof.mjs

Use actual clean signup and returning passkey session in shared fresh invitation journey. Measure uncached /api/me HTTP status, elapsed ms, signed-in identity presence and same-account result; observe all me response statuses. Persist only sanitized route/status/identity-presence metadata; no credentials or headers. If 500 occurs, save the failed stage and do not claim historical cause. Shared fixture asserts same-account return.

STRICT PRINTING PRESS. The architect authored the final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
integrations/patchboard/apps/web/test/helpers/wave52-session-proof.mjs 596aa21e4a6c78a31a6ac9fb7ecc5e94499486b4944f254ce4ea035b87ce8660

/bin/mkdir -p "output/integrations/patchboard/apps/web/test/helpers"
/bin/cp "expected/integrations/patchboard/apps/web/test/helpers/wave52-session-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/wave52-session-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/helpers/wave52-session-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/wave52-session-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/helpers/wave52-session-proof.mjs"
