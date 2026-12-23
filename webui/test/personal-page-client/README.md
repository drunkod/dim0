# Exact-base Personal Page client port

Base: integration SHA `06f232a77de37fcec7ed543483aa4dcfdde04c92`.
Projection and opt-in host descend from the verified #428 archive
`c8f14b17116250d89ab7a89e06f2a68783260015`. The bound snapshot mapper and
2-second polling source are client-only. They take no endpoint or credential.
Keep the verified binding and request association in the first-party host;
never derive them from a board root, OAuth secrets, or the returned JSON.

From the repository root with Node 24, run the focused client-only tests:

```sh
dir="$PWD/webui/src/features/board/community-page"
PRIVATE_PAGE_SOURCE="$dir/jazz-personal-page-source.ts" \
PRIVATE_PAGE_READ_SOURCE="$dir/jazz-personal-page-read-source.ts" \
PAGE_BOUND_MAPPER="$dir/jazz-personal-page-bound-snapshot.ts" \
node --test webui/test/personal-page-client/*.test.mjs
```

The feature remains unmounted. This suite is not WebAuthn, server, or
browser acceptance. No shared description markers are produced by current
pilot GET; the mapper supplies none. Time, place, official ranks, and
shared projections are untouched. A reconnect uses a fresh source after
authority changes; transport termination alone is not proof of Disconnect.
