import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { JazzGlobalChatScreen } from "./jazz-global-chat-screen"
import { emptyJazzModelSettings, jazzModelStorageKey, loadJazzModelSettings, saveJazzModelSettings } from "./jazz-model-config"
import { listJazzAssistantThreads, readScopedJazzThread, sendJournaledJazzCommand } from "./jazz-assistant-thread-api"
import type { LlmStreamEvent, LlmTurn } from "../engine/types"

const fixture = vi.hoisted(() => ({
  identity: { id: "synthetic-subject", accountId: "synthetic-account", name: "Synthetic Owner" },
  threadId: "123e4567-e89b-42d3-a456-426614174003",
  newDraft: false,
  navigate: vi.fn(),
  readIdentity: vi.fn(),
  modelAdapter: vi.fn(),
  modelComplete: vi.fn(),
  network: vi.fn(),
}))

vi.mock("@tanstack/react-router", async original => ({
  ...await original<typeof import("@tanstack/react-router")>(),
  useNavigate: () => fixture.navigate,
  useRouterState: ({ select }: { select: (state: { location: { pathname: string; searchStr: string } }) => unknown }) =>
    select({ location: { pathname: fixture.newDraft ? "/chats" : "/chats/" + fixture.threadId, searchStr: "" } }),
}))
vi.mock("@/features/board/jazz/jazz-auth-client", () => ({
  currentJazzIdentity: fixture.readIdentity,
}))
vi.mock("./jazz-assistant-thread-api", async original => ({
  ...await original<typeof import("./jazz-assistant-thread-api")>(),
  listJazzAssistantThreads: vi.fn(),
  readScopedJazzThread: vi.fn(),
  sendJournaledJazzCommand: vi.fn(),
}))
vi.mock("./jazz-thread-command-journal", () => ({ listPendingJazzCommands: async () => [] }))
vi.mock("./jazz-global-attachment", () => ({
  listGlobalAttachmentBoards: async (verify: () => Promise<void>) => { await verify(); return [] },
  loadGlobalAttachment: vi.fn(),
}))
vi.mock("./jazz-code-services", async original => ({
  ...await original<typeof import("./jazz-code-services")>(),
  discoverJazzCodeCapabilities: async () => ({ managed: false, byok: false }),
}))
vi.mock("./jazz-web-services", async original => ({
  ...await original<typeof import("./jazz-web-services")>(),
  discoverJazzWebCapabilities: async () => ({ search: [], fetch: false, preview: false }),
}))
vi.mock("./use-jazz-managed-models", () => ({ useJazzManagedModels: () => ({ auto: true, models: ["synthetic-managed"] }) }))
vi.mock("./use-jazz-managed-turn-recovery", () => ({ useJazzManagedTurnRecovery: () => "" }))
vi.mock("../engine/services/local-llm", () => ({ resolveAgentLlm: fixture.modelAdapter }))
vi.mock("@/components/markdown/markdown-view", () => ({ MarkdownView: () => null }))
vi.mock("../components/chat/user-message", () => ({ UserMessage: () => null }))
vi.mock("../components/chat/actions/copy-answer", () => ({ CopyAnswer: () => null }))
vi.mock("../components/chat/tool-confirm-dialog", () => ({ ToolConfirmDialog: () => null }))

const owner = { subjectId: fixture.identity.id, accountId: fixture.identity.accountId }
const another = { subjectId: "other-subject", accountId: "other-account" }
const fakeSettings = { ...emptyJazzModelSettings(), models: { openai: "synthetic-model-id" },
  keys: { openai: "not-an-api-key-qa-only" }, rememberKey: true }
const makeThread = () => ({
  threadId: fixture.threadId, scopeKey: "global", label: "Fixture chat", version: 1, nextOrder: 0,
  createdAtEpochMs: 1, updatedAtEpochMs: 1, deleted: false, attachedBoardId: null,
})

beforeEach(() => {
  vi.clearAllMocks()
  fixture.newDraft = false
  localStorage.clear()
  saveJazzModelSettings(owner, fakeSettings)
  fixture.readIdentity.mockReset().mockImplementation(async () => ({ ...fixture.identity }))
  fixture.network.mockImplementation(() => { throw Error("No network allowed in this fixture") })
  vi.stubGlobal("fetch", fixture.network)
  fixture.modelComplete.mockImplementation(async (): Promise<LlmTurn> => ({ kind: "text", text: "Synthetic local result" }))
  fixture.modelAdapter.mockReturnValue({ complete: fixture.modelComplete })
  let thread = makeThread()
  vi.mocked(listJazzAssistantThreads).mockImplementation(async () => ({ threads: [thread], nextOffset: null }))
  vi.mocked(readScopedJazzThread).mockImplementation(async () => ({ thread, messages: [] }))
  vi.mocked(sendJournaledJazzCommand).mockImplementation(async (_scope, command) => {
    expect(command).toMatchObject({ scopeKey: "global", threadId: fixture.threadId, change: { kind: "merge" } })
    thread = { ...thread, version: thread.version + 1 }
    return { thread, replayed: false, confirmed: true }
  })
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const box = (root: HTMLElement) => within(root).getByRole<HTMLTextAreaElement>("textbox", { name: "Ask anything..." })
const send = (root: HTMLElement) => within(root).getByRole<HTMLButtonElement>("button", { name: "Send" })

async function openChat() {
  const view = render(<JazzGlobalChatScreen />)
  await waitFor(() => expect(box(view.container).disabled).toBe(false))
  return view
}

async function forgetIn(root: HTMLElement) {
  fireEvent.click(within(root).getByRole("button", { name: "Model settings" }))
  const dialog = await screen.findByRole("dialog", { name: "Model settings" })
  fireEvent.click(within(dialog).getByRole("button", { name: "Forget keys on this device" }))
  fireEvent.click(within(dialog).getByRole("button", { name: "Done" }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Model settings" })).toBeNull())
}

async function announceStorageChange(scope: typeof owner, oldValue: string | null) {
  const key = jazzModelStorageKey(scope)
  await act(async () => { window.dispatchEvent(new StorageEvent("storage", {
    key, oldValue, newValue: localStorage.getItem(key), storageArea: localStorage, url: window.location.href,
  })) })
}

it("does not submit a new draft after another tab forgets the remembered key", async () => {
  const receiver = await openChat()
  const origin = await openChat()
  fireEvent.change(box(receiver.container), { target: { value: "QA-only draft" } })
  expect(send(receiver.container).disabled).toBe(false)
  const prior = localStorage.getItem(jazzModelStorageKey(owner))
  await forgetIn(origin.container)
  expect(loadJazzModelSettings(owner).keys).toEqual({})
  expect(box(origin.container).placeholder).toBe("Set a model key to start")
  await announceStorageChange(owner, prior)

  const noKey = box(receiver.container)
  const sendButton = send(receiver.container)
  const wasDisabled = sendButton.disabled
  fireEvent.click(sendButton)
  await act(async () => { await Promise.resolve() })
  expect(fixture.network).not.toHaveBeenCalled()
  expect(fixture.modelAdapter).not.toHaveBeenCalled()
  expect(fixture.modelComplete).not.toHaveBeenCalled()
  expect(noKey.placeholder).toBe("Set a model key to start")
  expect(noKey.value).toBe("QA-only draft")
  expect(wasDisabled).toBe(true)

  fireEvent.click(within(receiver.container).getByRole("button", { name: "Model settings" }))
  const dialog = await screen.findByRole("dialog", { name: "Model settings" })
  fireEvent.change(within(dialog).getByLabelText("Provider API key"), { target: { value: "qa-new-provider-key" } })
  fireEvent.click(within(dialog).getByRole("button", { name: "Done" }))
  expect(send(receiver.container).disabled).toBe(false)
  fireEvent.click(send(receiver.container))
  await waitFor(() => expect(fixture.modelComplete).toHaveBeenCalledOnce())
  expect(fixture.modelAdapter).toHaveBeenCalledExactlyOnceWith(
    { apiKey: "qa-new-provider-key", model: "synthetic-model-id", provider: "openai" },
    { signedIn: false },
  )
  expect(fixture.network).not.toHaveBeenCalled()
})

it("ignores an unrelated account settings event", async () => {
  const view = await openChat()
  saveJazzModelSettings(another, fakeSettings)
  const prior = localStorage.getItem(jazzModelStorageKey(another))
  saveJazzModelSettings(another, emptyJazzModelSettings())
  await announceStorageChange(another, prior)
  fireEvent.change(box(view.container), { target: { value: "Synthetic control" } })
  expect(send(view.container).disabled).toBe(false)
  fireEvent.click(send(view.container))
  await waitFor(() => expect(fixture.modelComplete).toHaveBeenCalledOnce())
  expect(fixture.modelAdapter).toHaveBeenCalledOnce()
  expect(fixture.network).not.toHaveBeenCalled()
})

it("forgetting in the current tab removes the adapter path and never selects a managed fallback", async () => {
  const view = await openChat()
  fireEvent.change(box(view.container), { target: { value: "Synthetic control draft" } })
  await forgetIn(view.container)
  expect(box(view.container).placeholder).toBe("Set a model key to start")
  expect(send(view.container).disabled).toBe(true)
  fireEvent.click(send(view.container))
  expect(fixture.modelAdapter).not.toHaveBeenCalled()
  expect(fixture.network).not.toHaveBeenCalled()
})

it("does not resolve a remembered key forgotten while submit waits for session verification", async () => {
  const receiver = await openChat()
  const origin = await openChat()
  const prior = localStorage.getItem(jazzModelStorageKey(owner))
  let verified!: (identity: typeof fixture.identity) => void
  const verify = new Promise<typeof fixture.identity>(resolve => { verified = resolve })
  fixture.readIdentity.mockReturnValueOnce(verify)
  fireEvent.change(box(receiver.container), { target: { value: "QA-only pending draft" } })
  fireEvent.click(send(receiver.container))
  expect(within(receiver.container).getByRole("button", { name: "Sending" })).toBeTruthy()
  expect(fixture.modelAdapter).not.toHaveBeenCalled()

  await forgetIn(origin.container)
  await announceStorageChange(owner, prior)
  await act(async () => { verified(fixture.identity); await verify })
  expect(fixture.network).not.toHaveBeenCalled()
  expect(fixture.modelAdapter).not.toHaveBeenCalled()
  expect(fixture.modelComplete).not.toHaveBeenCalled()
  expect(send(receiver.container).disabled).toBe(true)
  expect(box(receiver.container).value).toBe("QA-only pending draft")
})

it.each([false, true])("does not begin a model completion after forget while the thread read is pending (streaming: %s)", async streaming => {
  const completeStream = vi.fn(async function* (): AsyncIterable<LlmStreamEvent> {
    yield { kind: "final", turn: { kind: "text", text: "Synthetic stream" } }
  })
  if (streaming) fixture.modelAdapter.mockReturnValue({ complete: fixture.modelComplete, completeStream })
  const receiver = await openChat()
  const origin = await openChat()
  const prior = localStorage.getItem(jazzModelStorageKey(owner))
  let release!: (value: Awaited<ReturnType<typeof readScopedJazzThread>>) => void
  const blockedRead = new Promise<Awaited<ReturnType<typeof readScopedJazzThread>>>(resolve => { release = resolve })
  const before = vi.mocked(readScopedJazzThread).mock.calls.length
  vi.mocked(readScopedJazzThread).mockReturnValueOnce(blockedRead)
  fireEvent.change(box(receiver.container), { target: { value: "QA-only draft awaiting thread read" } })
  fireEvent.click(send(receiver.container))
  await waitFor(() => expect(vi.mocked(readScopedJazzThread).mock.calls.length).toBe(before + 1))
  expect(fixture.modelComplete).not.toHaveBeenCalled()

  await forgetIn(origin.container)
  await announceStorageChange(owner, prior)
  await act(async () => { release({ thread: makeThread(), messages: [] }); await blockedRead })
  await waitFor(() => expect(send(receiver.container).disabled).toBe(true))
  expect(fixture.network).not.toHaveBeenCalled()
  expect(fixture.modelComplete).not.toHaveBeenCalled()
  expect(completeStream).not.toHaveBeenCalled()
})

it("preserves an explicitly entered memory-only key when another tab edits saved preferences", async () => {
  const receiver = await openChat()
  fireEvent.click(within(receiver.container).getByRole("button", { name: "Model settings" }))
  const dialog = await screen.findByRole("dialog", { name: "Model settings" })
  const remember = within(dialog).getByRole("checkbox", { name: "Remember provider keys on this device" })
  fireEvent.click(remember)
  fireEvent.change(within(dialog).getByLabelText("Provider API key"), { target: { value: "qa-memory-only-sentinel" } })
  fireEvent.click(within(dialog).getByRole("button", { name: "Done" }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Model settings" })).toBeNull())
  expect(loadJazzModelSettings(owner).keys).toEqual({})

  const prior = localStorage.getItem(jazzModelStorageKey(owner))
  saveJazzModelSettings(owner, { ...emptyJazzModelSettings(), models: { openai: "changed-remote-preference" } })
  await announceStorageChange(owner, prior)
  fireEvent.change(box(receiver.container), { target: { value: "QA-only local settings control" } })
  fireEvent.click(send(receiver.container))
  await waitFor(() => expect(fixture.modelComplete).toHaveBeenCalledOnce())
  expect(fixture.modelAdapter).toHaveBeenCalledWith(
    { apiKey: "qa-memory-only-sentinel", model: "synthetic-model-id", provider: "openai" },
    { signedIn: false },
  )
  expect(fixture.network).not.toHaveBeenCalled()
})

it("keeps a forgotten remembered key from being saved by a stale preference edit", async () => {
  const view = await openChat()
  fireEvent.click(within(view.container).getByRole("button", { name: "Model settings" }))
  const dialog = await screen.findByRole("dialog", { name: "Model settings" })
  const keyField = within(dialog).getByLabelText<HTMLInputElement>("Provider API key")
  const modelField = within(dialog).getByLabelText<HTMLInputElement>("Model ID")
  expect(keyField.value.length).toBeGreaterThan(0)
  const prior = localStorage.getItem(jazzModelStorageKey(owner))

  // A sibling tab completed Forget, but its storage event is still queued.
  saveJazzModelSettings(owner, { ...fakeSettings, keys: {}, rememberKey: false })
  expect(loadJazzModelSettings(owner).keys).toEqual({})
  fireEvent.change(modelField, { target: { value: "edited-in-stale-tab" } })
  expect(loadJazzModelSettings(owner).models.openai).toBe("edited-in-stale-tab")
  expect(Object.keys(loadJazzModelSettings(owner).keys)).toHaveLength(0)
  expect(loadJazzModelSettings(owner).rememberKey).toBe(false)
  expect(keyField.value).toBe("")
  await announceStorageChange(owner, prior)
  fireEvent.click(within(dialog).getByRole("button", { name: "Done" }))

  fireEvent.change(box(view.container), { target: { value: "QA-only rejected draft" } })
  fireEvent.click(send(view.container))
  await act(async () => { await Promise.resolve() })
  expect(fixture.modelAdapter).not.toHaveBeenCalled()
  expect(fixture.modelComplete).not.toHaveBeenCalled()
  expect(fixture.network).not.toHaveBeenCalled()
})

it("retains the visible new conversation draft when Forget occurs during creation", async () => {
  fixture.newDraft = true
  const view = await openChat()
  let release!: (value: Awaited<ReturnType<typeof sendJournaledJazzCommand>>) => void
  const creating = new Promise<Awaited<ReturnType<typeof sendJournaledJazzCommand>>>(resolve => { release = resolve })
  vi.mocked(sendJournaledJazzCommand).mockImplementationOnce(async (_scope, command) => {
    expect(command.change.kind).toBe("create")
    return creating
  })
  fireEvent.change(box(view.container), { target: { value: "QA-only new draft" } })
  fireEvent.click(within(view.container).getByRole("button", { name: "Send" }))
  await waitFor(() => expect(sendJournaledJazzCommand).toHaveBeenCalledOnce())

  const prior = localStorage.getItem(jazzModelStorageKey(owner))
  saveJazzModelSettings(owner, { ...fakeSettings, keys: {}, rememberKey: false })
  await announceStorageChange(owner, prior)
  await act(async () => { release({ thread: makeThread(), replayed: false, confirmed: true }); await creating })

  expect(fixture.navigate).not.toHaveBeenCalled()
  expect(box(view.container).value).toBe("QA-only new draft")
  expect(sendJournaledJazzCommand).toHaveBeenCalledOnce()
  expect(fixture.modelAdapter).not.toHaveBeenCalled()
  expect(fixture.modelComplete).not.toHaveBeenCalled()
  expect(fixture.network).not.toHaveBeenCalled()
})

it("keeps local edits from replacing a sibling's explicitly remembered model settings", async () => {
  const view = await openChat()
  fireEvent.click(within(view.container).getByRole("button", { name: "Model settings" }))
  const dialog = await screen.findByRole("dialog", { name: "Model settings" })
  const remember = within(dialog).getByRole<HTMLInputElement>("checkbox", { name: "Remember provider keys on this device" })
  const model = within(dialog).getByLabelText<HTMLInputElement>("Model ID")
  const localKey = within(dialog).getByLabelText<HTMLInputElement>("Provider API key")
  fireEvent.click(remember)
  fireEvent.change(localKey, { target: { value: "qa-tab-local" } })
  expect(loadJazzModelSettings(owner).keys).toEqual({})

  const prior = localStorage.getItem(jazzModelStorageKey(owner))
  saveJazzModelSettings(owner, {
    ...fakeSettings, models: { openai: "qa-sibling-model" }, keys: { openai: "qa-sibling-key" },
  })
  await announceStorageChange(owner, prior)
  expect(localKey.value).toBe("qa-tab-local")
  expect(model.value).toBe("synthetic-model-id")
  expect(remember.checked).toBe(false)
  fireEvent.change(model, { target: { value: "qa-new-local-model" } })
  expect(model.value).toBe("qa-new-local-model")
  expect(loadJazzModelSettings(owner)).toMatchObject({
    models: { openai: "qa-sibling-model" }, keys: { openai: "qa-sibling-key" }, rememberKey: true,
  })

  fireEvent.click(within(dialog).getByRole("button", { name: "Forget keys on this device" }))
  expect(loadJazzModelSettings(owner)).toMatchObject({ keys: {}, rememberKey: false })
  expect(localKey.value).toBe("")
  expect(fixture.modelAdapter).not.toHaveBeenCalled()
  expect(fixture.network).not.toHaveBeenCalled()
})
