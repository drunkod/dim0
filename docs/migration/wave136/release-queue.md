# Wave136 exact release queue

Verified main: 4331c9e93ddad89e992deef86b1de26ae8578896. All observed stacked base branches and adjacent candidate-head ancestry match, including qualified #245 head as ancestor of #246 and #260 as the pinned Wave136 base. Main's merge commit is not itself an ancestor of the stack; its tree equals qualified #245 head exactly, and its merge parents include that head.

| PR | Exact head | Base | Successful checks | Failures | Merge state |
|---|---|---|---:|---:|---|
| [#246](https://github.com/drunkod/dim0/pull/246) | 99434f40cffc1c8677c36b1bf4eb376fa8b11ade | main | 71/72 | 0 | UNSTABLE |
| [#247](https://github.com/drunkod/dim0/pull/247) | 060265764e1397a5cea86f07cb9276b04602eec5 | feat/wave120-local-fetch-transcript-batch | 72/72 | 0 | CLEAN |
| [#248](https://github.com/drunkod/dim0/pull/248) | b48886971042062135129970e757dbd03f74d154 | feat/wave121-local-code-folder-pdf | 72/72 | 0 | CLEAN |
| [#249](https://github.com/drunkod/dim0/pull/249) | 2cadcf3b3bd0fd9cd1fde9cbef826b745ab638f0 | feat/wave122-folder-pdf-tail-preview | 65/72 | 0 | UNSTABLE |
| [#250](https://github.com/drunkod/dim0/pull/250) | 0c169ec729849c4eb450a334feef47a5c92f8255 | feat/wave124-folder-pdf-text-sheet-page | 1/72 | 0 | UNSTABLE |
| [#251](https://github.com/drunkod/dim0/pull/251) | adb3a33f1d92ed38ca99bc27ef325486db341303 | feat/wave125-sheet-recovery-two-note-pdf | 1/72 | 0 | UNSTABLE |
| [#252](https://github.com/drunkod/dim0/pull/252) | 0a2a02b0ae9d70e86eac52e91b23846dfabf4d26 | feat/wave126-multi-pdf-nested-sheet | 1/72 | 0 | UNSTABLE |
| [#253](https://github.com/drunkod/dim0/pull/253) | c3daf4dda69f89831fa6dadee4be7ce6f6f4eb5f | feat/wave127-atomic-sheet-closeout | 1/72 | 0 | UNSTABLE |
| [#254](https://github.com/drunkod/dim0/pull/254) | a6211beef3443a272503334893272a3f5786d909 | feat/wave128-sheet-subpage-adoption | 1/72 | 0 | UNSTABLE |
| [#255](https://github.com/drunkod/dim0/pull/255) | adfbe91827337a9724be7754ce306ffcb98983ff | feat/wave129-nested-sheet-adoption | 1/72 | 0 | UNSTABLE |
| [#256](https://github.com/drunkod/dim0/pull/256) | d74c25f974416693ac2dad7d3ee83157ec876cc1 | feat/wave130-sibling-sheet-adoption | 1/72 | 0 | UNSTABLE |
| [#257](https://github.com/drunkod/dim0/pull/257) | fb25db47e63ab53663c965c98a308d35921e08eb | feat/wave131-bounded-sheet-tree | 1/72 | 0 | UNSTABLE |
| [#258](https://github.com/drunkod/dim0/pull/258) | 322978db76447c3251366a1ec15d3dae9da49c5a | feat/wave132-linked-board-adoption | 1/72 | 0 | UNSTABLE |
| [#259](https://github.com/drunkod/dim0/pull/259) | 93bf907d63afc3a1f4939a7fd9473aa599e680e3 | feat/wave133-linked-folder-adoption | 1/72 | 0 | UNSTABLE |
| [#260](https://github.com/drunkod/dim0/pull/260) | eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad | feat/wave134-multi-connector-adoption | 1/72 | 0 | UNSTABLE |

#247 is 72/72 CLEAN at its current stacked base #246. After #246 exact-head qualification/merge, fetch main, compare tree equality, retarget #247 to main and independently recheck the full rollup and CLEAN gate before merge. No claim of post-retarget qualification yet.

Mandatory dependency order #246 → #247 → #248 → #249 → #250 → #251 → #252 → #253 → #254 → #255 → #256 → #257 → #258 → #259 → #260 → Wave136 candidate. Fresh exact head, base main, 72/72 and CLEAN required for each. Integrator alone marks ready, merges with --match-head-commit, checks main tree equality and retargets the immediate successor. No skipped checks, force pushes or premature issue closure.
