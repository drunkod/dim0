# Draft and board-switch follow-up

Chrome was run in the managed private preview on the archived two-board build at [197de21d](https://github.com/drunkod/dim0/commit/197de21d5c65442bc815ade37c572b073679b6e5). HTML SHA-256 `0ac3eee2b4365b757f19947f926bd4685213ea75a31092f9c2eff07da4cf1d9d` from client `a7166636f322498cc531cdf36bf0a0da2dafb422`. All board content is synthetic.

1. In two Chrome tabs on Canal with the same synthetic viewer, opened a v0 draft in tab 2. Tab 1 saved a different rule at v1. Tab 2 showed the v1 current Page, still held its v0 editor, and explicitly refused its stale Save without a new receipt or revision. Reopen, fresh Edit and an ordinary reload still showed v1. [Original browser capture](DIM0-DRAFT-STALE.jpg).
2. Made unsaved local edits and switched Canal → Studio → Canal. Studio retained its separate v0 and queue/Applet; Canal returned to the saved v1. A new edit showed the saved values, not the abandoned ones. [Original browser capture](DIM0-DRAFT-BOARD-RETURN.jpg).

These are browser checks of the isolated fixture, not evidence of native Jazz CAS, OAuth, or Wave 9. Normal Chrome behavior did not give a new product issue (#399, #421 and #113 cover related product cases).

## Separately reproduced synthetic storage fault

A Node VM test on the old compiled fixture injected a failure in the auxiliary write that remembers the selector for reload. Before the fix, the selector could move while the old Page/editor stayed open. The template now retires the draft and starts binding the new Page before trying this optional write; if that write fails it shows a warning. A real failure of the stored preference still gives no confirmed receipt. The client bridge code is unchanged.

Before: 1/2, expected red. After: **2/2**. The fault was injected in Node, not reproduced in Chrome. The patched HTML is SHA-256 `e7f8881e6b8aaa1e1433545bebff03f404c1747800c1ca078dcd0196c042bca6`.

```sh
node MOUNTED-BROWSER.mjs --build "$LOCAL_DIM0_REPO" /tmp/dim0-browser-smoke.html
MOUNTED_FIXTURE_HTML=/tmp/dim0-browser-smoke.html node --test MOUNTED-BROWSER-SELECTION-FAULT.test.mjs
```

Screenshots are original synthetic-fixture JPEGs (1363 × 936):
- stale: SHA-256 `45de4f10c6b039c4726cb1e4c8d5cbc4faa3c1d04ddcc4a29d5ba5b5e6055d62`
- board return: SHA-256 `2bc3c6e6868c844bdbb0aeed4b596219b4c7ec4f15e8aaf0de50622efabf1a61`
