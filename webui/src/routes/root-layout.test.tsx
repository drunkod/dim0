import { cleanup, fireEvent, render } from "@testing-library/react"
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { useBoardAppStore } from '@/features/board/harness/store/board-app-store'
import { RootLayout } from './root-layout'

const fixture = vi.hoisted(() => ({ pathname: '', desktop: false, pageEnabled: false }))
vi.mock('@/features/board/community-page/feature', () => ({ get communityPageEnabled() { return fixture.pageEnabled } }))
vi.mock('@/components/sidebar/jazz-workspace-sidebar', () => ({ JazzWorkspaceSidebar: () => <aside>workspace sidebar</aside> }))
vi.mock('@tanstack/react-router', async (original) => ({
  ...await original<typeof import('@tanstack/react-router')>(),
  useRouterState: ({ select }: { select: (state: { location: typeof fixture }) => string }) =>
    select({ location: fixture }),
  Outlet: () => 'board outlet',
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}))
vi.mock('@/features/signin/hooks/auth', () => ({
  useAuth: () => { throw new Error('legacy auth mounted') },
}))
vi.mock('@/components/theme-provider', () => ({ ThemeProvider: ({ children }: { children: ReactNode }) => children }))
vi.mock('@/features/board/style-provider', () => ({ StyleDefaultsProvider: ({ children }: { children: ReactNode }) => children }))
vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }))
vi.mock('@/features/user-settings/api/jazz-billing-scope',()=>({JazzBillingScopeProvider:({active,children}:{active:boolean;children:ReactNode})=><div data-billing-active={String(active)}>{children}</div>}))
vi.mock('@/components/sidebar/app-sidebar', () => ({ AppSidebar: () => null }))
vi.mock('@/components/sidebar/sidebar-label', () => ({ SidebarLabel: () => null }))
vi.mock('@/platform', () => ({ isTauri: () => fixture.desktop }))
vi.mock('@/features/connection/jazz-desktop-connection-indicator',()=>({JazzDesktopConnectionIndicator:()=> <span>Jazz connection indicator</span>}))
vi.mock('@/features/desktop/desktop-chrome', () => ({
  DesktopBrand: () => <span>desktop brand</span>,
  WindowControls: () => <span>window controls</span>,
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  fixture.desktop = false
  fixture.pageEnabled = false
  useBoardAppStore.getState().setBoardScope({})
})

it.each(['/signin', '/signup', '/share/join/example', '/boards', '/boards/', '/boards/example', '/boards/example/sheets/1', '/jazz-signin', '/jazz-signin/', '/jazz-invite/example', '/settings', '/settings/', '/settings/billing', '/settings/billing/', '/subscriptions', '/subscriptions/example', '/subscriptions/example/newsfeeds/issue', '/', '/local', '/local/', '/local/example', '/local/example/sheets/1'])(
  'renders %s without initializing legacy auth in Jazz mode', (pathname) => {
    vi.stubEnv('VITE_DIM0_JAZZ_CANVAS', '1')
    fixture.pathname = pathname
    expect(renderToStaticMarkup(<RootLayout />)).toContain('board outlet')
  },
)

it.each([['1', '/local-archive'], ['1', '/boards-archive'], ['0', '/boards/example']])(
  'preserves the legacy root for flag %s and path %s', (flag, pathname) => {
    vi.stubEnv('VITE_DIM0_JAZZ_CANVAS', flag)
    fixture.pathname = pathname
    expect(() => renderToStaticMarkup(<RootLayout />)).toThrow('legacy auth mounted')
  },
)

it.each(['/','/local','/local/example','/boards','/boards/example','/settings','/signin'])(
  'renders desktop chrome and the Jazz outlet on %s without legacy auth', (pathname) => {
    vi.stubEnv('VITE_DIM0_JAZZ_CANVAS', '1')
    fixture.pathname = pathname
    fixture.desktop = true
    const markup = renderToStaticMarkup(<RootLayout />)
    expect(markup).toContain('data-tauri-drag-region')
    expect(markup).toContain('desktop brand')
    expect(markup).toContain('window controls')
    expect(markup).toContain('board outlet')
    expect(markup).not.toContain('legacy auth')
  },
)

it.each(['/boards','/boards/example','/settings','/local/example','/chats'])(
  'mounts Jazz connection status alongside desktop window controls on %s only on desktop', pathname=>{
    vi.stubEnv('VITE_DIM0_JAZZ_CANVAS','1')
    fixture.pathname=pathname
    fixture.desktop=true
    const native=renderToStaticMarkup(<RootLayout />)
    expect(native).toContain('Jazz connection indicator')
    expect(native).toContain('window controls')
    fixture.desktop=false
    const web=renderToStaticMarkup(<RootLayout />)
    expect(web).not.toContain('Jazz connection indicator')
    expect(web).not.toContain('window controls')
  },
)

it.each([["/boards/example",true],["/boards/example/sheets/1",true],["/boards",true],["/settings/billing",true],["/local/example",false],["/chats",false]] as const)("sets the verified entitlement scope on %s",(pathname,active)=>{
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS","1")
  fixture.pathname=pathname
  expect(renderToStaticMarkup(<RootLayout/>)).toContain('data-billing-active="'+String(active)+'"')
})

it.each([false, true])('hides workspace controls only for Page on the active board (desktop=%s)', desktop => {
  vi.stubEnv('VITE_DIM0_JAZZ_CANVAS', '1')
  fixture.desktop = desktop
  fixture.pageEnabled = true
  const app = useBoardAppStore.getState()
  app.setBoardScope({ boardId: 'example' })
  app.setViewMode('page')
  fixture.pathname = '/boards/example'
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const layout = render(<RootLayout />)
  const page = layout.container.innerHTML
  expect(page).toContain('board outlet')
  expect(page).not.toContain('workspace sidebar')
  expect(page).not.toContain('Toggle Sidebar')
  expect(page).not.toContain('Jazz connection indicator')
  expect(fireEvent.keyDown(window, { key: 'b', ctrlKey: true })).toBe(true)
  if (desktop) expect(page).toContain('window controls')
  for (const pathname of ['/boards/example/sheets/note', '/boards/example/chats/thread', '/boards/other', '/settings']) {
    fixture.pathname = pathname
    layout.rerender(<RootLayout />)
    expect(layout.container.innerHTML).toContain('workspace sidebar')
  }
  fixture.pathname = '/boards/example'
  fixture.pageEnabled = false
  layout.rerender(<RootLayout />)
  expect(layout.container.innerHTML).toContain('workspace sidebar')
  expect(fireEvent.keyDown(window, { key: 'b', ctrlKey: true })).toBe(false)
})
