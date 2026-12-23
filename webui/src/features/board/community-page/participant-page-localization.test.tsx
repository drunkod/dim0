import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { act, cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import type { CommunityPageModel } from "./model"
import { ParticipantPage } from "./participant-page"

afterEach(() => { cleanup(); clearAccountLocale() })

describe("#425: native Page and shared Applet copy", () => {
  const cases = [
    ["cards", "Community program", "Программа сообщества", "Records from the board", "Записи с доски"],
    ["performance-queue", "Performance queue", "Очередь выступлений", "Performance order", "Порядок выступлений"],
    ["catalog", "Community catalog", "Каталог сообщества", "Records from the frame", "Записи из рамки"],
    ["schedule", "Community schedule", "Расписание сообщества", "Events from the board", "События с доски"],
    ["chronicle", "Community chronicle", "Хроника сообщества", "From preparation to archive", "От подготовки до архива"],
  ] as const

  it.each(cases)("%s localizes headings, accessible labels and ranks without localizing records", (template, enTitle, ruTitle, enCaption, ruCaption) => {
    const model: CommunityPageModel = {
      template,
      blocks: [
        { blockId: "first", entityId: "first-record", version: 7, officialRank: 7,
          fields: [{ name: "title", value: "Configure page" }, { name: "text", value: "Сбор у ворот" }] },
        { blockId: "second", entityId: "second-record", version: 9, officialRank: 2,
          fields: [{ name: "title", value: "Page" }, { name: "text", value: "До встречи" }] },
      ],
    }
    const before = JSON.stringify(model)
    render(<><ParticipantPage model={model} density="full" />
      <ParticipantPage model={model} density="preview" previewAppletId="applet" /></>)

    function check(language: "en" | "ru") {
      const ru = language === "ru"
      const title = ru ? ruTitle : enTitle
      const caption = ru ? ruCaption : enCaption
      for (const [regionName, prefix] of [
        [ru ? "Страница" : "Page", ru ? "Сообщество" : "Community"],
        [ru ? "Предпросмотр страницы участника" : "Participant page preview", ru ? "Предпросмотр участника" : "Participant preview"],
      ]) {
        const region = screen.getByRole("region", { name: regionName })
        const surface = within(region)
        expect(surface.getByRole("heading", { name: title, level: 1 })).toBeTruthy()
        expect(surface.getByText(prefix + " · " + caption)).toBeTruthy()
        // The entity title itself equals an English UI key: it must remain data.
        expect(surface.getByRole("heading", { name: "Configure page", level: 2 })).toBeTruthy()
        expect(surface.getByRole("heading", { name: "Page", level: 2 })).toBeTruthy()
        expect(surface.getByText("Сбор у ворот")).toBeTruthy()
        expect(surface.getByText("До встречи")).toBeTruthy()
        const rows = surface.getAllByRole("listitem")
        expect(rows.map(row => [row.getAttribute("data-entity-id"), row.getAttribute("data-entity-version")]))
          .toEqual([["first-record", "7"], ["second-record", "9"]])
        if (template === "performance-queue") {
          for (const [index, rank] of [7, 2].entries()) {
            const row = within(rows[index])
            const label = row.getByText((ru ? "Номер " : "Number ") + rank)
            expect(label.classList.contains("sr-only")).toBe(true)
            expect(label.closest('[aria-hidden="true"], [hidden]')).toBeNull()
            expect(row.getByText(String(rank), { selector: '[aria-hidden="true"]' })).toBeTruthy()
          }
        }
        // Content-only surface: do not infer server authorization from this assertion.
        expect(surface.queryAllByRole("button")).toHaveLength(0)
        expect(region.querySelector('form,input,select,textarea,[contenteditable="true"]')).toBeNull()
      }
      expect(JSON.stringify(model)).toBe(before)
    }
    check("en")
    act(() => applyAccountLocale("ru-RU", 1, localeSessionEpoch()))
    check("ru")
    act(() => applyAccountLocale("en-US", 2, localeSessionEpoch()))
    check("en")
  })
})
