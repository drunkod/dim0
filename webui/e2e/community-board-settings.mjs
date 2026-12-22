// Public UI path. The current view may be Page even for an organizer; never open
// a drawer programmatically or treat the absence of controls as a data access check.
export async function openBoardSettings(page, locale = "en") {
  const [change, board, settings] = locale === "ru"
    ? ["Сменить вид", "Доска", "Настройка страницы"]
    : ["Change view", "Board", "Page settings"];
  await page.getByRole("button", {name: change, exact: true}).click();
  await page.getByRole("menuitem", {name: board, exact: true}).click();
  await page.getByRole("button", {name: settings, exact: true}).click();
  await page.getByRole("dialog", {name: settings, exact: true}).waitFor();
}
export async function closeBoardSettings(page) {
  const sheet = page.getByRole("dialog", {name: "Page settings", exact: true});
  await sheet.getByRole("button", {name: "Close", exact: true}).click();
  await sheet.waitFor({state: "hidden"});
}
export async function checkReadOnlySurface(expect, region) {
  await expect(region).toBeVisible();
  await expect(region.locator('form, input, select, textarea, [contenteditable="true"], [data-community-board-authoring]')).toHaveCount(0);
}
