# Future Page consent: product UX decision note

Status: **proposal only**, 2026-12-23. Base: `32b73c83e1f60e59e8cb63d8532662d204f97e6d`. This is not a supported grant contract, an implementation plan, or evidence that Page external MCP is available. The [eighth-wave assignment](https://github.com/drunkod/dim0/issues/397#issuecomment-7982154419) retains ordinary Board OAuth unchanged and identifies supported Page approval as an open prerequisite.

## Product decision

Prefer the familiar **one-step** authorization experience if a supported provider contract is demonstrated to bind an explicit Page choice and the ordinary authorization decision together correctly. The user must see the client, account, requested permissions, selected Board and exact Page, and explicitly choose the Page before authorizing. A single button is acceptable only if its meaning and the supported contract cover both choices; selecting a Board alone is not consent to a Page.

If that combined contract cannot be proven but a supported contract for a separate, explicit Page admission is later confirmed, use **two explicit steps**: ordinary provider consent followed by a first-party Page choice and confirmation. Neither screen may suggest the Page is connected until the complete supported flow is confirmed. If neither contract is confirmed, do not offer Page external MCP; keep the existing Board connection working.

| Choice | User experience | Condition and trade-off |
| --- | --- | --- |
| One step, preferred | One familiar review with explicit Board and Page selection and one clear authorization decision. | Fewer interruptions; only possible with evidence that the supported provider flow binds the exact choice and consent. No implied Page selection or invented integration. |
| Two steps, conditional | Review and approve ordinary provider consent; then explicitly select and confirm the Page in the application. | More context and an extra interruption; only possible after a supported contract for the whole sequence and its cancellation, binding and lifecycle is confirmed. Step 1 alone must not be presented as Page access. |
| Unavailable | Explain that Page connection is unavailable; return to the application or ordinary Board connection as appropriate. | Honest default while contract and acceptance remain open. No disabled-looking control that implies a working connection. |

## Proposed interaction

**One-step, conditional:** identify the requesting client and signed-in account; show the ordinary requested permissions and selected Board; offer a required, unselected Page choice with enough context to distinguish it. Explain in plain language that the choice applies to that Page and the user's personal view, and that shared Board content and other people's settings are not changed by choosing it. Show **Authorize** only as an explicit final decision and retain a visible **Deny**. No Page should be silently selected or inherited from a previous connection.

**Two-step, conditional:**

1. The existing ordinary consent identifies the client, account, requested permissions and Board. **Authorize** and **Deny** remain meaningful for that ordinary decision.
2. Only if the supported contract permits it, show a first-party screen identifying the same client, account and Board. Ask the user to select the exact Page, explain the personal-view boundary, and offer **Connect this Page** and **Cancel**. Do not equate the first authorization with Page admission. A new authorization or different account/Board must require its own explicit Page choice.

These are proposed copy and states, not existing controls or a promise of implementation. The exact text and presentation must be checked against the eventual supported permissions and product behavior; do not promise a permission or ability that is not actually supported.

## Denial, cancellation and uncertain outcomes

- Deny on ordinary consent ends that authorization without Page admission. Keep the existing ordinary Board denial behavior.
- Cancel or close before Page confirmation makes no Page connection. The UI must report the actual ordinary authorization state separately; it must not claim an already completed ordinary consent was revoked unless a supported operation confirms that. Offer a clear return path and, only where supported, a way to manage the ordinary connection.
- No eligible Page, changed account/Board/membership, an expired request, or an unsupported contract: explain that connection could not be completed; do not silently choose another Page or report success. Offer a safe return or restart after the underlying condition is resolved.
- If completion is uncertain or fails, say **Connection not confirmed** and provide a safe way to check or restart when supported. Never infer success from a click, redirect, or closing a window.
- On confirmed completion, identify the client and exact Board/Page in the success state. A later disconnect or loss of access must be reflected only after the actual supported authority confirms it; avoid promising a particular revocation behavior before it is verified.

## Existing UI references at the base

These references are design anchors, not proof of Page grant support:

- [Ordinary OAuth consent](https://github.com/drunkod/dim0/blob/32b73c83e1f60e59e8cb63d8532662d204f97e6d/integrations/patchboard/apps/server/src/private-auth/oauth-ui.ts): displays the signed-in user, client ID and requested scopes; requires a Board selection; provides Authorize, Deny and an alert for errors. This is server-rendered HTML, not the WebUI Sheet component.
- [Consent localization](https://github.com/drunkod/dim0/blob/32b73c83e1f60e59e8cb63d8532662d204f97e6d/integrations/patchboard/apps/server/src/private-auth/oauth-consent-locale.ts): existing English/Russian consent vocabulary and role labels are the starting point for future copy.
- [Board Page settings](https://github.com/drunkod/dim0/blob/32b73c83e1f60e59e8cb63d8532662d204f97e6d/webui/src/features/board/community-page/community-board-authoring.tsx): existing Board-only Page settings Sheet and role/context checks are a visual and contextual reference, not a participant consent screen or authorization authority.

Ordinary Board OAuth, its requested permissions, selection, grant and denial behavior must remain unaffected by this proposal. Page choice concerns a separate future capability and must not broaden Board rights or alter shared data.

## Before product implementation or release

1. Confirm with primary evidence the supported provider and authoritative Page-binding contract, including explicit choice, account/client/Board/Page binding, completion and cancellation, and lifecycle; choose the one-step option if its full contract is supported, otherwise the two-step option only if its full contract is supported.
2. Agree on accurate user-facing wording for the actual permission and personal-view boundary; review English and Russian, accessible labels, keyboard navigation, error/empty states, and no default Page.
3. In an authorized future environment, verify real consent, denial/cancel at each applicable step, changed or revoked access, uncertain completion, and ordinary Board regression through actual supported entry points. Record evidence separately from source review and synthetic checks.

No provider approval, live Page grant, two-user acceptance, or runtime behavior is established by this note.
