# #109 — fresh invitation expiry and closure boundary

- [Wave 55 invitation lifecycle review](https://github.com/drunkod/dim0/blob/01411667/docs/migration/wave55/109-invitation-closeout.md).
- [Existing real Jazz expiry regression](https://github.com/drunkod/dim0/blob/01411667/integrations/patchboard/apps/server/test/bearer-invite-role-version.test.mjs): a freshly seeded expired single-use invitation cannot create membership or consume the invite; existing membership roleVersion remains 1. This is separate from revocation.
- Wave 56 integrator ran the existing test directly with the shared server tsx binary: 12 tests passed, zero failed/skipped. Includes expiry, single-use, replay, upgrade-only, concurrent promotion and revocation. This is a real Jazz domain/storage test; not an expired-link browser journey.
- Prior installed Helium confirms explicit acceptance, repeat acceptance, upgrade only, revocation and board return. Recommend fresh-board closeout only after the qualified tree reaches main. Original legacy tokens, historical IDs and memberships are not imported; record the clean-start exception explicitly rather than claiming historical compatibility.
