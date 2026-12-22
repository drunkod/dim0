# DIM0 — UI walkthrough, 22 December 2026

Tested candidate: `41f920db713e089a6c46881bfa4b69af74a3b7a4`. Production build of `acc1e02e`. MacBook, Chromium 153, isolated synthetic editor account, real Jazz and Better Auth. These captures do not contain invite tokens, personal accounts or address bars. No real board data was edited. This is a walkthrough of four demo links, not a claim of exhaustive product testing.

Guest checks use separate contexts; the Program link includes a full new-account passkey and explicit accept flow. Other links include both signed-out invitation screens and signed-in acceptance. After joining, Board → Change view → Страница → Настроить страницу (cancel without changes); Schedule and Chronicle also open event editor.

Captured 31 screenshots; browser JavaScript exceptions: 0.

| Demo | Step | Route (IDs omitted) | Screenshot |
|---|---|---|---|
| 01-program | 01-guest-invite | `/share/join/:board` | [01-program-01-guest-invite.png](01-program-01-guest-invite.png) |
| 01-program | 02-sign-in | `/signin` | [01-program-02-sign-in.png](01-program-02-sign-in.png) |
| 01-program | 03-sign-up | `/signup` | [01-program-03-sign-up.png](01-program-03-sign-up.png) |
| 01-program | 05-review-invite | `/jazz-invite/:board` | [01-program-05-review-invite.png](01-program-05-review-invite.png) |
| 01-program | 06-board | `/boards/:board` | [01-program-06-board.png](01-program-06-board.png) |
| 01-program | 07-view-menu | `/boards/:board` | [01-program-07-view-menu.png](01-program-07-view-menu.png) |
| 01-program | 08-page | `/boards/:board` | [01-program-08-page.png](01-program-08-page.png) |
| 01-program | 09-configure | `/boards/:board` | [01-program-09-configure.png](01-program-09-configure.png) |
| 02-queue | 01-guest-invite | `/share/join/:board` | [02-queue-01-guest-invite.png](02-queue-01-guest-invite.png) |
| 02-queue | 02-sign-in | `/signin` | [02-queue-02-sign-in.png](02-queue-02-sign-in.png) |
| 02-queue | 05-signed-in-invite | `/share/join/:board` | [02-queue-05-signed-in-invite.png](02-queue-05-signed-in-invite.png) |
| 02-queue | 06-board | `/boards/:board` | [02-queue-06-board.png](02-queue-06-board.png) |
| 02-queue | 07-view-menu | `/boards/:board` | [02-queue-07-view-menu.png](02-queue-07-view-menu.png) |
| 02-queue | 08-page | `/boards/:board` | [02-queue-08-page.png](02-queue-08-page.png) |
| 02-queue | 09-configure | `/boards/:board` | [02-queue-09-configure.png](02-queue-09-configure.png) |
| 03-schedule | 01-guest-invite | `/share/join/:board` | [03-schedule-01-guest-invite.png](03-schedule-01-guest-invite.png) |
| 03-schedule | 02-sign-in | `/signin` | [03-schedule-02-sign-in.png](03-schedule-02-sign-in.png) |
| 03-schedule | 05-signed-in-invite | `/share/join/:board` | [03-schedule-05-signed-in-invite.png](03-schedule-05-signed-in-invite.png) |
| 03-schedule | 06-board | `/boards/:board` | [03-schedule-06-board.png](03-schedule-06-board.png) |
| 03-schedule | 07-view-menu | `/boards/:board` | [03-schedule-07-view-menu.png](03-schedule-07-view-menu.png) |
| 03-schedule | 08-page | `/boards/:board` | [03-schedule-08-page.png](03-schedule-08-page.png) |
| 03-schedule | 09-configure | `/boards/:board` | [03-schedule-09-configure.png](03-schedule-09-configure.png) |
| 03-schedule | 10-event-editor | `/boards/:board` | [03-schedule-10-event-editor.png](03-schedule-10-event-editor.png) |
| 04-chronicle | 01-guest-invite | `/share/join/:board` | [04-chronicle-01-guest-invite.png](04-chronicle-01-guest-invite.png) |
| 04-chronicle | 02-sign-in | `/signin` | [04-chronicle-02-sign-in.png](04-chronicle-02-sign-in.png) |
| 04-chronicle | 05-signed-in-invite | `/share/join/:board` | [04-chronicle-05-signed-in-invite.png](04-chronicle-05-signed-in-invite.png) |
| 04-chronicle | 06-board | `/boards/:board` | [04-chronicle-06-board.png](04-chronicle-06-board.png) |
| 04-chronicle | 07-view-menu | `/boards/:board` | [04-chronicle-07-view-menu.png](04-chronicle-07-view-menu.png) |
| 04-chronicle | 08-page | `/boards/:board` | [04-chronicle-08-page.png](04-chronicle-08-page.png) |
| 04-chronicle | 09-configure | `/boards/:board` | [04-chronicle-09-configure.png](04-chronicle-09-configure.png) |
| 04-chronicle | 10-event-editor | `/boards/:board` | [04-chronicle-10-event-editor.png](04-chronicle-10-event-editor.png) |

## Observed UX findings

1. Guest invitation → generic Sign in → generic Create account → repeated role acceptance. First-page context is not retained visually; keep explicit acceptance but preserve the user's context across sign-in.
2. All four initial invitation cards look alike and omit board name. Show a permitted human-readable invitation label and target view; avoid exposing board contents or granting access before acceptance.
3. Accepted community invite opens Board with editor tools rather than the intended participant Page. Offer a destination/view selector on the invitation, preserving membership and the default for ordinary board links.
4. Template settings expose raw JSON above Save. Offer copy/download and import-file actions, with advanced JSON collapsed; keep the save reachable and avoid auto-writing.
5. Event editor starts with an empty selection even for one known event; guide selection, disable Save until valid, or preselect a single event and preserve explicit confirmation.

Related: #397, #421. Findings are usability gaps. No authentication bypass or unwanted joining is proposed.
