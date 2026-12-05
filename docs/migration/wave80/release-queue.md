# Wave 80 delivery queue — read-only comparison

At local baseline 3afaf5b626452ef53d8d3a28e15399e1bff285cc, cached origin/main 18fadff17b55796a1e0dfd17c837162170fccdd8. GitHub read-only review: 23 open issues. All listed PRs remain drafts.

| PR | Exact head | Base branch | Hosted checks |
|---|---|---|---|
| [#216](https://github.com/drunkod/dim0/pull/216) | 97cc3c6b3d1d9672b4dc8af8ad180c35d43a6fc6 | main | 76/76, CLEAN |
| [#217](https://github.com/drunkod/dim0/pull/217) | e7326d46ef260717c384f8957f5775c5f9e8e614 | feat/wave67-billing-deletion-contract | 71/71, CLEAN |
| [#218](https://github.com/drunkod/dim0/pull/218) | c8223e22c01c294532201427d327a9b3e0e37089 | feat/wave68-billing-events-identity | 70/71, UNSTABLE |

Main is ancestor of #216; #216 head is NOT ancestor of #217/#218. Shared merge base 2084bdf6f0cd68b596ce0ca3bc7a843152770634. #217 is ancestor of #218; local correction b591069652bea300be3241ed78fadba0a2c1c583 is direct child of #218 head. Do not treat PR head SHA as the reconciled tree.

Local Git 2.55 tree-only simulation via git merge-tree --write-tree (no checkout, branch/ref changes, commits, actual merge or remote writes):

| Comparison | Result tree | Conflict status |
|---|---|---|
| main -> #216 (ancestor) | 5f2c5446fb20b5b25ac135c13cc562b7e513a51a | no conflict |
| #216 + #217 | 626764ee64ee5c93eab56a9d1791a72426b55491 | exit 0, none |
| #216 + #218 (includes #217) | 34942807be643f40918bec17913f93905fc8d893 | exit 0, none |
| #216 + corrected #218 | 3e9c6ba6bc93fc26e71ffd7ce040f7879c14a271 | exit 0, none |

The sole additional path versus unmerged #218 is backend/topix/agents/newsfeed/jazz_service.py, the #216-only newsletter adapter. Difference between the uncorrected and corrected reconciled trees is exactly three migration tests; no production/schema changes. Preserve this local correction and ordered queue. Tree-only simulations are not hosted checks or publication. Run only the three corrected migration regressions in an isolated tree with identical dependency lockfile; record exact result separately. No push, merge, issue close, new grants, real billing or customer data. Publication requires separate explicit approval.
