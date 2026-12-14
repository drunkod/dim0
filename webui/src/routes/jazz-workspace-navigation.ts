/** Keep the sidebar destinations in sync with the routes owned by the Jazz shell. */
export function jazzWorkspaceNavigation(pathname: string, desktop: boolean) {
  const showInstall = !desktop
  return {
    showInstall,
    installActive: showInstall && (pathname === "/install" || pathname === "/install/"),
    settingsActive: /^\/settings(?:\/billing)?\/?$/.test(pathname),
  }
}
