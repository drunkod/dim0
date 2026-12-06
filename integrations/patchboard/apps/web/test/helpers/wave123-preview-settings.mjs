import {expect} from "@playwright/test";

export async function assertPreviewOnlySettings(page,opt){
  const island=page.locator('[data-coachmark="ai-island"]');
  await island.getByRole("button",{name:"Agent settings",exact:true}).click();
  const settings=page.getByRole("dialog",{name:"Agent settings"});
  await settings.getByRole("button",{name:"Web search",exact:true}).click();
  const preview=settings.locator('[aria-label="Link preview availability"]');
  const fetch=settings.locator('[aria-label="URL fetch availability"]');
  await expect(preview).toHaveText("Link preview: Server-configured Tavily is available for this account.",opt);
  await expect(fetch).toHaveText("URL fetch: Unavailable on this device.",opt);
  await expect(settings.getByRole("switch",{name:"Always allow link previews"})).not.toBeChecked(opt);
  await page.context().setOffline(true);
  await expect(preview).toHaveText("Link preview: Unavailable on this device.",opt);
  await page.context().setOffline(false);
  await expect(preview).toHaveText("Link preview: Server-configured Tavily is available for this account.",opt);
  await expect(fetch).toHaveText("URL fetch: Unavailable on this device.",opt);
  await page.keyboard.press("Escape");await expect(settings).toHaveCount(0,opt);
}
