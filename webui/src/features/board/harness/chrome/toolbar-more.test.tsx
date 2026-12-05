import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { HarnessToolbarMore } from "./toolbar-more"
import {JazzBillingContext,type JazzBillingScope} from "@/features/user-settings/api/jazz-billing-context"
import type {JazzBillingSummary} from "@/features/user-settings/api/jazz-billing"

const state = vi.hoisted(() => ({
  boardId: "test-board",
  jazzQuotaOutside:{document:0,applet:0,"mini-app":0,"code-sandbox":0},
  chromeDialog: null,
  setTool: vi.fn(),
  setChromeDialog: vi.fn(),
  pick: vi.fn(),
  canParse: false,
}))
vi.mock("@canvas-harness/react", () => ({ useCanvasStore: () => ({}) }))
vi.mock("../canvas/use-node-type-count", () => ({ useNodeTypeCount: () => 2 }))
vi.mock("../store/board-app-store", () => ({
  useBoardAppStore: (select: (s: typeof state) => unknown) => select(state),
}))
vi.mock("@/store", () => ({ useAppStore: (select: (s: { userPlan: string }) => unknown) => select({ userPlan: "free" }) }))
vi.mock("@/features/board/lib/board-limit", () => ({ nodeLimitFor: () => 10 }))
vi.mock("@/features/agent/local/use-local-doc-upload", () => ({
  useLocalDocUpload: () => ({ canParse: state.canParse, busy: false, pick: state.pick, elements: null }),
}))
vi.mock("./document-upload-dialog", () => ({ DocumentUploadDialog: () => null }))
vi.mock("./icon-search-dialog", () => ({ IconSearchDialog: () => null }))
vi.mock("./image-search-dialog", () => ({ ImageSearchDialog: () => null }))

const en = ["Icons", "Images", "Sub-board", "Document", "Code sandbox", "Applet"]
const ru = ["Значки", "Изображения", "Вложенная доска", "Документ", "Песочница кода", "Апплет"]
const reasonEn = "Sign in or add a Mistral key to upload documents"
const reasonRu = "Войдите в аккаунт или добавьте ключ Mistral, чтобы загружать документы"
const itemNames = () => within(screen.getByRole("menu")).getAllByRole("menuitem")
  .map(item => item.querySelector("span")?.textContent)
const open = (name: string) => {
  const button = screen.getByRole("button", { name })
  fireEvent.keyDown(button, { key: "Enter" })
  return button
}

beforeEach(() => {
  clearAccountLocale()
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS","0")
  state.canParse = false
  state.jazzQuotaOutside={document:0,applet:0,"mini-app":0,"code-sandbox":0}
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  clearAccountLocale()
})

test("mounted menu and accessible trigger follow the confirmed locale, with English fallback", () => {
  render(<HarnessToolbarMore />)
  const button = open("More actions")
  expect(itemNames()).toEqual(en)
  expect(within(screen.getByRole("menu")).getByText("G")).toBeTruthy()
  expect(within(screen.getByRole("menu")).getByText("I")).toBeTruthy()
  expect(within(screen.getByRole("menu")).getAllByText("2/10")).toHaveLength(4)
  act(() => applyAccountLocale("ru-RU", 1, localeSessionEpoch()))
  expect(itemNames()).toEqual(ru)
  expect(button.getAttribute("aria-label")).toBe("Другие действия")
  act(() => applyAccountLocale("en", 2, localeSessionEpoch()))
  expect(itemNames()).toEqual(en)
  expect(button.getAttribute("aria-label")).toBe("More actions")
})

test("local upload remains disabled and its explanation follows the locale", () => {
  render(<HarnessToolbarMore local />)
  open("More actions")
  const document = screen.getByRole("menuitem", { name: /Document/ })
  expect(document.getAttribute("aria-disabled")).toBe("true")
  expect(document.getAttribute("title")).toBe(reasonEn)
  act(() => applyAccountLocale("ru", 1, localeSessionEpoch()))
  const localized = screen.getByRole("menuitem", { name: /Документ/ })
  expect(localized).toBe(document)
  expect(localized.getAttribute("aria-disabled")).toBe("true")
  expect(localized.getAttribute("title")).toBe(reasonRu)
  fireEvent.keyDown(localized, { key: "Enter" })
  expect(state.pick).not.toHaveBeenCalled()
  expect(state.setChromeDialog).not.toHaveBeenCalled()
})

test("keyboard selection retains the original action in Russian", () => {
  act(() => applyAccountLocale("ru", 1, localeSessionEpoch()))
  render(<HarnessToolbarMore />)
  open("Другие действия")
  fireEvent.keyDown(screen.getByRole("menuitem", { name: /Вложенная доска/ }), { key: "Enter" })
  expect(state.setTool).toHaveBeenCalledExactlyOnceWith("folder")
})

test("synced document action is still enabled without a local parser", () => {
  render(<HarnessToolbarMore />)
  open("More actions")
  const document = screen.getByRole("menuitem", { name: /Document/ })
  expect(document.hasAttribute("aria-disabled")).toBe(false)
  expect(document.hasAttribute("title")).toBe(false)
  fireEvent.keyDown(document, { key: "Enter" })
  expect(state.setChromeDialog).toHaveBeenCalledExactlyOnceWith("document-upload")
})

test("Jazz local board opens the text-capable document dialog without an OCR key",()=>{
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS","1")
  render(<HarnessToolbarMore local />)
  open("More actions")
  const document=screen.getByRole("menuitem",{name:/Document/})
  expect(document.hasAttribute("aria-disabled")).toBe(false)
  fireEvent.keyDown(document,{key:"Enter"})
  expect(state.setChromeDialog).toHaveBeenCalledExactlyOnceWith("document-upload")
  expect(state.pick).not.toHaveBeenCalled()
})

const scope=(plan:"free"|"basic"|"plus",enabled=true):JazzBillingScope=>{
  const identity={id:"subject",accountId:"11111111-1111-4111-8111-111111111111",name:"Fixture"}
  const summary:JazzBillingSummary={account_id:identity.accountId,billing_enabled:enabled,plan,status:"active",cancel_at_period_end:false,current_period_start:null,current_period_end:null,checkout_available:false,portal_available:false,owned_boards:1,owned_board_limit:enabled&&plan==="free"?5:null}
  return {status:"ready",identity,summary}
}
test.each([["free",true,"2/3"],["basic",true,"2/10"],["plus",true,"2/25"],["plus",false,"2"]] as const)("Jazz document badge uses verified %s billing=%s", (plan,enabled,label)=>{
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS","1")
  render(<JazzBillingContext.Provider value={scope(plan,enabled)}><HarnessToolbarMore/></JazzBillingContext.Provider>)
  open("More actions")
  expect(within(screen.getByRole("menuitem",{name:/Document/})).getByText(label)).toBeTruthy()
})
test("Jazz document badge drops the prior account limit on invalidation and never imposes it on a local board",()=>{
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS","1")
  const wrap=(value:JazzBillingScope,local=false)=><JazzBillingContext.Provider value={value}><HarnessToolbarMore local={local}/></JazzBillingContext.Provider>
  const {rerender}=render(wrap(scope("plus")))
  open("More actions")
  const document=screen.getByRole("menuitem",{name:/Document/})
  expect(within(document).getByText("2/25")).toBeTruthy()
  rerender(wrap({status:"checking",identity:null,summary:null}))
  expect(within(document).getByText("2")).toBeTruthy()
  rerender(wrap(scope("free"),true))
  expect(within(document).getByText("2")).toBeTruthy()
})

test.each([["free",true,"2/10","2/30"],["basic",true,"2/20","2/60"],["plus",true,"2/100","2/300"],["plus",false,"2","2"]] as const)("Jazz applet and sandbox badges follow %s billing=%s",(plan,enabled,applet,sandbox)=>{
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS","1")
  render(<JazzBillingContext.Provider value={scope(plan,enabled)}><HarnessToolbarMore/></JazzBillingContext.Provider>)
  open("More actions")
  expect(within(screen.getByRole("menuitem",{name:/Applet/})).getByText(applet)).toBeTruthy()
  expect(within(screen.getByRole("menuitem",{name:/Code sandbox/})).getByText(sandbox)).toBeTruthy()
})
test("paid node badges immediately invalidate on account mismatch and reflect fresh plan or local mode",()=>{
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS","1")
  const wrap=(value:JazzBillingScope,local=false)=><JazzBillingContext.Provider value={value}><HarnessToolbarMore local={local}/></JazzBillingContext.Provider>
  const {rerender}=render(wrap(scope("plus")))
  open("More actions")
  const applet=screen.getByRole("menuitem",{name:/Applet/}),sandbox=screen.getByRole("menuitem",{name:/Code sandbox/})
  const check=(a:string,b:string)=>{expect(within(applet).getByText(a)).toBeTruthy();expect(within(sandbox).getByText(b)).toBeTruthy()}
  check("2/100","2/300")
  const mismatch=scope("plus");mismatch.identity={...mismatch.identity!,accountId:"22222222-2222-4222-8222-222222222222"}
  rerender(wrap(mismatch));check("2","2")
  rerender(wrap(scope("basic")));check("2/20","2/60")
  rerender(wrap(scope("free"),true));check("2","2")
})

test("Jazz paid badges count canonical nodes outside the active folder but local badges do not",()=>{
  vi.stubEnv("VITE_DIM0_JAZZ_CANVAS","1")
  state.jazzQuotaOutside={document:1,applet:8,"mini-app":9,"code-sandbox":28}
  const wrap=(local=false)=><JazzBillingContext.Provider value={scope("free")}><HarnessToolbarMore local={local}/></JazzBillingContext.Provider>
  const {rerender}=render(wrap())
  open("More actions")
  expect(within(screen.getByRole("menuitem",{name:/Applet/})).getByText("10/10")).toBeTruthy()
  expect(within(screen.getByRole("menuitem",{name:/Code sandbox/})).getByText("30/30")).toBeTruthy()
  rerender(wrap(true))
  expect(within(screen.getByRole("menuitem",{name:/Applet/})).getByText("2")).toBeTruthy()
  expect(within(screen.getByRole("menuitem",{name:/Code sandbox/})).getByText("2")).toBeTruthy()
})
