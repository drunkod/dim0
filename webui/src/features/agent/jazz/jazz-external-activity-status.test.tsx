import {cleanup,render,screen} from "@testing-library/react"
import {afterEach,expect,it,vi} from "vitest"
import {JazzObservationModeSelector} from "./jazz-observation-mode-selector"
import type {JazzExternalActivity} from "./use-jazz-external-activity"

afterEach(cleanup)
it("fresh status changes keep focus and never infer activity from observation or uncertainty",()=>{
  const base={board_id:"11111111-1111-4111-8111-111111111111",epoch:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",seq:1} as const
  const active:JazzExternalActivity={...base,status:"active",active_count:2}
  const props={observing:true,ready:true,busy:false,onChange:vi.fn()}
  const {rerender}=render(<JazzObservationModeSelector {...props} activity={null}/>)
  const button=screen.getByRole("button",{name:"Return to assistant"});button.focus()
  const status=()=>screen.getByTestId("jazz-external-activity").textContent
  expect(status()).toBe("Activity unknown — reconnecting")
  rerender(<JazzObservationModeSelector {...props} activity={active}/>)
  expect(status()).toBe("External MCP — applying changes (2)")
  expect(document.activeElement).toBe(button)
  rerender(<JazzObservationModeSelector {...props} activity={{...active,status:"unknown",last_tool:"update_canvas_entity",last_result:"unknown"}}/>)
  expect(status()).toBe("Activity unknown — reconnecting")
  rerender(<JazzObservationModeSelector {...props} activity={{...base,status:"recent",active_count:0,last_tool:"update_canvas_entity",last_result:"committed"}}/>)
  expect(status()).toBe("Last observed operation completed — Update canvas entity")
  expect(document.activeElement).toBe(button);expect(props.onChange).not.toHaveBeenCalled()
  rerender(<JazzObservationModeSelector {...props} observing={false} activity={active}/>)
  expect(screen.queryByTestId("jazz-external-activity")).toBeNull()
  rerender(<JazzObservationModeSelector {...props}/>)
  expect(screen.getByText(/activity not monitored/)).toBeTruthy()
})
