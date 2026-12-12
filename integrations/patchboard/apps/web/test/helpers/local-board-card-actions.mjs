/** The title button opens the board. Hover/focus actions are its siblings in
 * LocalBoardCard, not descendants of this empty accessible button. */
export function localBoardCardAction(openButton, name) {
  return openButton.locator("..").getByRole("button", { name, ...(typeof name === "string" ? { exact: true } : {}) });
}
