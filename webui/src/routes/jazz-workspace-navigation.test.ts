import { expect, it } from "vitest"
import { jazzWorkspaceNavigation } from "./jazz-workspace-navigation"


it.each(["/settings", "/settings/", "/settings/billing", "/settings/billing/"])(
  "keeps Settings active on %s and offers the PWA instructions only on web", (pathname) => {
    expect(jazzWorkspaceNavigation(pathname, true)).toEqual({
      showInstall: false, installActive: false, settingsActive: true,
    })
    expect(jazzWorkspaceNavigation(pathname, false)).toEqual({
      showInstall: true, installActive: false, settingsActive: true,
    })
  },
)


it.each(["/install", "/install/"])("excludes %s from native Jazz navigation", (pathname) => {
  expect(jazzWorkspaceNavigation(pathname, true)).toEqual({
    showInstall: false, installActive: false, settingsActive: false,
  })
  expect(jazzWorkspaceNavigation(pathname, false)).toEqual({
    showInstall: true, installActive: true, settingsActive: false,
  })
})


it.each(["/settings-archive", "/settings/billing/history", "/installing"])(
  "does not claim unrelated routes such as %s", (pathname) => {
    for (const desktop of [true, false]) {
      const { installActive, settingsActive } = jazzWorkspaceNavigation(pathname, desktop)
      expect(installActive || settingsActive).toBe(false)
    }
  },
)
