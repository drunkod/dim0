# C4B: Board consent and proposed separate Page approval

Base: bb2e907f3f6f4c7e710c3aa0677eaa01b116cf48. Architecture review only; no runtime activation.

## Existing Board evidence

- `integrations/patchboard/apps/server/src/private-auth/oauth-ui.ts`: authenticated session, canonical Jazz account, server-listed boards and explicit selection/approve; displayed query values are not proof.
- `private-auth/http.ts`: same-origin POST; checks session, explicit accept, selected board and current Jazz access via `grantBoardForConsent`. Creates a pending Board grant, passes its reference through request-scoped `withConsentGrant` to the existing provider handler, removes the app-only field, and discards the grant unless the provider response contains a code. Provider validates the signed OAuth continuation and redirect. The Board path explicitly rejects Page requests.
- `private-auth/auth.ts` configures the ordinary resource, `consentReferenceId` and `customAccessTokenClaims`. `grants.ts` defines `VerifiedBoardGrant {id,userId,clientId,boardId}`, checks user/client and revocation; its absent-reference fallback requires matching saved scopes and exactly one Board. This is Board-specific, not evidence of Page approval.
- `private-mcp.ts` verifies with `requireMcpAuth` against the configured resource and resolves the Board grant before admission. Scope gates and current membership remain independent checks. The ordinary 12/34 catalogue is covered by the existing static golden, not a live parity result.

## Page types and proposed contract

`PageMintBinding` and `PageFirstBinding` describe ref, subject, client, resource, account, board, layer, page, membershipEpoch and lifetimeId. `PageFirstConsentAuthority` resolves verified subject-to-account and current target/membership/lifetime. `VerifiedPageReadGrant` and the existing Page authorization/admission ports provide useful downstream shapes, subject to their own conditions. Reuse these types and live authority patterns where their invariants actually fit; they are not themselves proof of a user's decision. `VerifiedBoardGrant` cannot represent a Page, lifetime, membership epoch or distinct approval.

Proposed, not implemented:
1. Provider verifies a narrowly scoped grant and canonical resource through an actual supported entry point. Bind the verified subject, client, provider grant/reference and scope/resource to a server-side approval transaction; never trust browser-supplied identity or claim that scope alone selects a Page.
2. First-party authenticated user explicitly selects and approves one canonical Page for that same subject and client. Resolve the Jazz account, Board, layer, Page, current membership epoch and Page lifetime; persist an immutable approval tied to the verified provider grant and session with bounded validity. Recheck before committing; decline, ambiguous provider binding, stale target or missing state denies.
3. At each Page read/watch/admission verify the provider token using the existing verifier, its exact resource/scope and active provider grant, find the exact unrevoked original Page approval, and check current Jazz membership and lifetime. Serialize admission/disconnect as required by the existing boundary. A Board grant, fallback or selection by itself is insufficient.
4. Define refresh, revocation and rejoin before implementation: refresh cannot widen provider scope or change the Page binding; disconnect/revoke denies future use and terminates watches; membership removal invalidates the approval, and rejoin/new epoch or Page recreation/new lifetime requires fresh explicit approval. A role-only change does not invent a new membership epoch; current permissions still apply.

## Blocker and decision

The source reviewed does not establish a supported post-provider flow that securely associates a first-party Page selection with the exact verified provider grant/client and preserves that binding through refresh, revoke and rejoin. The existing `PageConsentProviderBridge`, approval phases, bearer and refresh adapters are unmounted contracts with required host guarantees, not evidence that the provider supplies them. The current Board reference mechanism is coupled to the Board consent transaction; copying it or inferring Page from a Board, cached consent, request body or token scope would not prove Page approval. The existing issuer does not establish this proposed flow.

Product/architecture must decide whether to accept separate first-party approval after narrow provider consent, including how the user returns to the application and how the verified grant is bound and invalidated, or require a provider-supported full-context flow. Both require an identified supported provider integration and lifecycle/race tests before runtime activation. This review does not evaluate provider versions or assert either option is already feasible.

## Verification limits

Source review only at the pinned GitHub commit. No live OAuth, Jazz, refresh, revoke, rejoin, Board catalogue or automated tests were run in this review. Existing 8/8 golden results in the base commit message are historical evidence only.
