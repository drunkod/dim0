# Two synthetic boards: Chrome smoke test

Tested on the Dot Cloud managed private preview, using an actual Chrome browser and the exact bridge client from `a7166636f322498cc531cdf36bf0a0da2dafb422` (DIM0 base `8105f4fe0f640b93dfc1215a1a386b18d133e877`). The built HTML is SHA-256 `0ac3eee2b4365b757f19947f926bd4685213ea75a31092f9c2eff07da4cf1d9d`; an independent build matched byte-for-byte. The existing component suite passed 15/15 locally.

| Synthetic board | Chrome observations |
| --- | --- |
| Canal Cycling Club | Saved personal revision 1 with meeting place first and description visible. Actual browser reload and Reopen retained it. The other synthetic viewer still had defaults v0. |
| Studio Guitar Jam | Opened independently at v0 with distinct content. Saved v1 with meeting in normal position and description hidden; actual browser reload retained the change. Returning to Cycling still showed A's v1 and original personal controls. Queue order and Applet were unchanged. |

Two boards passed. No new reproducible UI defects were observed in this pass. Browser screenshots were captured from the managed private preview. There is no native DIM0 browser or OAuth/Jazz delivery claim: this is a mounted synthetic UI with actual client bridge code and browser-local fixture persistence. The preview is not a public deployment.

Build locally, no package installation: `node MOUNTED-BROWSER.mjs --build LOCAL_DIM0_REPO [HTML_OUT]`. The local repo must contain the pinned commit. `--serve [HTML_OUT]` is a loopback-only fallback for a browser already in the same environment; on Dot Cloud use its managed preview.

Original browser captures (1363 × 936): [Canal Cycling Club](DIM0-BOARD-A.jpg) and [Studio Guitar Jam](DIM0-BOARD-B.jpg). Both are synthetic. The Studio capture is the Save receipt; its reload was verified separately.

- A SHA-256: `818fcf456688b47b41d62d6c5b93c9718168c113d5e56369177beb16ea281c7a`
- B SHA-256: `325ceb25b6a176e57c5047544eb47ae0260d4e2a9eaabc1175b3935e47bb164c`

[Two-tab and board-switch follow-up](DRAFT-BROWSER-QA.md) records the later Chrome checks and the separate synthetic storage guard. The original screenshots above continue to refer to the archived build at commit 197de21d.
