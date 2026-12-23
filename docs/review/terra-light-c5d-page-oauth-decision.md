# C5D: product decision — Board OAuth and deferred Page external MCP

Status: proposed for owner decision; documentation only. Base: `bb2e907f3f6f4c7e710c3aa0677eaa01b116cf48`.
Inputs: [wave 5 assignment](https://github.com/drunkod/dim0/issues/397#issuecomment-7981439684), [C4A](https://github.com/drunkod/dim0/commit/d720a19d9089ba807c75931a831f982ce0db0e7d), [C4B](https://github.com/drunkod/dim0/commit/4b75d5c4e840578b1b4511a862a5a4647b40ec15). C4A and C4B are separate reviews, not integrated into this base.

## Decisions for the owner

1. **Keep ordinary Board OAuth.** Retain existing explicit Board selection/consent, provider issuance, resource verification, scope and current membership checks. Protect discovery, registration, consent, refresh/revoke and the existing 12 read / 34 read-plus-write tool catalogue from regression. This decision does not certify a new release or imply live parity has been tested here.
2. **Defer Page external MCP.** Keep Page OAuth and its unmounted adapters dormant: no Page scope advertisement, new grant issuer, auth route, runtime activation or claimed external Page access based on this note. Board access and Page selection do not themselves authorize external Page use.
3. **Choose the future user experience only after feasibility is established.** Recommended product direction: an ordinary provider-approved narrow scope followed by a separate explicit selection and confirmation in the existing first-party application. A valid provider token alone would not unlock Page data; until confirmation, the external client receives an unavailable/denied result. The owner must accept this extra step and decide where users are sent, how they return and what they see when they decline or abandon it. An alternative is a provider-supported full-context consent flow. Neither is confirmed implementable on this base.
4. **Choose approval lifetime before implementation.** Recommend approval per exact provider grant and selected Page, with a bounded lifetime; no implicit approval from stored provider consent or auto-consent. Decide whether refresh is permitted, how expiry and reauthorization are presented, and whether reconnect requires renewed approval. These are proposals, not existing behavior.
5. **Consider a later supported provider upgrade only with evidence.** Evaluate a pinned, officially supported candidate and its compatibility; an upgrade alone is not approval to activate Page access or change Board behavior. If no supported contract meets the gates below, continue deferral.

## Why Page remains blocked

C4A reports that pinned Better Auth 1.7.1 `postLogin.consentReferenceId({user, session, scopes})` lacks the full verified client/resource/approval context needed to bind a later first-party choice. C4B finds the existing Board grant and consent reference are Board-specific. Neither review establishes a supported way to bind a separately authenticated first-party decision to the exact verified provider grant across refresh and reconnect. Subject/client/scope alone cannot safely disambiguate multiple grants. Dormant Page ports and client context are not evidence of an issued grant or confirmed user approval.

## Conditions to revisit activation

- Identify and verify the official provider API and version that yields an unambiguous, verifiable provider grant and resource context, including refresh, revoke and reconnect; establish the authenticated provider-subject to Jazz-account association. Do not invent token issuance or trust a client-supplied grant reference.
- Define and implement a distinct explicit first-party Page approval tied to that grant and exact subject, client, resource, account, Board, layer, Page, membership epoch and Page lifetime. Check authoritative Jazz state at admission and delivery. Ambiguous, missing, stale, denied or withdrawn approval fails closed.
- Define and demonstrate expiry, Disconnect, provider revocation, account deletion, membership loss, rejoin and Page replacement; stop existing watches on loss. Rejoin/new membership epoch and replacement/new lifetime require new approval. Role-only changes retain the membership epoch while current permissions still apply. Refresh must not widen scope or silently change Page binding; do not assume provider revocation instantly invalidates already-issued JWTs.
- On a ready isolated environment, verify real provider and Jazz integration, explicit acceptance/denial/withdrawal, concurrency and delivery races, refresh/revoke/rejoin, and ordinary Board consent, discovery, read/write scopes and 12/34 catalogue parity. Conditional or static tests are not live production evidence. Owner review and a separate release decision follow actual evidence.

## Evidence and limits

This note reads the exact assignment and C4A/C4B commit diffs through GitHub. Their source-review findings are reported as inputs, not independently reproduced runtime results. The base commit reports historical 8/8 static golden checks; those compare source and do not establish live OAuth parity. No application, provider, Jazz, browser, or automated test was run for this documentation change.
