# #117 fresh-account closeout

Issue closed by integrator at 2026-12-04T13:23:43Z, after exact #213 tree merged on main at 2f1bc5c5 and 73/73 successful hosted checks.

- Multiple board threads, private histories, versioned mutations and lost-response recovery: [hosted thread-retry](https://github.com/drunkod/dim0/actions/runs/47336165922/job/145051976210).
- Independent global thread create/switch while streaming, independent login, other thread and board unchanged, account isolation, rename/delete: [Wave50 evidence](../wave50/evidence/global-chat-result.json).
- Persisted explicit board association, same-account independent login and detach, stale URL ignored and foreign denial: [Wave53 evidence](../wave53/evidence/global-association-result.json).
- Attached search/read/edit/doc result trace reopens identically with a second passkey login; rename/delete does not mutate board or document: [Wave64 evidence](../wave64/evidence/wave64-attached-trace-result.json), [hosted attached trace](https://github.com/drunkod/dim0/actions/runs/47336165922/job/145051976587).
- Applicable global configured search/fetch/code admission and persistence: [hosted services](https://github.com/drunkod/dim0/actions/runs/47336165922/job/145051976326). Controlled providers, not live inference.
- Draft preservation in memory and isolation from late responses: prior Wave51/63 evidence. Original 1bf00bae chat/input.tsx:156 and floating-island.tsx:30 use component-local useState. Unsent draft through full reload is not claimed or an original durable contract. Preserve #94 existing concurrency/receipt tests; [legacy local-only flow green](https://github.com/drunkod/dim0/actions/runs/47336164574/job/145051965260).
- Historical database import explicitly excluded under clean-start policy; do not claim imported transcripts. Live/managed provider and all tool/attachment parity remain separately tracked #57/#59/#118/#119/#120.
