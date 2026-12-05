# Wave 78 read-only release comparison

Local baseline ce797239f2b2229bf50c45948fcfe24713b605d0, cached origin/main 18fadff17b55796a1e0dfd17c837162170fccdd8; 23 open issues. Read-only observed hosted checks:

| PR | Head | Base | Checks | State |
|---|---|---|---|---|
| [#216](https://github.com/drunkod/dim0/pull/216) | 97cc3c6b3d1d9672b4dc8af8ad180c35d43a6fc6 | main | 76/76 | draft, clean |
| [#217](https://github.com/drunkod/dim0/pull/217) | e7326d46ef260717c384f8957f5775c5f9e8e614 | feat/wave67-billing-deletion-contract | 71/71 | draft, clean |
| [#218](https://github.com/drunkod/dim0/pull/218) | c8223e22c01c294532201427d327a9b3e0e37089 | feat/wave68-billing-events-identity | 70/71 | draft, unstable |

Independent correction b591069652bea300be3241ed78fadba0a2c1c583 retained. Delivery order #216 -> #217 -> #218, separate approval. Wave77 331/331 at cf515c51e86f915259f65d9f18111ca352ad893f tree 0143b9f2532762fe89c5b6e93914021ebc536098; new results recorded separately.

Outstanding #118 production managed entitlement/usage/provider and cross-service identity, #129 live provider, #130 external independently authorized MCP quota and Stripe, #131 independent MCP readback, #134 trusted stream termination and deletion lifecycle. Prior stopped external grant-related requests remain stopped. No remote writes or new permission changes.
