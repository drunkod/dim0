# Wave 76 read-only delivery comparison

At the start of this wave, remote main and local origin/main both resolve to 18fadff17b55796a1e0dfd17c837162170fccdd8. Local baseline b3cc5e5f1ac0f1be532f4446679dfa625695613d is not published. 23 issues open. GitHub read-only status:

| PR | Head | Base | Checks | State |
|---|---|---|---|---|
| [#216](https://github.com/drunkod/dim0/pull/216) | 97cc3c6b3d1d9672b4dc8af8ad180c35d43a6fc6 | main | 76/76 | draft, clean |
| [#217](https://github.com/drunkod/dim0/pull/217) | e7326d46ef260717c384f8957f5775c5f9e8e614 | feat/wave67-billing-deletion-contract | 71/71 | draft, clean |
| [#218](https://github.com/drunkod/dim0/pull/218) | c8223e22c01c294532201427d327a9b3e0e37089 | feat/wave68-billing-events-identity | 70/71 | draft, unstable |

b591069652bea300be3241ed78fadba0a2c1c583 remains separate: three fixture-only expectations in typed-catalog-migration, typed-record-migration and typed-view-migration. No branch or PR changed. Publication and the #216 -> #217 -> #218 merge order require separate approval.

Wave75 310/310 integration belongs to ae2e6743, tree 0d066c2177d96d364806eea54ad11a1cb207f339; server/package inputs identical at browser-tested e58c0410, tree 5aa267dedde07ad5ab297ddd2a9b28703575013c. Wave74 nested restoration evidence stays source-qualified to its own revision. Wave76 local implementation and synthetic policy evidence will be separately pinned; no deployment or issue closure inferred.

Outstanding: production #118 entitlement/metering/provider binding/streaming/vision; #129 live provider; #130 independently authorized MCP/Stripe; #131 independent MCP readback; #134 durable trusted stream termination and broader deletion acceptance. Keep production deletion and managed provider unbound/disabled. No real data, real provider requests, new grants or security/permission configuration changes.
