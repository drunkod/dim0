# Wave129 exact release queue

Verified main: 4331c9e93ddad89e992deef86b1de26ae8578896. The local Wave129 candidate is based on the exact #253 head. All adjacent PR base branches and Git ancestor relationships in the observed stack match.

| PR | Exact head | Base | Successful checks | Failures | Merge state |
|---|---|---|---:|---:|---|
| [#246](https://github.com/drunkod/dim0/pull/246) | 99434f40cffc1c8677c36b1bf4eb376fa8b11ade | main | 69/72 | 1 | UNSTABLE |
| [#247](https://github.com/drunkod/dim0/pull/247) | 060265764e1397a5cea86f07cb9276b04602eec5 | feat/wave120-local-fetch-transcript-batch | 21/72 | 0 | UNSTABLE |
| [#248](https://github.com/drunkod/dim0/pull/248) | b48886971042062135129970e757dbd03f74d154 | feat/wave121-local-code-folder-pdf | 1/72 | 0 | UNSTABLE |
| [#249](https://github.com/drunkod/dim0/pull/249) | 2cadcf3b3bd0fd9cd1fde9cbef826b745ab638f0 | feat/wave122-folder-pdf-tail-preview | 1/72 | 0 | UNSTABLE |
| [#250](https://github.com/drunkod/dim0/pull/250) | 0c169ec729849c4eb450a334feef47a5c92f8255 | feat/wave124-folder-pdf-text-sheet-page | 1/72 | 0 | UNSTABLE |
| [#251](https://github.com/drunkod/dim0/pull/251) | adb3a33f1d92ed38ca99bc27ef325486db341303 | feat/wave125-sheet-recovery-two-note-pdf | 1/72 | 0 | UNSTABLE |
| [#252](https://github.com/drunkod/dim0/pull/252) | 0a2a02b0ae9d70e86eac52e91b23846dfabf4d26 | feat/wave126-multi-pdf-nested-sheet | 1/72 | 0 | UNSTABLE |
| [#253](https://github.com/drunkod/dim0/pull/253) | c3daf4dda69f89831fa6dadee4be7ce6f6f4eb5f | feat/wave127-atomic-sheet-closeout | 1/72 | 0 | UNSTABLE |

Snapshot recorded before #246 targeted rerun. [Rerun evidence](246-targeted-rerun.md) supersedes the earlier check count for #246; no subsequent hosted qualification is inferred from this snapshot.

Mandatory merge order: #246 → #247 → #248 → #249 → #250 → #251 → #252 → #253 → Wave129 candidate. For each, the integrator must fetch and reverify the exact head, base main, 72/72 successful checks and CLEAN merge state. Only then mark ready, merge with exact head, compare the fetched main tree to the qualified head and retarget the immediate successor. No force pushes, skipped checks, premature issue closure, or parallel competing merges.
