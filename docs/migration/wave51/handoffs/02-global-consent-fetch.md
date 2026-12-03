# Wave 51 global-consent-fetch
Issue https://github.com/drunkod/dim0/issues/117
Pinned base https://github.com/drunkod/dim0/commit/5890fca94259348511c9dbd236847985a7d9499a
References:
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/webui/src/features/agent/jazz/jazz-web-services.ts
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/webui/src/features/agent/engine/agent-loop.ts
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/webui/src/features/agent/jazz/jazz-assistant-thread-api.ts
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/local/use-local-submit-prompt.ts

Use original runAgent, createJazzWebTools and consent gate. Expose only configured fetch when user enabled it; detached empty store is not a board. Preserve original user append before provider, exact originating CAS revision and assistant ID, append each durable tool trace before next model turn, then final answer. Scope verification before provider, tool, paint and command; no implicit context. Only current turn carries explicit bounded attachment.

STRICT PRINTING PRESS. The architect authored the final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
webui/src/features/agent/jazz/jazz-global-turn.ts a62383e6ab24907eb7fda7bb2c9578d665079071e24ea53e65c3d68524caacde

/bin/mkdir -p "output/webui/src/features/agent/jazz"
/bin/cp "expected/webui/src/features/agent/jazz/jazz-global-turn.ts" "output/webui/src/features/agent/jazz/jazz-global-turn.ts"
/usr/bin/cmp "expected/webui/src/features/agent/jazz/jazz-global-turn.ts" "output/webui/src/features/agent/jazz/jazz-global-turn.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/jazz/jazz-global-turn.ts"
