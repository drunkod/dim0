# Exact-base Personal Page client port

Base: integration SHA `19ba1809d2c623415b4428cec59b14aafe153a2b`.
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
browser acceptance. The confirmed Schedule projection provides the distinct
shared optionalDescription field only when its existing
VITE_DIM0_COMMUNITY_SCHEDULE_SUPPLEMENT is enabled. Personal snapshots carry
rules, not shared-field metadata. Native full Page derives block/entity/version
markers from the current typed shared projection and filters only that typed
field. Time, place, official ranks and shared projections are untouched. A reconnect uses a fresh source after
authority changes; transport termination alone is not proof of Disconnect.
