// Run from webui: node test/jazz-search-consent.browser.ts (Node 22.18+ and Playwright Chromium).
// No server, provider credentials or real accounts. Every request is fulfilled in memory or refused.
import assert from "node:assert/strict"
import { build } from "esbuild"
import { chromium, type Page, type Route } from "playwright"


const origin = "https://dim0.invalid"
const boardId = "10000000-0000-4000-8000-000000000001"
const app = await build({
  entryPoints: ["test/jazz-search-consent.fixture.tsx"], write: false, bundle: true,
  format: "esm", jsx: "automatic", tsconfig: "tsconfig.app.json", minify: true,
  define: { "import.meta.env": JSON.stringify({ VITE_DIM0_JAZZ_CANVAS: "1", PROD: true }) },
  // This fixture never opens a lazy editor or code block. Fail if one is loaded.
  plugins: [{ name: "no-lazy-assets", setup(ctx) {
    ctx.onResolve({ filter: /copilot-sheet$/ }, () => ({ path: "unused-drawer", namespace: "fixture" }))
    ctx.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
      contents: 'export function CopilotSheetFrame(){ throw Error("Unexpected drawer") }',
    }))
    ctx.onResolve({ filter: /.*/ }, ({ kind, path }) => kind === "dynamic-import" ? { path, external: true } : undefined)
  } }],
  loader: { ".css": "empty", ".md": "text", ".svg": "dataurl", ".png": "dataurl" },
})

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
const context = await browser.newContext({ serviceWorkers: "block", locale: "en-US" })
context.setDefaultTimeout(10_000)

const citation = { url: "https://source.invalid/result", title: "Test source", content: "Bounded excerpt" }
const subjectId = crypto.randomUUID()
const firstAccount = crypto.randomUUID()
let accountId = firstAccount
const model = "local-script"
const webPosts: string[] = []
const faults: string[] = []
const thread = (scopeKey: string) => ({
  threadId: crypto.randomUUID(), scopeKey, label: "Fixture", version: 1, nextOrder: 0,
  createdAtEpochMs: 1, updatedAtEpochMs: 1, deleted: false,
})
const records = new Map<string, { row: ReturnType<typeof thread>, messages: Map<string, unknown> }>()
type Tool = "web_search" | "fetch" | "preview_link"
type Outcome = "denied" | "cited" | "offline"
let script: { tool: Tool, id: string, outcome?: Outcome } | undefined
let serial = 0


/** Strict in-memory completion; cite only the projected source returned by the real web tool. */
function complete(body: { model: string, tools?: { function: { name: string } }[], messages: { role: string, content: string, tool_call_id?: string }[] }) {
  assert.equal(body.model, model)
  assert(script)
  const { id, tool } = script
  // A board may request a separate history summary after several turns. Never echo its contents.
  if (!body.tools && body.messages.length === 2 && body.messages[0].role === "system" &&
      body.messages[0].content.startsWith("Update the running conversation summary.")) {
    return { role: "assistant", content: "Fixture summary" }
  }
  const last = body.messages.at(-1)!
  if (last.role === "user") {
    assert(body.tools?.some(t => t.function.name === tool))
    const args = tool === "web_search" ? { query: "fixture" } : { url: citation.url }
    return { role: "assistant", content: null, tool_calls: [
      { id, type: "function", function: { name: tool, arguments: JSON.stringify(args) } },
    ] }
  }
  assert.equal(last.role, "tool")
  assert.equal(last.tool_call_id, id)
  const result = JSON.parse(last.content)
  if (result.error === "user_declined") script.outcome = "denied"
  else if (result.error === "tool_error" && /offline/.test(result.message)) script.outcome = "offline"
  else {
    assert.deepEqual(result, { results: [citation] })
    script.outcome = "cited"
  }
  const link = script.outcome === "cited" ? " [Test source](" + result.results[0].url + ")" : ""
  return { role: "assistant", content: id + " " + script.outcome + link }
}


/** Only disposable pages and script responses are served. There is deliberately no route.continue(). */
async function serve(route: Route) {
  const request = route.request()
  const url = new URL(request.url())
  assert.equal(url.origin, origin)
  if (request.isNavigationRequest() && request.method() === "GET" &&
      /^\/(?:boards\/[0-9a-f-]+\/)?chats\/[0-9a-f-]+$/.test(url.pathname)) return route.fulfill({
    // Preserve the modal stacking normally supplied by Tailwind above the native inert backdrop.
    contentType: "text/html", body: `<!doctype html>
      <style>[role=dialog],[role=alertdialog]{position:fixed;inset:5%;overflow:auto;z-index:70;background:white}</style>
      <div id="root"></div><script type="module" src="/fixture.js"></script>`,
  })
  if (url.pathname === "/fixture.js") return route.fulfill({
    contentType: "text/javascript", body: Buffer.from(app.outputFiles[0].contents),
  })
  const path = url.pathname.replace(/^\/patchboard-private\/api\//, "")
  const json = (data: object) => route.fulfill({ json: data })
  const headers = request.headers()
  const scoped = { subjectId, accountId }
  const board = { board_id: boardId, role: "viewer", title: "Fixture" }
  if (path === "me") return json({ id: subjectId, accountId, signedIn: true, name: "Fixture" })
  if (path === "boards") return json({ boards: [board] })
  if (path === "canvas/board-context") return json(board)
  if (path === "canvas") return json({ ...board, entities: [] })
  if (path === "assistant/memory") {
    const empty = { version: 0, records: [] }
    return json({ accountId, boardId, board: empty, global: empty })
  }
  if (path === "records/assistant-capabilities") return json({
    tableCreate: false, rowCreate: false, patchMode: "none", sharedView: false, profile: "disabled",
  })
  if (path === "assistant-code/capabilities") return json({ byok: false, managed: false })
  if (path === "assistant/threads") {
    const threads = Array.from(records.values(), r => r.row).filter(row => row.scopeKey === url.searchParams.get("scope_key"))
    return json({ threads, nextOffset: null })
  }
  if (path === "assistant/threads/read") {
    const { row, messages } = records.get(url.searchParams.get("thread_id")!)!
    return json({ thread: row, messages: [...messages.values()] })
  }
  assert.equal(headers["x-expected-account-id"], accountId)
  if (path === "assistant/threads/mutate") {
    const body = request.postDataJSON()
    const { row, messages } = records.get(body.threadId)!
    assert.equal(body.expectedVersion, row.version)
    assert.equal(body.change.kind, "merge")
    for (const message of body.change.messages) {
      assert.equal(message.chatUid, row.threadId)
      messages.set(message.id, message)
    }
    row.version++
    row.nextOrder = messages.size
    return json({ thread: row, replayed: false })
  }
  if (path === "assistant-model/capabilities") return json({ ...scoped, auto: false, models: [model] })
  if (path === "assistant-model/complete") {
    assert.equal(headers["x-expected-subject-id"], subjectId)
    return json({ ...scoped, choices: [{ message: complete(request.postDataJSON()) }] })
  }
  if (path === "assistant-web/capabilities") return json({ search: ["tavily", "exa"], fetch: true, preview: true })
  if (path.startsWith("assistant-web/")) {
    webPosts.push(path)
    assert.equal(path, "assistant-web/search")
    assert.equal(request.method(), "POST")
    assert(headers["x-run-id"] && !headers.authorization && !headers["x-provider-key"])
    assert.deepEqual(request.postDataJSON(), { engine: "tavily", query: "fixture" })
    return json({ answer: "Not projected", results: [{ ...citation, extra: "Not projected" }] })
  }
  throw Error("Unexpected request")
}


const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const trust = (page: Page) => page.getByRole("checkbox", { name: "Always allow web search" })
const provider = (page: Page) => page.getByRole("combobox", { name: "Search provider" })


/** Start on a known, empty, authorized thread. Only production forms touch preferences. */
async function open(scope: string) {
  const page = await context.newPage()
  const row = thread(scope)
  records.set(row.threadId, { row, messages: new Map() })
  const path = scope === "global" ? "" : "/boards/" + scope
  await page.goto(origin + path + "/chats/" + row.threadId)
  await page.getByRole("log").waitFor({ state: "attached" })
  return page
}


/** The board has a separate settings panel; global chat displays the provider inline. */
async function settings(page: Page, configure = false) {
  await button(page, "Model settings").click()
  if (configure) await page.getByRole("combobox", { name: "Model routing" }).selectOption(model)
  if (page.url().includes("/boards/")) await button(page, "Web search").click()
  await provider(page).locator('option[value="tavily"]').waitFor({ state: "attached" })
  if (configure) {
    assert.equal(await provider(page).inputValue(), "")
    assert(await trust(page).isDisabled())
    await provider(page).selectOption("tavily")
    assert(!await trust(page).isChecked())
    await page.getByRole("checkbox", { name: "Enable URL fetch" }).check()
    await page.getByRole("checkbox", { name: "Enable URL previews" }).check()
  }
}


/** A decision is not evidence until the assistant has persisted and re-rendered its result. */
async function submit(page: Page, tool: Tool, outcome: Outcome) {
  const before = webPosts.length
  const id = "turn-" + (++serial)
  script = { id, tool }
  const input = page.getByRole("textbox", { name: /Ask this board|Ask anything/ })
  await input.fill("Fixture " + serial)
  await button(page, "Send").click()
  if (outcome !== "cited") {
    const action = { web_search: "search the web", fetch: "fetch a web page", preview_link: "preview a web page" }[tool]
    const dialog = page.getByRole("alertdialog", { name: "Allow the assistant to " + action + "?" })
    await dialog.waitFor()
    assert.equal(webPosts.length, before)
    if (outcome === "offline") {
      await context.setOffline(true)
      await page.waitForFunction(() => !navigator.onLine)
    }
    await dialog.getByRole("button", { name: outcome === "denied" ? "Don't allow" : "Allow once" }).click()
  }
  await page.waitForFunction(() => !!document.querySelector("textarea[aria-label]:enabled"))
  await page.getByRole("log").getByText(id + " " + outcome).waitFor()
  if (outcome === "offline") await context.setOffline(false)
  const trace = page.getByRole("log").locator("details").last()
  await trace.locator("summary").click()
  const rendered = await trace.locator("pre").innerText()
  assert(rendered.startsWith(tool + ": "))
  assert.equal(script.outcome, outcome)
  assert.equal(webPosts.length - before, outcome === "cited" ? 1 : 0)
  if (outcome === "cited") {
    assert.deepEqual(JSON.parse(rendered.slice(tool.length + 2)), { results: [citation] })
    await page.getByRole("log").locator('a[href="' + citation.url + '"]').last().waitFor()
  } else assert(rendered.includes(outcome === "denied" ? "user_declined" : "offline"))
  script = undefined
  console.log(page.url().includes("/boards/") ? "board" : "global", tool, outcome, webPosts.length - before)
}


try {
  context.on("page", page => page.on("pageerror", () => { faults.push("page error") }))
  await context.route("**/*", async route => {
    try { await serve(route) }
    catch {
      faults.push("unexpected request")
      await route.abort()
    }
  })
  console.log("Chromium", browser.version())
  const board = await open(boardId)
  await settings(board, true)
  await button(board, "Done").click()
  await submit(board, "web_search", "denied")
  const global = await open("global")
  await settings(global)
  assert.equal(await provider(global).inputValue(), "tavily")
  assert(!await trust(global).isChecked())
  await trust(global).check()
  await button(global, "Done").click()
  await submit(board, "web_search", "cited")
  await submit(global, "fetch", "denied")
  await submit(board, "preview_link", "denied")
  await settings(global)
  await context.setOffline(true)
  await global.waitForFunction(() => !navigator.onLine)
  await trust(global).uncheck()
  assert(await trust(global).isDisabled())
  await context.setOffline(false)
  await board.waitForFunction(() => navigator.onLine)
  await button(global, "Done").click()
  await submit(board, "web_search", "denied")
  await settings(board)
  await trust(board).check()
  await button(board, "Done").click()
  await submit(global, "web_search", "cited")
  await settings(global)
  await provider(global).selectOption("exa")
  assert(!await trust(global).isChecked())
  await button(global, "Done").click()
  await submit(global, "web_search", "denied")
  await settings(global)
  await provider(global).selectOption("tavily")
  assert(!await trust(global).isChecked())
  await trust(global).check()
  await button(global, "Done").click()
  await board.close()
  await global.close()
  records.clear()
  accountId = crypto.randomUUID()
  const other = await open("global")
  await settings(other, true)
  await button(other, "Done").click()
  await submit(other, "web_search", "denied")
  await submit(other, "web_search", "offline")
  await other.close()
  records.clear()
  accountId = firstAccount
  const returning = await open("global")
  await settings(returning)
  assert.equal(await provider(returning).inputValue(), "tavily")
  assert(await trust(returning).isChecked())
  assert.deepEqual(webPosts, ["assistant-web/search", "assistant-web/search"])
  assert.deepEqual(faults, [])
  console.log("PASS: returned account still opted in, two search POSTs, zero fetch/preview or unexpected requests")
} finally {
  await browser.close()
}
