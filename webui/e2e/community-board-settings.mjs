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

// Full native Page is read-only for owners and viewers alike. Controls may be
// siblings of the Page region, so region-only checks are insufficient here.
// The shared Applet check above intentionally remains region-scoped on Board.
export async function checkNoBoardAuthoring(expect, page, locale = "en") {
  const names = locale === "ru"
    ? ["Настройка страницы", "Настроить страницу", "Изменить событие",
       "Изменить порядок выступлений", "Сохранить представление", "Сохранить событие", "Сохранить номер",
       "Добавить предпросмотр на доску", "Открыть предпросмотр на доске"]
    : ["Page settings", "Configure page", "Edit event", "Edit performance order",
       "Save view", "Save event", "Save rank", "Add preview to board", "Open preview on board"];
  await expect(page.locator("[data-community-board-authoring]:visible")).toHaveCount(0);
  for (const name of names) {
    await expect(page.getByRole("button", {name, exact:true})).toHaveCount(0);
  }
  await expect(page.getByRole("dialog", {name:names[0], exact:true})).toHaveCount(0);
}
export async function checkReadOnlyFullPage(expect, page, locale = "en") {
  await checkReadOnlySurface(expect, page.locator('[data-community-page="full"]:not([data-applet-id])'));
  await checkNoBoardAuthoring(expect, page, locale);
  await expect(page.getByRole("button", {name:locale==="ru"?"Сменить вид":"Change view", exact:true})).toBeVisible();
}
