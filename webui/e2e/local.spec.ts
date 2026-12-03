import { test, expect } from "@playwright/test"
import type { Page, Route } from "@playwright/test"


// --- Mocked OpenAI-compatible provider (BYOK) ---------------------------------
// The client agent streams turns via the OpenAI SDK (Server-Sent Events), so the
// mock must answer `stream: true` requests with SSE chunks — a plain JSON body
// would be silently dropped by the stream parser. Turn 1 streams a write_note
// tool call; the follow-up turn streams the final answer. The non-streaming call
// is the board auto-label.

const sse = (chunks: object[]): string =>
  chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n"


const chunk = (delta: object, finish: string | null = null) => ({
  id: "x", object: "chat.completion.chunk", created: 0, model: "m",
  choices: [{ index: 0, delta, finish_reason: finish }],
})


const toolCallStream = (): string => sse([
  chunk({
    role: "assistant", content: null,
    tool_calls: [{
      index: 0, id: "c1", type: "function",
      function: { name: "write_note", arguments: JSON.stringify({ content: "a note body", label: "From agent" }) },
    }],
  }),
  chunk({}, "tool_calls"),
])


const textStream = (text: string): string => sse([chunk({ role: "assistant", content: text }), chunk({}, "stop")])


const jsonCompletion = (text: string): string => JSON.stringify({
  id: "x", object: "chat.completion", created: 0, model: "m",
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: text } }],
})


// The unified dashboard groups boards under "On this device" (a labelled list);
// the create tile is a "New Board" card inside it. Scope to the list so we never
// collide with the sidebar's own "New Board" entries.
const deviceGroup = (page: Page) => page.getByRole("list", { name: "On this device" })


/** Create a local board from the dashboard and land on it. */
const localCatalogueEvidence = async (page: Page) => page.evaluate(async () => {
  const base = { path: location.pathname, alerts: [...document.querySelectorAll('[role="alert"]')].map(e => e.textContent), statuses: [...document.querySelectorAll('[role="status"]')].map(e => e.textContent) }
  if (!(await indexedDB.databases()).some(db => db.name === "dim0")) return { ...base, boards: [] }
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("dim0")
    req.onupgradeneeded = () => req.transaction?.abort()
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  try {
    const rows = await new Promise<Array<{ id: string; title: string; kind: string; deletedAt?: number }>>((resolve, reject) => {
      const req = db.transaction("boards", "readonly").objectStore("boards").getAll()
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    return { ...base, boards: rows.filter(row => !row.deletedAt).map(({ id, title, kind }) => ({ id, title, kind })) }
  } finally { db.close() }
})

const createLocalBoard = async (page: Page): Promise<void> => {
  const tile = deviceGroup(page).getByText("New Board")
  const routes: string[] = []
  const onNavigation = (frame: import("@playwright/test").Frame) => { if (frame === page.mainFrame()) routes.push(new URL(frame.url()).pathname) }
  page.on("framenavigated", onNavigation)
  let before: Awaited<ReturnType<typeof localCatalogueEvidence>> | undefined
  let clickTarget: unknown
  let after: Awaited<ReturnType<typeof localCatalogueEvidence>> | undefined
  try {
    await expect(tile).toBeVisible()
    before = await localCatalogueEvidence(page)
    clickTarget = await tile.evaluate(el => {
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      const button = el.closest("button")
      return { tag: el.tagName, hitTag: hit?.tagName, hitWithinButton: !!button && button.contains(hit), disabled: button?.disabled, text: el.textContent }
    })
    await tile.click()
    await expect(page).toHaveURL(/\/local\/.+/)
    after = await localCatalogueEvidence(page)
    const id = decodeURIComponent(new URL(page.url()).pathname.split("/").at(-1)!)
    expect(after.boards.filter(row => row.id === id && row.kind === "local-only" && row.title === "Untitled board")).toHaveLength(1)
    expect(before.boards.some(row => row.id === id)).toBe(false)
  } finally {
    page.off("framenavigated", onNavigation)
    const final = after ?? await localCatalogueEvidence(page).catch(error => ({ error: String(error) }))
    const evidence = { before, clickTarget, routes, final, finalPath: new URL(page.url()).pathname }
    await test.info().attach("local-board-create-evidence", { body: JSON.stringify(evidence, null, 2), contentType: "application/json" })
    console.log("LOCAL_BOARD_CREATE_EVIDENCE", JSON.stringify(evidence))
  }
}


test.describe("local-only boards (no account, frontend-only)", () => {
  test("create a board with no account; it persists across reload", async ({ page }) => {
    await page.goto("/local")
    await expect(page.getByRole("heading", { name: "On this device" })).toBeVisible()

    await createLocalBoard(page)

    await page.goto("/local")
    await expect(deviceGroup(page).getByText("Untitled board")).toBeVisible()

    await page.reload()
    await expect(deviceGroup(page).getByText("Untitled board")).toBeVisible() // survived (IndexedDB)
  })


  test("keeps local board chrome separate and interactive at supported widths", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 900 })
    await page.goto("/local")
    await createLocalBoard(page)
    const boardUrl = page.url()
    const longTitle = "Long local board title for narrow mobile viewport acceptance"
    await page.goto("/local")
    // Rename via the dashboard before opening the board so the test cannot
    // accidentally seed a title through the breadcrumb under test.
    await deviceGroup(page).getByRole("heading", { name: "Untitled board" }).dispatchEvent("dblclick")
    const input = deviceGroup(page).getByRole("textbox")
    await input.fill(longTitle)
    await input.press("Enter")
    await expect(deviceGroup(page).getByText(longTitle, { exact: true })).toBeVisible()
    await page.goto(boardUrl)

    for (const width of [360, 430, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      expect(await page.evaluate(() => innerWidth)).toBe(width)

      const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" })
      const title = breadcrumb.getByText(longTitle, { exact: true })
      const toolbar = page.getByRole("toolbar", { name: "Board toolbar" })
      const deviceBadge = page.getByText("On device", { exact: true })
      const moreActions = page.getByRole("button", { name: "More actions" })

      await expect(title).toBeVisible()
      await expect(toolbar).toBeVisible()
      await expect(deviceBadge).toBeVisible()
      await expect(moreActions).toBeVisible()
      await expect(page.getByRole("button", { name: "Sign out", exact: true })).toHaveCount(0)

      const rects = await Promise.all([title, toolbar, deviceBadge].map(control => control.boundingBox()))
      for (const rect of rects) {
        expect(rect).not.toBeNull()
        expect(rect!.x).toBeGreaterThanOrEqual(0)
        expect(rect!.x + rect!.width).toBeLessThanOrEqual(width + 1)
      }
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i]!, b = rects[j]!
          expect(a.x < b.x + b.width && a.x + a.width > b.x &&
            a.y < b.y + b.height && a.y + a.height > b.y).toBe(false)
        }
      }

      await moreActions.click()
      await expect(page.getByRole("menu")).toBeVisible()
      await page.keyboard.press("Escape")
      await expect(page.getByRole("menu")).toHaveCount(0)
    }
  })


  test("a local session never calls the board/chat backend", async ({ page }) => {
    const backendHits: string[] = []
    page.on("request", (req) => {
      const { host, pathname } = new URL(req.url())
      const isLocal = host.startsWith("localhost") || host.startsWith("127.")
      if (!isLocal && /\/(chats|boards|messages|sync|graphs)\b/.test(pathname)) {
        backendHits.push(req.url())
      }
    })

    await page.goto("/local")
    await createLocalBoard(page)
    await page.waitForTimeout(800)

    expect(backendHits).toEqual([])
  })


  test("agent builds a note via a mocked provider (BYOK)", async ({ page }) => {
    let toolCallEmitted = false
    let toolResultSent = false
    await page.route("**/chat/completions", async (route: Route) => {
      const body = route.request().postDataJSON()
      const isStream = body?.stream === true
      const nTools = Array.isArray(body?.tools) ? body.tools.length : 0
      // The follow-up turn carries the executed tool's result back to the model.
      const msgs = (body?.messages ?? []) as { role?: string }[]
      if (msgs.some((m) => m.role === "tool")) toolResultSent = true

      if (isStream && nTools > 0 && !toolCallEmitted) {
        toolCallEmitted = true
        await route.fulfill({ status: 200, contentType: "text/event-stream", body: toolCallStream() })
      } else if (isStream) {
        await route.fulfill({ status: 200, contentType: "text/event-stream", body: textStream("Note created.") })
      } else {
        // Non-streaming call — the board auto-label. Keep it innocuous.
        await route.fulfill({ status: 200, contentType: "application/json", body: jsonCompletion("Board") })
      }
    })

    await page.goto("/local")
    await createLocalBoard(page)

    // No model key yet → island is grayed; open the Settings dialog from the key
    // icon, go to Model providers, set a key, save, then close the dialog.
    await page.getByRole("button", { name: "Agent settings" }).click()
    await page.getByRole("button", { name: "Model providers" }).click()
    await page.getByPlaceholder(/sk-/).fill("sk-test-123")
    await page.getByRole("button", { name: "Save" }).click()
    await page.keyboard.press("Escape")

    // Island ungrays → ask the agent (the floating island submits on Enter).
    await page.getByPlaceholder(/Ask about this board/).fill("create a note")
    await page.getByPlaceholder(/Ask about this board/).press("Enter")

    // The agent streamed a tool call, ran write_note in the real browser, fed the
    // result back, and streamed its final answer — proven end to end.
    await expect(page.getByText("Note created.")).toBeVisible()
    expect(toolResultSent).toBe(true)
  })
})
