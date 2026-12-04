# Wave53 global-composer-authoritative-association
Issue https://github.com/drunkod/dim0/issues/117
Pinned parent e40f6f1c71776654aa847c514f3e3a3d82390e5e
Wave52 parent c970d93ba182601bd00494f6e52b3804f18197dc
References:
https://github.com/drunkod/dim0/blob/e40f6f1c71776654aa847c514f3e3a3d82390e5e/webui/src/features/agent/jazz/jazz-thread-command-journal.ts
https://github.com/drunkod/dim0/blob/e40f6f1c71776654aa847c514f3e3a3d82390e5e/webui/src/features/agent/jazz/jazz-assistant-thread-api.ts
https://github.com/drunkod/dim0/blob/e40f6f1c71776654aa847c514f3e3a3d82390e5e/webui/src/features/agent/jazz/jazz-global-turn.ts
https://github.com/drunkod/dim0/blob/e40f6f1c71776654aa847c514f3e3a3d82390e5e/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
https://github.com/drunkod/dim0/blob/c970d93ba182601bd00494f6e52b3804f18197dc/docs/migration/wave52/117-closure-review.md

Selected global thread uses server association only; URL board_id is a draft hint for a new conversation and a compatible navigation display after commit, never authoritative on an existing ID. Creation persists chosen board in same command. Selected thread uses versioned attach/detach command, exact receipt check, account guard, pending fence; navigation/reopen independent of stale query; directory refresh every 5s/focus. A missing board disables send and allows explicit removal. Before each turn re-read authoritative association; mismatched stale selection fails closed; existing loadGlobalAttachment verifies current membership directory and bounded read. No board writes/tools added in this slice. Global histories stay account private.

STRICT PRINTING PRESS. Architect authored complete final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
webui/src/features/agent/jazz/jazz-thread-command-journal.ts d348bb316120cb4f090ba6b3af1785f15e6e11b7ad5b65d44962841eaf121724
webui/src/features/agent/jazz/jazz-assistant-thread-api.ts df28a895dd56a2eff7a667536d8a2251f069fd3cdc6580ec03c668578e48990a
webui/src/features/agent/jazz/jazz-global-turn.ts c98513842e1876fa4f4018f33bd788f62428b806f5553db595545e851716d780
webui/src/features/agent/jazz/jazz-global-chat-screen.tsx 58bc641d7156a3b8ede98d98f478c7e16562eca3d79aa068072f84d72ff60578

/bin/mkdir -p "output/webui/src/features/agent/jazz"
/bin/cp "expected/webui/src/features/agent/jazz/jazz-thread-command-journal.ts" "output/webui/src/features/agent/jazz/jazz-thread-command-journal.ts"
/usr/bin/cmp "expected/webui/src/features/agent/jazz/jazz-thread-command-journal.ts" "output/webui/src/features/agent/jazz/jazz-thread-command-journal.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/jazz/jazz-thread-command-journal.ts"
/bin/mkdir -p "output/webui/src/features/agent/jazz"
/bin/cp "expected/webui/src/features/agent/jazz/jazz-assistant-thread-api.ts" "output/webui/src/features/agent/jazz/jazz-assistant-thread-api.ts"
/usr/bin/cmp "expected/webui/src/features/agent/jazz/jazz-assistant-thread-api.ts" "output/webui/src/features/agent/jazz/jazz-assistant-thread-api.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/jazz/jazz-assistant-thread-api.ts"
/bin/mkdir -p "output/webui/src/features/agent/jazz"
/bin/cp "expected/webui/src/features/agent/jazz/jazz-global-turn.ts" "output/webui/src/features/agent/jazz/jazz-global-turn.ts"
/usr/bin/cmp "expected/webui/src/features/agent/jazz/jazz-global-turn.ts" "output/webui/src/features/agent/jazz/jazz-global-turn.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/jazz/jazz-global-turn.ts"
/bin/mkdir -p "output/webui/src/features/agent/jazz"
/bin/cp "expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx" "output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx"
/usr/bin/cmp "expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx" "output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx"
